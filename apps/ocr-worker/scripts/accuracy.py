"""Reads a local ETS book folder with the AI model (no database, no S3) and prints per-test accuracy.

    python -m scripts.accuracy /book [test numbers...] [--out DIR] [--cache DIR] [--max-calls N] [--audio]

Only the wanted tests' folders and the book-wide files are mapped and read. --cache keeps every reply
as JSON so a rerun costs no calls; --max-calls stops after N real requests (every call costs money).
--out writes each test's draft JSON and crops there, for a look by hand. --audio also transcribes the test
audio with whisper and reports the audio marks found. Run it on the real ETS folder on a dev machine only;
never commit its output (copyrighted material)."""

import collections
import hashlib
import json
import os
import re
import sys
import time

from worker import llm
from worker.classify import classify
from worker.pipeline import map_book, run


def option(argv, name, default=None):
    if name not in argv:
        return argv, default
    i = argv.index(name)
    return argv[:i] + argv[i + 2 :], argv[i + 1]


def local_client(cache, max_calls):
    def path(key):
        return os.path.join(cache, f"{key}.json")

    def get(key):
        try:
            with open(path(key), encoding="utf-8") as fh:
                return json.load(fh)
        except FileNotFoundError:
            return None

    def put(key, value):
        with open(path(key), "w", encoding="utf-8") as fh:
            json.dump(value, fh, ensure_ascii=False)

    if cache:
        os.makedirs(cache, exist_ok=True)
    return llm.Client(cache_get=get if cache else None, cache_put=put if cache else None,
                      max_calls=int(max_calls) if max_calls else None)


def read(f):
    with open(f["key"], "rb") as fh:
        return fh.read()


def main(argv):
    transcribe = None
    if "--audio" in argv:
        from worker.audio import transcribe_words as transcribe

        argv = [a for a in argv if a != "--audio"]
    argv, out = option(argv, "--out")
    argv, cache = option(argv, "--cache")
    argv, max_calls = option(argv, "--max-calls")
    client = local_client(cache, max_calls)
    root, wanted = argv[0], {int(x) for x in argv[1:]}
    files = []
    for d, _, names in os.walk(root):
        for name in names:
            p = os.path.join(d, name)
            with open(p, "rb") as fh:
                sha = hashlib.sha256(fh.read()).hexdigest()
            files.append({"path": os.path.relpath(p, root), "key": p, "size": os.path.getsize(p), "sha256": sha})
    tests, unrecognized = classify(files)
    print("unrecognized:", unrecognized)
    keep = [f for n, kinds in tests.items() if n == 0 or not wanted or n in wanted for fs in kinds.values() for f in fs]
    title = os.path.basename(os.path.normpath(root))
    try:
        t0 = time.time()
        placed = map_book(keep, read, client)
        print(f"\nmap ({time.time() - t0:.0f}s, {client.calls} calls so far)")
        for f in placed:
            if f["kind"] == "doc":
                roles = collections.Counter((p["role"], p["test_no"] or tuple(p["tests"]) or None) for p in f["pages"])
                print(f"  {f['path']}: {dict(sorted(roles.items(), key=str))}")
        for test_no in sorted(n for n in {f["test_no"] for f in placed} | {p["test_no"] for f in placed for p in f.get("pages", []) if p["test_no"]}
                              if n and (not wanted or n in wanted)):
            report(test_no, title, [f for f in placed if f["test_no"] in (0, test_no)], client, out, transcribe)
    except (llm.CallCapReached, llm.QuotaExhausted) as e:
        print(f"\nstopped: {e}. Rerun with the same --cache to go on where it stopped.")
    print(f"\nAI calls made: {client.calls} ({client.model}); tokens billed: {client.tokens['input']} in, {client.tokens['output']} out")


def report(test_no, title, mine, client, out, transcribe):
    def store(name, data):
        if out:
            path = os.path.join(out, f"test{test_no}", name)
            os.makedirs(os.path.dirname(path), exist_ok=True)
            with open(path, "wb") as fh:
                fh.write(data)
        return name, f"local://{name}"

    t0 = time.time()
    draft, flags, stats = run(test_no, title, mine, read, store, audio_url=None, client=client, transcribe=transcribe)
    sections = draft["exam"]["sections"]
    paths = [(f"sections[{si}]", f"sections[{si}].questions[{qi}]") for si, s in enumerate(sections) for qi in range(len(s["questions"]))]
    bad = {f["path"] for f in flags if f["path"]}
    clean = sum(1 for sp, qp in paths if sp not in bad and qp not in bad)
    both = [n for n in stats.key if n in stats.marks]
    agree = sum(stats.key[n] == stats.marks[n] for n in both)
    kinds = collections.Counter(f["kind"] for f in flags)
    print(f"\nTest {test_no} ({time.time() - t0:.0f}s, {client.calls} calls so far)")
    print(f"  questions parsed : {len(paths)}/200")
    print(f"  without flags    : {clean}/200 = {clean / 2:.1f}%")
    print(f"  answers key/marks: {len(stats.key)} / {len(stats.marks)}; both {len(both)}, agree {agree}"
          + (f" = {100 * agree / len(both):.1f}%" if both else ""))
    print(f"  flags by kind    : {dict(sorted(kinds.items()))}")
    print(f"  missing          : {[f['message'] for f in flags if f['kind'] == 'missing_file']}")
    if transcribe:
        groups = sum(1 for s in sections if s.get("part") and s["part"] <= 4)
        print(f"  audio marks      : {stats.marks_found}/{groups} listening groups")
    if out:
        os.makedirs(os.path.join(out, f"test{test_no}"), exist_ok=True)
        with open(os.path.join(out, f"test{test_no}", "draft.json"), "w", encoding="utf-8") as fh:
            json.dump({"draft": draft, "flags": flags, "key": stats.key, "marks": stats.marks}, fh, ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main([a for a in sys.argv[1:] if not re.fullmatch(r"\s*", a)])
