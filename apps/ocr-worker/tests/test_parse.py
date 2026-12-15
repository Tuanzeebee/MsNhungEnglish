from worker.parse import Line, order_lines, parse_questions, part1_pages, split_transcript

W = 1496  # page width at 200 dpi


def L(text, x, y, w=500, page=1, conf=95.0):
    return Line(text=text, conf=conf, x=x, y=y, w=w, h=30, page=page)


def options(x, y, texts):
    return [L(f"({c}) {t}", x, y + 35 * i) for i, (c, t) in enumerate(zip("ABCD", texts))]


def test_parse_two_columns():
    lines = [
        L("Questions 155-157 refer to the following notice.", 100, 100, w=900),
        L("Attention passengers: Flight 207 to Lisbon will depart from Gate 12.", 100, 160, w=1200),
        L("155. What is the purpose of the notice?", 100, 1000),
        *options(150, 1040, ["To announce a gate change", "To advertise a lounge", "To describe a menu", "To thank staff"]),
        L("156. In what situation will passengers be", 100, 1250),
        L("provided free refreshments?", 150, 1285),
        L("(A) If the flight is delayed more than one", 150, 1325),
        L("hour", 190, 1360),
        L("(B) If they ask an agent", 150, 1395),
        L("(C) If they fly first class", 150, 1430),
        L("(D) If they arrive early", 150, 1465),
        L("157. What are passengers asked to do?", 800, 1000),
        *options(850, 1040, ["Show a ticket", "Wait at the gate", "Check their bags", "Call the airline"]),
        L("GO ON TO THE NEXT PAGE", 1000, 2050, w=300),
    ]
    groups = parse_questions(lines, W)
    assert len(groups) == 1
    g = groups[0]
    assert (g.part, g.first, g.last) == (7, 155, 157)
    assert [q.number for q in g.questions] == [155, 156, 157]
    assert all(len(q.options) == 4 for q in g.questions)
    assert g.questions[1].prompt == "In what situation will passengers be provided free refreshments?"
    assert [x.text for x in g.passage_lines] == ["Attention passengers: Flight 207 to Lisbon will depart from Gate 12."]


def test_parse_option_continuation():
    lines = [
        L("101. The flight was ------- by an hour.", 100, 100),
        L("(A) If the flight is delayed more than one", 150, 140),
        L("hour", 190, 175),
        L("(B) delays", 150, 210),
        L("(C) delaying", 150, 245),
        L("(D) delay", 150, 280),
    ]
    q = parse_questions(lines, W)[0].questions[0]
    assert q.options[0] == "If the flight is delayed more than one hour"
    assert q.prompt == "The flight was ------- by an hour."


def test_parse_part2_three_options():
    lines = [L("PART 2", 100, 50), L("7. Mark your answer on your answer sheet.", 100, 100), *options(150, 140, ["No", "Yes", "At six"])[:3]]
    g = parse_questions(lines, W)
    assert len(g) == 1 and g[0].part == 2 and len(g[0].questions[0].options) == 3


def test_parse_part6_blank_markers_are_not_questions():
    lines = [
        L("Questions 131-134 refer to the following e-mail.", 100, 100, w=900),
        L("Dear customers, we are ------- our hours.", 100, 160, w=1200),
        L("131. starting next week, the store opens at 9.", 100, 200, w=1200),
        L("We look forward to ------- you.", 100, 240, w=1200),
        L("131. (A) changing", 100, 600),
        L("(B) changed", 150, 635),
        L("(C) change", 150, 670),
        L("(D) changes", 150, 705),
        L("132. (A) see", 800, 600),
        *options(850, 635, ["", "seeing", "seen", "sees"])[1:],
    ]
    g = parse_questions(lines, W)
    assert len(g) == 1 and g[0].part == 6
    assert [q.number for q in g[0].questions] == [131, 132]
    assert g[0].questions[0].options == ["changing", "changed", "change", "changes"]
    assert len(g[0].passage_lines) == 3


