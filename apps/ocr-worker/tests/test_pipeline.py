"""Pipeline with a fake AI client and tiny self-made images (never real ETS material)."""

from datetime import datetime, timezone

import pytest

cv2 = pytest.importorskip("cv2")  # Docker-only, like the pipeline itself
import numpy as np  # noqa: E402

from worker import llm, pipeline  # noqa: E402
from worker.markers import Word  # noqa: E402


def png(w=200, h=300):
    ok, buf = cv2.imencode(".png", np.full((h, w, 3), 255, np.uint8))
    return buf.tobytes()


class Fake:
    def __init__(self, replies):
        self.replies, self.kinds = replies, []

    def call(self, kind, parts, schema, version=1, check=None):
        self.kinds.append(kind)
        reply = self.replies[kind]
        if isinstance(reply, Exception):
            raise reply
        if check:  # like llm.Client: an unusable reply raises ValueError
            check(reply)
        return reply


def doc(path, test_no, pages=None):
    return {"path": path, "key": path, "size": 1, "kind": "doc", "test_no": test_no, **({"pages": pages} if pages is not None else {})}


def page(index, role, test_no=None, tests=None):
    return {"index": index, "role": role, "test_no": test_no, "tests": tests or [], "rotation": 0}


def test_map_book_maps_docs_only():
    files = [doc("Book/LC.png", 0), {"path": "Test 4/a.mp3", "key": "a", "kind": "audio", "test_no": 4}]
    client = Fake({"map": {"pages": [{"page": 1, "role": "questions", "test_no": 2}]}})
    out = pipeline.map_book(files, lambda f: png(), client)
    assert out[0]["pages"] == [page(0, "questions", 2)]
    assert "pages" not in out[1] and client.kinds == ["map"]


def test_map_book_notes_pages_it_could_not_place():
    notes = []
    pipeline.map_book([doc("Book/LC.png", 0)], lambda f: png(), Fake({"map": {"broken": True}}), notes=notes)
    assert notes == ["Book/LC.png: AI không xem được trang 1–1; các trang này bị bỏ qua."]


def run(files, client, **kw):
    stored = {}

    def store(name, data):
        stored[name] = data
        return f"imports/x/{name}", f"https://cdn.example.com/{name}"

    draft, flags, stats = pipeline.run(3, "[Dữ liệu mẫu]", files, lambda f: png(), store, audio_url=None, client=client, **kw)
    return draft, flags, stats, stored


def test_run_reads_pages_of_this_test():
    files = [
        doc("Test 3/de.png", 3, [page(0, "questions", 3)]),
        doc("Book/key.png", 0, [page(0, "answer_key", tests=[3, 4])]),
        doc("Book/LC.png", 0, [page(0, "questions", 5)]),  # another test's page: never read
    ]
    client = Fake({
        "questions": {"questions": [{"number": 147, "prompt": "Why?", "unclear": False, "box_2d": [0, 0, 100, 150],
                                     "options": [{"letter": L, "text": L.lower()} for L in "ABCD"]}],
                      "blocks": [{"first": 147, "last": 147, "kind": "passage", "box_2d": [0, 150, 200, 270], "text": "Memo"}]},
        "key": {"question_1": "(C)", "style": "one_letter", "cells": ["147 C"]},
    })
    draft, flags, stats, stored = run(files, client)
    assert sorted(client.kinds) == ["key", "questions"]
    (section,) = draft["exam"]["sections"]
    assert section["part"] == 7 and section["passage"] == "Memo"
    assert [o["is_correct"] for o in section["questions"][0]["options"]] == [False, False, True, False]
    assert section["image_urls"] == ["https://cdn.example.com/crops/3-1.jpg"]
    assert draft["pages"] == ["imports/x/pages/3-0.jpg"]
    assert stats.key == {147: "C"}
    assert any("không có file audio" in n for n in stats.notes) and not any("audio" in f["message"] for f in flags)


def test_run_drops_conflicting_answer_cells():
    files = [doc("Book/k1.png", 0, [page(0, "answer_key", tests=[3])]), doc("Book/k2.png", 0, [page(0, "answer_key", tests=[3])])]
    replies = iter([{"question_1": "(A)", "style": "one_letter", "cells": ["1 A", x]} for x in ("2 B", "2 C")])

    class Two(Fake):
        def call(self, kind, parts, schema, version=1, check=None):
            return next(replies)

    _, _, stats, _ = run(files, Two({}))
    assert stats.key == {1: "A"}


