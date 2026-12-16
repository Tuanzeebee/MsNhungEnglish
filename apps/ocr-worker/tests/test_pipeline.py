"""Pipeline with a fake Gemini client and tiny self-made images (never real ETS material)."""

from datetime import datetime, timezone

import pytest

cv2 = pytest.importorskip("cv2")  # Docker-only, like the pipeline itself
import numpy as np  # noqa: E402

from worker import llm, pipeline  # noqa: E402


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
    assert notes == ["Book/LC.png: Gemini không xem được trang 1–1; các trang này bị bỏ qua."]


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
        "questions": {"questions": [{"number": 147, "prompt": "Why?", "unclear": False, "box_2d": [0, 0, 500, 500],
                                     "options": [{"letter": L, "text": L.lower()} for L in "ABCD"]}],
                      "blocks": [{"first": 147, "last": 147, "kind": "passage", "box_2d": [500, 0, 900, 1000], "text": "Memo"}]},
        "key": {"cells": ["147 C"]},
    })
    draft, flags, stats, stored = run(files, client)
    assert sorted(client.kinds) == ["key", "questions"]
    (section,) = draft["exam"]["sections"]
    assert section["part"] == 7 and section["passage"] == "Memo"
    assert [o["is_correct"] for o in section["questions"][0]["options"]] == [False, False, True, False]
    assert section["image_urls"] == ["https://cdn.example.com/crops/3-1.jpg"]
    assert draft["pages"] == ["imports/x/pages/3-0.jpg"]
    assert stats.key == {147: "C"}
    assert "Thiếu file audio (.mp3)." in {f["message"] for f in flags if f["kind"] == "missing_file"}


def test_run_drops_conflicting_answer_cells():
    files = [doc("Book/k1.png", 0, [page(0, "answer_key", tests=[3])]), doc("Book/k2.png", 0, [page(0, "answer_key", tests=[3])])]
    replies = iter([{"cells": ["1 A", "2 B"]}, {"cells": ["1 A", "2 C"]}])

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
    assert "Gemini không đọc được trang 1 của Test 3/de.png; cô nhập tay phần này." in {f["message"] for f in flags}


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
    client = Fake({"questions": all_questions(range(101, 201))})
    draft, _, _, _ = run(files, client)
    assert client.kinds == ["questions", "questions"]
    assert len(draft["pages"]) == 2


def test_run_reads_a_book_transcript_only_without_one_in_the_folder():
    reply = {"segments": [{"first": 32, "last": 34, "text": "M: Hi."}], "marked": []}
    files = [doc("Test 3/script.png", 3, [page(0, "transcript", 3)]), doc("Book/LC.png", 0, [page(0, "transcript", 3)])]
    client = Fake({"transcript": reply, "questions": all_questions(range(32, 201))})
    run(files, client)
    assert client.kinds == ["transcript"]
    client = Fake({"transcript": reply})
    run([files[1]], client)
    assert client.kinds == ["transcript"]  # nothing in the folder: the book's copy is read
