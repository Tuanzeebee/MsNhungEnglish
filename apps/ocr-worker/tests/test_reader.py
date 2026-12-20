import pytest

from worker import reader
from worker.reader import Box


class Fake:
    def __init__(self, reply):
        self.reply, self.seen = reply, []

    def call(self, kind, parts, schema, version=1, check=None):
        self.seen.append((kind, parts))
        assert check is not None  # every reader validates before the reply may be cached
        check(self.reply)
        return self.reply


def test_box_px_pads_and_clamps():
    # [xmin, ymin, xmax, ymax] in pixels of a 1000 x 2000 px page, 1.5% padding
    assert reader.box_px([200, 200, 600, 1000], 1000, 2000, page=3) == Box(3, 185, 170, 430, 860)
    assert reader.box_px([0, 0, 1000, 2000], 1000, 2000, page=0) == Box(0, 0, 0, 1000, 2000)
    assert reader.box_px([-50, 10, 5000, 90], 1000, 2000, page=0, pad=0) == Box(0, 0, 10, 1000, 80)


def test_box_px_rejects_empty():
    assert reader.box_px([500, 500, 900, 500], 1000, 1000, page=0) is None
    assert reader.box_px([100, 600, 900, 200], 1000, 1000, page=0) is None
    assert reader.box_px([1, 2, 3], 1000, 1000, page=0) is None
    assert reader.box_px(None, 1000, 1000, page=0) is None


def test_read_questions_places_options_by_letter():
    reply = {
        "questions": [
            {"number": 101, "prompt": "She ___ to work.", "unclear": False, "box_2d": [0, 0, 1000, 100],
             "options": [{"letter": "B", "text": "goes"}, {"letter": "C", "text": "going"}, {"letter": "D", "text": "gone"}]},
            {"number": 102, "prompt": "x", "unclear": True,
             "options": [{"letter": "A", "text": "a"}, {"letter": "A", "text": "again"}, {"letter": "B", "text": "b"}]},
            {"number": 999, "prompt": "not a TOEIC number", "unclear": False, "options": []},
        ],
        "blocks": [],
    }
    client = Fake(reply)
    questions, blocks = reader.read_questions(b"jpg", page=2, size=(1000, 1000), client=client)
    assert [q.number for q in questions] == [101, 102]
    assert questions[0].options == ["", "goes", "going", "gone"]
    assert questions[0].box == Box(2, 0, 0, 1000, 115)
    assert questions[1].options == ["a", "b"] and questions[1].unclear
    assert client.seen[0][0] == "questions"


def test_questions_prompt_gives_the_page_size():
    client = Fake({"questions": [], "blocks": []})
    reader.read_questions(b"jpg", page=0, size=(1496, 2323), client=client)
    prompt = client.seen[0][1][0]["text"]
    assert "[xmin, ymin, xmax, ymax] in pixels" in prompt and "1496 pixels wide and 2323 pixels high" in prompt


def test_read_questions_snaps_question_boxes_before_padding_them():
    reply = {"questions": [{"number": 101, "prompt": "x", "unclear": False, "options": [], "box_2d": [100, 100, 900, 200]}],
             "blocks": [{"first": 101, "last": 101, "kind": "picture", "box_2d": [100, 300, 900, 400], "text": None}]}
    snap = lambda box: Box(box.page, box.x, box.y, 300, box.h)  # noqa: E731
    (q,), (b,) = reader.read_questions(b"jpg", page=0, size=(1000, 1000), client=Fake(reply), snap=snap)
    assert q.box == Box(0, 85, 85, 330, 130)
    assert b.box == Box(0, 85, 285, 830, 130)  # pictures are cut as the model framed them


def test_read_questions_accepts_null_box_and_text():
    reply = {"questions": [{"number": 101, "prompt": None, "unclear": False, "options": [], "box_2d": None}],
             "blocks": [{"first": 101, "last": 101, "kind": "passage", "box_2d": [0, 0, 10, 10], "text": None}]}
    (q,), (b,) = reader.read_questions(b"jpg", page=0, size=(100, 100), client=Fake(reply))
    assert q.box is None and q.prompt == "" and b.text == ""


