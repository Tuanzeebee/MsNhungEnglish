"""Builds the exam draft ({exam, sources}) and its review flags. Pure: no OCR or image imports."""

from dataclasses import dataclass

from worker.parse import Box

LETTERS = "ABCD"
CONF_MIN = 70  # OCR confidence below this flags the question


@dataclass
class Crop:
    url: str
    page_key: str
    box: Box
    kind: str  # photo | passage


def _box(b):
    return [b.x, b.y, b.w, b.h]


def _question_box(q):
    page = q.lines[0].page
    on_page = [x for x in q.lines if x.page == page]
    x0 = min(x.x for x in on_page)
    y0 = min(x.y for x in on_page)
    x1 = max(x.x + x.w for x in on_page)
    y1 = max(x.y + x.h for x in on_page)
    return page, [x0, y0, x1 - x0, y1 - y0]


def build_draft(test_no, book_title, groups, answers, media, transcripts, audio_url, missing, answer_flags, page_keys):
    """groups: parse.Group list; answers: {n: letter}; media: {group.first: [Crop]};
    transcripts: {group.first: text}; missing: Vietnamese missing-file messages;
    answer_flags: merge_answers flags ({number, kind, message}); page_keys: {page: S3 key}."""
    flags, sources, sections = [], [], []
    seen = set()
    where = {}  # question number -> path

    def flag(path, kind, message):
        key = (path, kind) if path else (kind, message)  # unplaced flags (missing question/file) stay separate
        if key not in seen:
            seen.add(key)
            flags.append({"path": path, "kind": kind, "message": message})

    for si, g in enumerate(groups):
        listening = g.part is not None and g.part <= 4
        crops = media.get(g.first, [])
        section = {
            "part": g.part,
            "passage": "\n".join(x.text for x in g.passage_lines) if g.part in (6, 7) and g.passage_lines else None,
            "image_urls": [c.url for c in crops],
            "transcript": transcripts.get(g.first, "") if listening else "",
            "questions": [],
        }
        for k, c in enumerate(crops):
            sources.append({"section": si, "question": None, "image": k, "kind": c.kind, "page_key": c.page_key, "box": _box(c.box)})
        if g.part == 1 and not crops:
            flag(f"sections[{si}]", "missing_photo", "Chưa cắt được ảnh Part 1.")
        if g.part in (3, 4) and not crops and any("graphic" in q.prompt.lower() for q in g.questions):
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
                "prompt": prompt,
                "explanation": "",
                "options": [{"content": c, "is_correct": i < len(LETTERS) and LETTERS[i] == answer} for i, c in enumerate(contents)],
            })
            if q.guessed:
                flag(path, "low_conf", f"Câu {q.number}: số câu trên đề đọc không rõ, máy đoán là câu {q.number}. Cô kiểm tra số câu và đáp án.")
            if q.min_conf < CONF_MIN:
                flag(path, "low_conf", f"Câu {q.number}: chữ OCR chưa rõ, cô xem lại với ảnh gốc.")
            if q.lines and page_keys.get(q.lines[0].page):
                page, box = _question_box(q)
                sources.append({"section": si, "question": qi, "image": None, "kind": "question", "page_key": page_keys[page], "box": box, "number": q.number})
        sections.append(section)

    for f in answer_flags:
        if f["number"] in where:
            flag(where[f["number"]], f["kind"], f"Câu {f['number']}: {f['message']}")
    for n in range(1, 201):
        if n not in where:
            flag("", "missing_question", f"Không tách được câu {n}.")
    for message in missing:
        flag("", "missing_file", message)

    exam = {
        "title": f"{book_title} – Test {test_no}",
        "skill": "TOEIC",
        "level": "Trung cấp",
        "minutes": 120,
        "cover": "blue",
        "visibility": "members",
        "published": True,
        "audio_url": audio_url,
        "sections": sections,
    }
    return {"exam": exam, "sources": sources, "pages": [page_keys[p] for p in sorted(page_keys)]}, flags