def test_parse_groups_listening_by_number():
    lines = [L(f"{n}. Question {n}?", 100, 100 + 200 * i) for i, n in enumerate(range(32, 38))]
    for i, line in enumerate(list(lines)):
        lines += options(150, line.y + 40, ["a", "b", "c", "d"])
    groups = parse_questions(sorted(lines, key=lambda x: x.y), W)
    assert [(g.part, g.first, g.last) for g in groups] == [(3, 32, 34), (3, 35, 37)]


def test_split_transcript():
    texts = ["4", "W-Am", "(A) A fence is being painted in a park.", "5", "M-Au", "(A) A carpet is being rolled up."]
    lines = [L(t, 100, 100 + 40 * i) for i, t in enumerate(texts)]
    assert split_transcript(lines, [4, 5]) == {
        4: "W-Am\n(A) A fence is being painted in a park.",
        5: "M-Au\n(A) A carpet is being rolled up.",
    }


def question(n, x, y, texts=("a", "b", "c", "d")):
    return [L(f"{n}. Question {n}?", x, y), *options(x + 50, y + 40, texts)]


def test_parse_resyncs_after_missed_questions():
    lines = question(32, 100, 100)
    # 33-37 lost their number lines: only their options were read
    for i in range(5):
        lines += options(150, 300 + 200 * i, ["w", "x", "y", "z"])
    lines += question(38, 100, 1400) + question(39, 100, 1600)
    got = {q.number: q for g in parse_questions(lines, W) for q in g.questions}
    assert sorted(got) == [32, 38, 39]
    assert got[32].options == ["a", "b", "c", "d"]  # does not swallow the orphan options


def test_parse_part_header_resyncs_numbering():
    lines = question(32, 100, 100)
    lines += [L("PART 5", 100, 100, page=2), *[x for x in question(101, 100, 200) if setattr(x, "page", 2) is None]]
    got = [q.number for g in parse_questions(lines, W) for q in g.questions]
    assert got == [32, 101]


def test_order_lines_finds_a_gutter_left_of_the_page_middle():
    # a skewed scan: the right column starts at x=708, left of the middle (748)
    left = [L("32. Why is the woman talking to the man?", 80, 590), L("(A) She wants to rent a tent.", 137, 636)]
    right = [
        L("38. Who is the man?", 708, 588, w=250),
        L("(A) A marketing agent", 765, 629, w=255),
        L("40. What does the woman suggest the man do?", 713, 984, w=567),
        L("(A) View a map", 770, 1031, w=180),
    ]
    got = [x.text for x in order_lines(left + right, W)]
    assert got == [x.text for x in left + right]


def test_parse_recovers_misread_numbers():
    lines = question(70, 100, 100)
    lines += [L("TA. What is being advertised?", 100, 300), *options(150, 340, ["a", "b", "c", "d"])]
    lines += [L("72: What does the speaker emphasize?", 100, 500), *options(150, 540, ["a", "b", "c", "d"])]
    lines += [L("73. (a) taken", 800, 100), *[L(f"({c}) word", 850, 135 + 35 * i) for i, c in enumerate("bcd")]]
    got = {q.number: q for g in parse_questions(lines, W) for q in g.questions}
    assert sorted(got) == [70, 71, 72, 73]
    assert got[71].prompt == "What is being advertised?"
    assert got[73].options == ["taken", "word", "word", "word"]


def test_parse_insert_sentence_question_has_options_far_below():
    lines = [
        L("175. In which of the positions marked [1], [2], [3],", 100, 100),
        L("and [4] does the following sentence best", 150, 135),
        L("belong?", 150, 170),
        L("“The savings to host the conference in one", 150, 230),
        L("of those cities would be at most 500.”", 150, 265),
        *[L(f"({c}) [{i + 1}]", 150, 310 + 35 * i) for i, c in enumerate("ABCD")],
    ]
    got = [q for g in parse_questions(lines, W) for q in g.questions]
    assert [q.number for q in got] == [175] and got[0].options == ["[1]", "[2]", "[3]", "[4]"]