def test_read_questions_blocks():
    reply = {"questions": [], "blocks": [
        {"first": 62, "last": 64, "kind": "picture", "box_2d": [500, 100, 800, 300]},
        {"first": 147, "last": 148, "kind": "passage", "box_2d": [0, 0, 500, 500], "text": "Dear staff,"},
        {"first": 5, "last": 3, "kind": "picture", "box_2d": [0, 0, 10, 10]},
    ]}
    _, blocks = reader.read_questions(b"jpg", page=0, size=(1000, 1000), client=Fake(reply))
    assert [(b.first, b.last, b.kind, b.text) for b in blocks] == [(62, 64, "picture", ""), (147, 148, "passage", "Dear staff,")]
    assert blocks[0].box == Box(0, 485, 85, 330, 230)


@pytest.mark.parametrize(("question_1", "style"), [
    ("ⓐ ⓑ ⓒ ⓓ", "choices_unmarked"),
    ("ⓐ ⓑ ⓒ ⓓ", "one_letter"),  # the style contradicts what it copied
    ("(a) (b) (c) (d)", "choices_one_marked"),  # at best somebody's own answers
    ("(D)", "one_letter"),  # not the letter it then gave question 1
    ("", "one_letter"),
])
def test_an_answer_sheet_gives_no_answers(question_1, style):
    """The model fills in letters for an empty bubble sheet; they must not become the test's answers."""
    client = Fake({"question_1": question_1, "style": style, "cells": ["1 A", "2 B"]})
    assert reader.read_key(b"jpg", 3, client) == {}


def test_read_key_parses_cells():
    client = Fake({"question_1": "(B)", "style": "one_letter", "cells": ["1 B", "2 (C)", "x", "300 A", "3 d", "1 A"]})
    assert reader.read_key(b"jpg", 4, client) == {1: "B", 2: "C", 3: "D"}
    assert "TEST 4" in client.seen[0][1][0]["text"]


def test_read_transcript():
    client = Fake({
        "segments": [{"first": 32, "last": 34, "text": "M: Hello.\nW: Hi."}, {"first": 0, "last": 0, "text": "x"}],
        "marked": [{"number": 32, "letter": "A"}, {"number": 33, "letter": "Z"}],
    })
    segments, marked = reader.read_transcript(b"jpg", client)
    assert segments == [(32, 34, "M: Hello.\nW: Hi.")]
    assert marked == {32: "A"}


@pytest.mark.parametrize("fn", [
    lambda c: reader.read_questions(b"jpg", 0, (10, 10), c),
    lambda c: reader.read_key(b"jpg", 1, c),
    lambda c: reader.read_transcript(b"jpg", c),
])
def test_read_page_rejects_bad_json(fn):
    with pytest.raises(ValueError):
        fn(Fake({"something": "else"}))


def test_read_questions_custom_prompt():
    client = Fake({"questions": [], "blocks": []})
    reader.read_questions(b"jpg", page=0, size=(100, 100), client=client, source="custom")
    reader.read_questions(b"jpg", page=0, size=(100, 100), client=client)
    custom, toeic = (parts[0]["text"] for _, parts in client.seen)
    assert custom.startswith("This is one page of an English test or exercise. Return every question")
    assert "TOEIC" not in custom and "TOEIC" in toeic


def test_read_questions_custom_keeps_numbers_over_200():
    reply = {"questions": [{"number": 250, "prompt": "x", "unclear": False, "options": []}], "blocks": []}
    (q,), _ = reader.read_questions(b"jpg", page=0, size=(100, 100), client=Fake(reply), source="custom")
    assert q.number == 250
    assert reader.read_questions(b"jpg", page=0, size=(100, 100), client=Fake(reply))[0] == []