def test_run_lists_what_is_missing():
    _, flags, _, _ = run([], Fake({}))
    messages = {f["message"] for f in flags if f["kind"] == "missing_file"}
    assert "Không tìm thấy trang đề của Test 3 trong các file đã tải lên." in messages
    assert "Không tìm thấy bảng đáp án của Test 3." in messages


def test_run_notes_an_unreadable_page_and_goes_on():
    files = [doc("Test 3/de.png", 3, [page(0, "questions", 3)])]
    _, flags, _, _ = run(files, Fake({"questions": {"garbage": True}}))
    assert "AI không đọc được trang 1 của Test 3/de.png; cô nhập tay phần này." in {f["message"] for f in flags}


def test_run_stops_on_quota():
    files = [doc("Test 3/de.png", 3, [page(0, "questions", 3)])]
    with pytest.raises(llm.QuotaExhausted):
        run(files, Fake({"questions": llm.QuotaExhausted(datetime.now(timezone.utc))}))


def all_questions(numbers):
    return {"questions": [{"number": n, "prompt": "Q?", "unclear": False, "box_2d": [0, 0, 10, 10],
                           "options": [{"letter": L, "text": L.lower()} for L in "ABCD"]} for n in numbers], "blocks": []}


def test_run_skips_book_pages_when_the_test_folder_has_every_printed_question():
    files = [doc("Test 3/de.png", 3, [page(0, "questions", 3)]), doc("Book/LC.png", 0, [page(0, "questions", 3)])]
    client = Fake({"questions": all_questions(range(32, 201))})
    draft, _, _, stored = run(files, client)
    assert client.kinds == ["questions"]  # the whole-book copy of the same test is never sent
    assert draft["pages"] == ["imports/x/pages/3-0.jpg"] and "pages/3-1.jpg" not in stored


def test_run_reads_book_pages_for_what_the_folder_lacks():
    files = [doc("Test 3/de.png", 3, [page(0, "questions", 3)]), doc("Book/LC.png", 0, [page(0, "questions", 3)])]
    client = Fake({"questions": all_questions(range(101, 200))})  # 200 is missing
    draft, _, _, _ = run(files, client)
    assert client.kinds == ["questions", "questions"]
    assert len(draft["pages"]) == 2


def test_run_reads_book_pages_for_questions_only_named_in_the_folder():
    reply = all_questions(range(32, 201))
    reply["questions"][-1] = {"number": 200, "prompt": "", "options": [], "unclear": False, "box_2d": None}
    files = [doc("Test 3/de.png", 3, [page(0, "questions", 3)]), doc("Book/LC.png", 0, [page(0, "questions", 3)])]
    client = Fake({"questions": reply})
    run(files, client)
    assert client.kinds == ["questions", "questions"]


def test_run_reads_a_book_transcript_only_without_one_in_the_folder():
    reply = {"segments": [{"first": 32, "last": 34, "text": "M: Hi."}], "marked": []}
    files = [doc("Test 3/script.png", 3, [page(0, "transcript", 3)]), doc("Book/LC.png", 0, [page(0, "transcript", 3)])]
    client = Fake({"transcript": reply, "questions": all_questions(range(32, 201))})
    run(files, client)
    assert client.kinds == ["transcript"]
    client = Fake({"transcript": reply})
    run([files[1]], client)
    assert client.kinds == ["transcript"]  # nothing in the folder: the book's copy is read


def test_question_boxes_follow_the_ink():
    """The model's box stops short of the line's end: the stored box reaches it, but not the next column."""
    img = np.full((300, 200, 3), 255, np.uint8)
    img[50:60, 20:90] = 0  # this question's line
    img[50:60, 110:180] = 0  # the next column
    data = cv2.imencode(".png", img)[1].tobytes()
    reply = {"questions": [{"number": 101, "prompt": "Q?", "unclear": False, "box_2d": [20, 45, 70, 65],
                            "options": [{"letter": L, "text": L} for L in "ABCD"]}], "blocks": []}
    draft, _, _ = pipeline.run(3, "[Dữ liệu mẫu]", [doc("Test 3/de.png", 3, [page(0, "questions", 3)])], lambda f: data,
                               lambda name, data: (name, name), audio_url=None, client=Fake({"questions": reply}))
    x, _, w, _ = next(s["box"] for s in draft["sources"] if s["kind"] == "question")
    assert 15 <= x <= 20 and 90 <= x + w <= 95


