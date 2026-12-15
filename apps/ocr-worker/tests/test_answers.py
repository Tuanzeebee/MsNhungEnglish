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
    # "460" right after 59 is cell 60 with a stray digit (seen in the real keys)
    assert keys[1] == {1: "D", 2: "C", 3: "B", 4: "C", 5: "D", 56: "A", 57: "B", 58: "A", 59: "C", 60: "B", 91: "D", 92: "D"}
    assert 460 not in keys[1]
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


def test_complete_key_grid_needs_no_second_source():
    key = {n: "A" for n in range(1, 201)}
    answers, flags = merge_answers(key, {5: "B"}, [4, 5])
    assert answers == {4: "A", 5: "A"}
    assert [(f["number"], f["kind"]) for f in flags] == [(5, "answer_mismatch")]


def test_incomplete_key_grid_still_flags_single_source():
    key = {n: "A" for n in range(1, 200)}  # 200 is missing
    _, flags = merge_answers(key, {}, [4])
    assert [(f["number"], f["kind"]) for f in flags] == [(4, "low_conf")]


def test_key_grid_reads_misread_brackets():
    # OCR turns "(" into "{", "[", "|" or "1": "42(A)" -> "421A)", "169(D)" -> "169{D)".
    keys = parse_key_grid("TEST 3\n41(B) 421A) 43 [C) 44|D) 6 {A)\n169{D) 170 (A)")
    assert keys[3] == {41: "B", 42: "A", 43: "C", 44: "D", 6: "A", 169: "D", 170: "A"}


def test_key_grid_uses_the_cell_order_to_fix_misread_numbers():
    text = (
        "TEST 4\n"
        "11 (4) 12(B) 131A) 14(C) 15 (A)\n"      # 13 with "(" read as "1"; "(4)" is A
        "81 (C) 82(D) 83(C) 984 (D) 85 (B)\n"    # stray leading digit
        "91(D) 92(C) 93(C) 9% (A) 95 (A)\n"      # "%" for 4
        "116(B) 117(A) 118(A) 119(8) 120 (D)\n"  # "(8)" is B
        "126(C) 127(D) 128(B) 129(B) 130 (D)\n"
        "131 (C) 132 (A)\n"
        "TEST 9\n11(C) 12(C) 13(B) 114A) $15 (B) 22{(C) 23/(D)"
    )
    keys = parse_key_grid(text)
    t4 = keys[4]
    assert (t4[11], t4[13], t4[14]) == ("A", "A", "C")
    assert (t4[84], t4[94], t4[119]) == ("D", "A", "B")
    assert t4[131] == "C"  # the misread "131A)" above must not take 131
    assert keys[9] == {11: "C", 12: "C", 13: "B", 14: "A", 15: "B", 22: "C", 23: "D"}


def test_key_grid_a_dropped_digit_does_not_shift_the_rest():
    keys = parse_key_grid("TEST 10\n11(A) 12(B)\n109(A) 110(D)\n11(C) 112(C) 113(B) 114(C)")
    assert keys[10] == {11: "A", 12: "B", 109: "A", 110: "D", 111: "C", 112: "C", 113: "B", 114: "C"}
