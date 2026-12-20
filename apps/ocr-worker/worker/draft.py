"""Builds the exam draft ({exam, sources, pages}) and its review flags from assembled groups. Pure."""

from dataclasses import replace

LETTERS = "ABCD"
HALVES = {"listening": (1, 100, 45), "reading": (101, 200, 75), None: (1, 200, 120)}  # first, last question, minutes


def _box(b):
    return [b.x, b.y, b.w, b.h]


def build_draft(test_no, book_title, groups, answers, transcripts, audio_url, missing, answer_flags, pages, half=None):
    """groups: assemble.Group list (images carry their stored url); answers: {n: letter};
    transcripts: {group.first: text}; missing: Vietnamese missing-file messages;
    answer_flags: merge_answers flags ({number, kind, message}); pages: S3 keys of every page scan;
    half: "listening" / "reading" when groups hold only that half of the test; "custom" for a teacher's own
    exam (no parts, numbered from 1, titled after the upload)."""
    flags, sources, sections = [], [], []
    custom = half == "custom"
    over = False
    if custom:  # the server takes numbers 1-200 only: what lies past them is left out, and the teacher told
        over = any(q.number > 200 for g in groups for q in g.questions)
        groups = [replace(g, questions=[q for q in g.questions if q.number <= 200]) for g in groups]
        groups = [g for g in groups if g.questions]
        n = max((q.number for g in groups for q in g.questions), default=0)
        first_question, last_question, minutes = 1, n, min(300, max(10, sum(len(g.questions) for g in groups)))
    else:
        first_question, last_question, minutes = HALVES[half]
    seen = set()
    where = {}  # question number -> path

    def flag(path, kind, message):
        key = (path, kind) if path else (kind, message)  # unplaced flags (missing question/file) stay separate
        if key not in seen:
            seen.add(key)
            flags.append({"path": path, "kind": kind, "message": message})

    for si, g in enumerate(groups):
        listening = g.part is not None and g.part <= 4
        images = [i for i in g.images if i.url]
        section = {
            "part": g.part,
            "passage": g.passage if custom or g.part in (6, 7) else None,
            "image_urls": [i.url for i in images],
            "transcript": transcripts.get(g.first, "") if listening else "",
            "questions": [],
        }
        for k, i in enumerate(images):
            sources.append({"section": si, "question": None, "image": k, "kind": i.kind, "page_key": i.page_key, "box": _box(i.box)})
        if g.part == 1 and not images:
            flag(f"sections[{si}]", "missing_photo", "Chưa cắt được ảnh Part 1.")
        if g.part in (3, 4) and not images and any("graphic" in q.prompt.lower() for q in g.questions):
            flag(f"sections[{si}]", "missing_photo", "Câu hỏi nhắc tới hình/bảng nhưng chưa cắt được ảnh.")

        for qi, q in enumerate(g.questions):
            path = f"sections[{si}].questions[{qi}]"
            where[q.number] = path
            if g.part in (1, 2):
                prompt, contents = "", list(LETTERS[: 3 if g.part == 2 else 4])
            else:
                prompt = q.prompt or (f"Chọn đáp án cho chỗ trống số {q.number}." if g.part == 6 else "")
                contents = q.options
                if len(contents) != 4 or "" in contents:
                    found = sum(bool(c) for c in contents)
                    flag(path, "option_count", f"Câu {q.number}: tách được {found} lựa chọn, cần 4.")
            answer = answers.get(q.number)
            section["questions"].append({
                "number": q.number,
                "prompt": prompt,
                "explanation": "",
                "options": [{"content": c, "is_correct": i < len(LETTERS) and LETTERS[i] == answer} for i, c in enumerate(contents)],
            })
            if q.unclear:
                flag(path, "low_conf", f"Câu {q.number}: chữ chưa rõ, cô xem lại với ảnh gốc.")
            if q.page_key and q.box:
                sources.append({"section": si, "question": qi, "image": None, "kind": "question", "page_key": q.page_key, "box": _box(q.box), "number": q.number})
        sections.append(section)

    for f in answer_flags:
        if f["number"] in where:
            flag(where[f["number"]], f["kind"], f"Câu {f['number']}: {f['message']}")
    for n in range(first_question, last_question + 1):
        if n not in where:
            flag("", "missing_question", f"Không tách được câu {n}.")
    if over:
        flag("", "missing_question", "Đề quá 200 câu, cô tách thành hai đề.")
    for message in missing:
        flag("", "missing_file", message)

    exam = {
        "title": book_title if custom else f"{book_title} – Test {test_no}" + (f" ({half.capitalize()})" if half else ""),
        "skill": "Grammar" if custom else "TOEIC",
        "level": "Cơ bản" if custom else "Trung cấp",
        "minutes": minutes,
        "cover": "blue",
        "visibility": "members",
        "published": True,
        "audio_url": audio_url,
        "sections": sections,
    }
    return {"exam": exam, "sources": sources, "pages": list(pages)}, flags