def test_huge_scans_are_scaled_down_before_they_are_sent():
    """The API refuses an image of more than 30,000 patches of 32 px."""
    seen = []

    class Sized(Fake):
        def call(self, kind, parts, schema, version=1, check=None):
            seen.append(parts[0]["text"])
            return super().call(kind, parts, schema, version, check)

    files = [doc("Test 3/de.png", 3, [page(0, "questions", 3)])]
    pipeline.run(3, "[Dữ liệu mẫu]", files, lambda f: png(6000, 8000), lambda name, data: (name, name), audio_url=None,
                 client=Sized({"questions": {"questions": [], "blocks": []}}))
    assert "3000 pixels wide and 4000 pixels high" in seen[0]


AUDIO = {"path": "Test 3/a.mp3", "key": "a", "kind": "audio", "test_no": 3}


def test_run_without_audio_makes_a_reading_exam():
    """Nobody can take the listening half without its audio: the rest must still be publishable."""
    files = [doc("de.png", 3, [page(0, "questions", 3)])]
    draft, flags, stats, _ = run(files, Fake({"questions": all_questions(range(32, 201))}))
    exam = draft["exam"]
    assert {s["part"] for s in exam["sections"]} == {5, 6, 7} and sum(len(s["questions"]) for s in exam["sections"]) == 100
    assert exam["minutes"] == 75 and exam["title"].endswith("(Reading)")
    assert not [f for f in flags if f["kind"] == "missing_question"]
    assert len(stats.notes) == 1


def test_run_keeps_listening_pages_without_audio_when_there_is_nothing_else():
    draft, flags, stats, _ = run([doc("lc.png", 3, [page(0, "questions", 3)])], Fake({"questions": all_questions(range(32, 101))}))
    assert len([q for s in draft["exam"]["sections"] for q in s["questions"]]) == 100 and stats.notes == []
    assert "Thiếu file audio (.mp3)." in {f["message"] for f in flags}


def test_run_reports_what_whisper_heard_for_each_group():
    words = [Word(w, i * 1000, i * 1000 + 500) for i, w in enumerate("Number 7. Where is it? Number 8. Who called? Questions 32 through 34 refer. Hello.".split())]
    files = [doc("de.png", 3, [page(0, "questions", 3)]), AUDIO]
    draft, _, stats, _ = run(files, Fake({"questions": all_questions(range(32, 201))}), transcribe=lambda mp3, beat: words)
    sections = draft["exam"]["sections"]
    assert stats.heard[6] == "Number 7. Where is it?" and stats.heard[7].startswith("Number 8. Who called?")
    group = next(i for i, s in enumerate(sections) if s["part"] == 3)
    assert stats.heard[group] == "Questions 32 through 34 refer. Hello."
    assert stats.heard[8] == stats.heard[7]  # no mark of its own: it was said somewhere in the group before it
    assert sections[6]["transcript"] == ""  # a hearing, not the printed script


def test_run_listening_only_leaves_the_reading_half_out():
    files = [doc("de.png", 3, [page(0, "questions", 3)]), AUDIO]
    draft, flags, stats, _ = run(files, Fake({"questions": all_questions(range(32, 201))}), half="listening")
    exam = draft["exam"]
    assert {s["part"] for s in exam["sections"]} == {1, 2, 3, 4} and sum(len(s["questions"]) for s in exam["sections"]) == 100
    assert exam["minutes"] == 45 and exam["title"].endswith("(Listening)") and stats.notes == []
    assert not [f for f in flags if f["kind"] == "missing_question" or "Reading" in f["message"]]


def test_run_reading_only_ignores_the_audio():
    files = [doc("de.png", 3, [page(0, "questions", 3)]), AUDIO]
    draft, _, stats, _ = run(files, Fake({"questions": all_questions(range(32, 201))}), half="reading", transcribe=lambda *_: pytest.fail("no listening"))
    assert draft["exam"]["minutes"] == 75 and {s["part"] for s in draft["exam"]["sections"]} == {5, 6, 7} and stats.notes == []