def test_parse_misread_digit_is_fixed_by_the_next_number():
    lines = question(90, 100, 100)
    lines += [L("94. What does the speaker recommend?", 100, 300), *options(150, 340, ["a", "b", "c", "d"])]
    lines += question(92, 100, 500)
    assert [q.number for g in parse_questions(lines, W) for q in g.questions] == [90, 91, 92]

    lines = question(165, 100, 100)
    lines += [L("4166. What is suggested about the firm?", 100, 300), *options(150, 340, ["a", "b", "c", "d"])]
    lines += question(167, 100, 500)
    lines += [L("(45 Where does the tour take place?", 100, 700), *options(150, 740, ["a", "b", "c", "d"])]
    assert [q.number for g in parse_questions(lines, W) for q in g.questions] == [165, 166, 167, 168]


def test_part1_questions_come_from_the_photo_pages():
    lines = [
        L("PART 1", 100, 500, page=1),
        L("Directions: For each question you will hear four statements.", 100, 600, w=1200, page=1),
        L("PART 2", 100, 300, page=4),
        L("7. Mark your answer on your answer sheet.", 100, 600, page=4),
    ]
    groups = parse_questions(lines, W)
    assert part1_pages(lines) == [2, 3]
    assert [(g.part, g.first) for g in groups] == [(1, n) for n in range(1, 7)] + [(2, 7)]
    assert groups[0].questions[0].lines == [] and groups[0].questions[0].min_conf == 100


def test_parse_option_line_is_never_a_question():
    lines = question(34, 100, 100) + [L("35. What does the woman need advice about?", 100, 300)]
    lines += options(150, 340, ["Which company to hire", "Which materials to use", "When to begin", "Where to go"])
    got = [(q.number, len(q.options)) for g in parse_questions(lines, W) for q in g.questions]
    assert got == [(34, 4), (35, 4)]


def test_parse_marks_guessed_numbers():
    lines = question(70, 100, 100)
    lines += [L("TA. What is being advertised?", 100, 300), *options(150, 340, ["a", "b", "c", "d"])]
    lines += [L("472. What does the speaker emphasize?", 100, 500), *options(150, 540, ["a", "b", "c", "d"])]
    lines += question(73, 100, 700)
    got = {q.number: q.guessed for g in parse_questions(lines, W) for q in g.questions}
    assert got == {70: False, 71: True, 72: False, 73: False}  # "472." then 73: its digits and the next number agree


def test_parse_passage_word_before_the_real_number_is_not_a_question():
    # a letter's "PS." looks like a misread number, but the real "158." follows: no shift
    lines = question(157, 100, 100)
    lines += [L("Questions 158-159 refer to the following letter.", 100, 300, w=900)]
    lines += [L("PS. We publish magazines for a variety of readers worldwide.", 100, 350, w=900)]
    lines += [L("Just visit our Web site today!", 100, 385, w=900)]
    lines += question(158, 100, 500) + question(159, 100, 700)
    got = {q.number: (q.guessed, q.prompt) for g in parse_questions(lines, W) for q in g.questions}
    assert sorted(got) == [157, 158, 159]
    assert got[158] == (False, "Question 158?")


def test_parse_two_misread_hundreds_in_a_row_confirm_each_other():
    lines = question(150, 100, 100)
    lines += [L("451. Why did Mr. Hale write?", 100, 300), *options(150, 340, ["a", "b", "c", "d"])]
    lines += [L("452. What is indicated?", 100, 500), *options(150, 540, ["a", "b", "c", "d"])]
    lines += question(153, 100, 700)
    lines += [L("M54. Where does she work?", 100, 900), *options(150, 940, ["a", "b", "c", "d"])]
    lines += question(155, 100, 1100)
    got = {q.number: q.guessed for g in parse_questions(lines, W) for q in g.questions}
    assert got == {150: False, 151: False, 152: False, 153: False, 154: False, 155: False}


def test_parse_keeps_each_option_in_its_letter_slot():
    """OCR missed the "(A)" line: the key letter must still point at the right text."""
    lines = [
        L("101. She ------- to work by train.", 100, 300),
        L("(B) goes", 150, 340),
        L("(C) going", 150, 375),
        L("(D) gone", 150, 410),
        L("102. The report ------- on Friday.", 100, 500),
        *options(150, 540, ["was sent", "sending", "sends", "to send"]),
    ]
    q = parse_questions(lines, W)[0].questions[0]
    assert q.options == ["", "goes", "going", "gone"]
