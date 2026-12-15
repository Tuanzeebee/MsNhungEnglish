"""Runs the OCR pipeline on a local book folder (no database, no S3) and prints per-test accuracy.

    python -m scripts.accuracy /book [test numbers...] [--out DIR] [--audio]

--out writes each test's draft JSON and crops there, for a look by hand. --audio also transcribes the
test audio with whisper (several minutes per test) and reports the audio marks found. Run it on the real ETS
folder on a dev machine only; never commit its output (copyrighted material)."""

import collections
import hashlib
import json
import os
import re
import sys
import time

from worker.classify import classify
from worker.pipeline import run


def flagged_paths(flags):
    return {f["path"] for f in flags if f["path"]}


def main(argv):
    out, transcribe = None, None
    if "--audio" in argv:
        from worker.audio import transcribe_words as transcribe

        argv = [a for a in argv if a != "--audio"]
    if "--out" in argv:
        i = argv.index("--out")
        out = argv[i + 1]
        argv = argv[:i] + argv[i + 2 :]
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
    title = os.path.basename(os.path.normpath(root))
    for test_no in sorted(n for n in tests if n > 0 and (not wanted or n in wanted)):
        mine = {}
        for n in (0, test_no):
            for kind, fs in tests.get(n, {}).items():
                mine.setdefault(kind, []).extend(fs)

        def read(f):
            with open(f["key"], "rb") as fh:
                return fh.read()

        def store(name, data):
            if out:
                path = os.path.join(out, f"test{test_no}", name)
                os.makedirs(os.path.dirname(path), exist_ok=True)
                with open(path, "wb") as fh:
                    fh.write(data)
            return name, f"local://{name}"

        t0 = time.time()
        draft, flags, stats = run(test_no, title, mine, read, store, audio_url=None, transcribe=transcribe)
        sections = draft["exam"]["sections"]
        paths = [(f"sections[{si}]", f"sections[{si}].questions[{qi}]") for si, s in enumerate(sections) for qi in range(len(s["questions"]))]
        bad = flagged_paths(flags)
        clean = sum(1 for sp, qp in paths if sp not in bad and qp not in bad)
        both = [n for n in stats.key if n in stats.marks]
        agree = sum(stats.key[n] == stats.marks[n] for n in both)
        kinds = collections.Counter(f["kind"] for f in flags)
        print(f"\nTest {test_no} ({time.time() - t0:.0f}s)")
        print(f"  questions parsed : {len(paths)}/200")
        print(f"  without flags    : {clean}/200 = {clean / 2:.1f}%")
        print(f"  answers key/marks: {len(stats.key)} / {len(stats.marks)}; both {len(both)}, agree {agree}"
              + (f" = {100 * agree / len(both):.1f}%" if both else ""))
        print(f"  flags by kind    : {dict(sorted(kinds.items()))}")
        if transcribe:
            groups = sum(1 for s in sections if s.get("part") and s["part"] <= 4)
            print(f"  audio marks      : {stats.marks_found}/{groups} listening groups")
        if out:
            with open(os.path.join(out, f"test{test_no}", "draft.json"), "w", encoding="utf-8") as fh:
                json.dump({"draft": draft, "flags": flags, "key": stats.key, "marks": stats.marks}, fh, ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main([a for a in sys.argv[1:] if not re.fullmatch(r"\s*", a)])
