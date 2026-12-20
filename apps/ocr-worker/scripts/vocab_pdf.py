"""Reads a vocabulary book PDF into a CSV the teacher proofreads, then pastes into /quan-tri/tu-vung.

    python -m scripts.vocab_pdf /tmp/book.pdf --out /tmp/words.csv [--cache DIR] [--max-calls N] [--pages 3-62]

--pages is 1-based and inclusive (default: page 3 to the end; pages 1-2 of the book are the cover and a blank page).
--cache keeps every reply as JSON so a rerun costs no calls; --max-calls stops after N real requests (every call costs
money). Run it on a dev machine only; never commit the PDF or the CSV."""

import sys
from concurrent.futures import ThreadPoolExecutor

from scripts.accuracy import local_client, option
from worker import llm, pages, vocab_pdf


def page_range(spec, total):
    first, _, last = (spec or "3-").partition("-")
    return range(int(first), (int(last) if last else total) + 1)


def main(argv):
    argv, out = option(argv, "--out")
    argv, cache = option(argv, "--cache")
    argv, max_calls = option(argv, "--max-calls")
    argv, spec = option(argv, "--pages")
    if len(argv) != 1 or not out:
        sys.exit(__doc__)
    with open(argv[0], "rb") as fh:
        data = fh.read()
    import pymupdf

    with pymupdf.open(stream=data, filetype="pdf") as doc:
        total = doc.page_count
    wanted = page_range(spec, total)
    client = local_client(cache, max_calls)

    images = {i + 1: pages.jpeg(pages.fit(img)) for i, img in pages.render_pages(data, "book.pdf", only={n - 1 for n in wanted})}

    def read(n):
        try:
            return n, vocab_pdf.read_page(client, images[n])
        except llm.CallCapReached:
            return n, None

    with ThreadPoolExecutor(llm.concurrency()) as pool:
        results = dict(pool.map(read, wanted))
    skipped = [n for n, rows in results.items() if rows is None]
    rows, warnings = vocab_pdf.merge([r for r in results.values() if r])
    vocab_pdf.write_csv(rows, out)

    print(f"Pages read: {len(wanted) - len(skipped)}/{len(wanted)}; words: {len(rows)} -> {out}")
    if skipped:
        print(f"Not read (call cap): pages {skipped}")
    for w in warnings:
        print("  " + w)
    print(f"AI calls made: {client.calls} ({client.model}); tokens billed: {client.tokens['input']} in, "
          f"{client.tokens['output']} out; cost ~ {vocab_pdf.cost_usd(client.tokens):.4f} USD")


if __name__ == "__main__":
    main(sys.argv[1:])
