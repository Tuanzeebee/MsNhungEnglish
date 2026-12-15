from worker.answers import answers_from_marks, merge_answers, parse_key_grid
from worker.parse import Line


def test_key_grid_noise():
    text = "\n".join([
        "ETS 1000 LC",
        "TEST 1",
        "1 (D) 2 (C) 3 (B) 4 (C) 5 (D) 1 (B) 2 (D)",
        "56 (A) 57(B) 58 (A) 59(C) 460 (B)",
        "91 (0D) 92(D)",
        "TEST 2",
        "1 (B) 2 (A)",
    ])
    keys = parse_key_grid(text)
    assert keys[1] == {1: "D", 2: "C", 3: "B", 4: "C", 5: "D", 56: "A", 57: "B", 58: "A", 59: "C", 91: "D", 92: "D"}
    assert 460 not in keys[1] and 60 not in keys[1]
    assert keys[2] == {1: "B", 2: "A"}


def test_merge_answers():
    answers, flags = merge_answers({1: "A", 2: "B"}, {1: "A", 2: "C", 3: "D"}, [1, 2, 3, 4])
    assert answers == {1: "A", 2: "B", 3: "D"}
    assert sorted((f["number"], f["kind"]) for f in flags) == [(2, "answer_mismatch"), (3, "low_conf"), (4, "answer_missing")]
    assert next(f for f in flags if f["number"] == 3)["message"] == "Đáp án chỉ có 1 nguồn"


def ln(text, y, red=False, ink=0.10):
    return Line(text=text, conf=95, x=100, y=y, w=400, h=30, page=1, red=red, ink=ink)


def test_answers_from_red_and_bold():
    lines = [
        ln("32", 100), ln("Who most likely are the speakers?", 140),
        ln("(A) Chefs", 180), ln("(B) Florists", 220, red=True), ln("(C) Bank tellers", 260), ln("(D) Fashion designers", 300),
        ln("101. Aberdeen Bank offers a range of services", 400),
        ln("(A) meet", 440), ln("(B) to meet", 480, ink=0.16), ln("(C) is meeting", 520), ln("(D) meetings", 560),
        ln("102. ------- staff are asked to", 600),  # no mark: no answer
        ln("(A) Every", 640), ln("(B) All", 680, ink=0.11), ln("(C) Each", 720), ln("(D) Any", 760),
    ]
    assert answers_from_marks(lines) == {32: "B", 101: "B"}