def test_run_says_so_when_the_chosen_half_is_not_in_the_file():
    files = [doc("de.png", 3, [page(0, "questions", 3)]), AUDIO]
    _, flags, _, _ = run(files, Fake({"questions": all_questions(range(101, 201))}), half="listening")
    assert any("Không tìm thấy câu Listening" in f["message"] for f in flags)


def test_run_custom():
    files = [doc("de.png", 3, [page(0, "questions", 3)]), doc("dap an.png", 3, [page(0, "answer_key", tests=[3])])]
    client = Fake({
        "questions": {"questions": [{"number": n, "prompt": f"Q{n}?", "unclear": False, "box_2d": [0, 40 * n, 100, 40 * n + 30],
                                     "options": [{"letter": L, "text": L.lower()} for L in "ABCD"]} for n in (1, 2, 3)],
                      "blocks": [{"first": 2, "last": 3, "kind": "passage", "box_2d": [0, 200, 200, 280], "text": "Story"}]},
        "key": {"question_1": "B", "style": "one_letter", "cells": ["1 B", "2 C", "3 A"]},
    })
    heard = []
    draft, flags, stats, _ = run(files, client, half="custom", transcribe=lambda *a: heard.append(a))
    sections = draft["exam"]["sections"]
    assert [len(s["questions"]) for s in sections] == [1, 2] and sections[1]["passage"] == "Story"
    assert [s["part"] for s in sections] == [None, None]
    letters = ["".join("ABCD"[i] for i, o in enumerate(x["options"]) if o["is_correct"]) for s in sections for x in s["questions"]]
    assert letters == ["B", "C", "A"]
    assert heard == [] and not any(f["kind"] == "missing_file" for f in flags)


def test_run_custom_still_says_the_key_is_missing():
    files = [doc("de.png", 3, [page(0, "questions", 3)])]
    _, flags, _, _ = run(files, Fake({"questions": all_questions([1])}), half="custom")
    assert [f["message"] for f in flags if f["kind"] == "missing_file"] == ["Không tìm thấy trang đáp án trong các file đã tải lên."]


def test_run_custom_without_pages_names_no_test():
    files = [doc("dap an.png", 3, [page(0, "answer_key", tests=[3])])]
    _, flags, _, _ = run(files, Fake({"key": {"question_1": "B", "style": "one_letter", "cells": ["1 B"]}}), half="custom")
    assert "Không tìm thấy trang đề nào trong các file đã tải lên." in [f["message"] for f in flags]
    assert not any("Test" in f["message"] for f in flags)


def test_solving_a_custom_exam_drops_its_missing_key_line(monkeypatch):
    from worker import main

    monkeypatch.setattr(main.assist, "run_solve", lambda *a: 1)
    monkeypatch.setattr(main, "client", lambda: None)
    flags = [{"path": "", "kind": "missing_file", "message": pipeline.NO_KEY_CUSTOM}]
    main.solve(1, {}, flags, {}, lambda: None)
    assert flags == []


def test_run_custom_reads_a_transcript_page_without_failing():
    files = [doc("de.png", 3, [page(0, "questions", 3)]), doc("script.png", 3, [page(0, "transcript", 3)])]
    client = Fake({"questions": all_questions([1]), "transcript": {"segments": [{"first": 1, "last": 1, "text": "A: Hi."}], "marked": []}})
    draft, _, _, _ = run(files, client, half="custom")
    assert sorted(client.kinds) == ["questions", "transcript"] and len(draft["exam"]["sections"]) == 1


def test_run_custom_flags_a_number_printed_twice():
    files = [doc("bai 1.png", 3, [page(0, "questions", 3)]), doc("bai 2.png", 3, [page(0, "questions", 3)])]
    _, flags, _, _ = run(files, Fake({"questions": all_questions([1, 2])}), half="custom")
    messages = [f["message"] for f in flags]
    assert "Câu 1, 2 có ở hai chỗ trong file đề nên máy chỉ giữ một lần; cô xem lại và thêm phần còn thiếu." in messages
