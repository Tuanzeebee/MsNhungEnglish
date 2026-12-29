from worker import assemble
from worker.assemble import PageRead
from worker.reader import Block, Box, PageQuestion


def pq(n, prompt="Question?", options=("a", "b", "c", "d"), unclear=False):
    return PageQuestion(n, prompt, list(options), unclear, Box(0, 1, 2, 3, 4))


def page(key, questions=(), blocks=(), priority=0):
    return PageRead(key, priority, list(questions), list(blocks))


def spans(groups):
    return [(g.part, g.first, g.last, [q.number for q in g.questions]) for g in groups]


def test_part_of():
    assert [assemble.part_of(n) for n in (1, 6, 7, 31, 32, 70, 71, 100, 101, 130, 131, 146, 147, 200)] == [
        1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7]


def test_groups_listening_triples_and_part2_placeholders():
    groups = assemble.groups([page("p1", [pq(32), pq(33), pq(34), pq(36)])])
    got = spans(groups)
    assert got[:6] == [(1, n, n, [n]) for n in range(1, 7)]  # photos only in the book: placeholders
    assert got[6:31] == [(2, n, n, [n]) for n in range(7, 32)]
    assert got[31:] == [(3, 32, 34, [32, 33, 34]), (3, 35, 37, [36])]
    assert groups[0].questions[0].prompt == "" and groups[0].questions[0].page_key is None


def test_groups_without_listening_pages_have_no_placeholders():
    assert spans(assemble.groups([page("p1", [pq(101), pq(131), pq(132)])])) == [
        (5, 101, 101, [101]), (6, 131, 134, [131, 132])]


def test_groups_prefers_test_folder_pages():
    book = page("book", [pq(101, "from the book")], priority=1)
    folder = page("folder", [pq(101, "from the test folder")], priority=0)
    first = page("again", [pq(101, "read twice in the folder")], priority=0)
    (g,) = assemble.groups([book, folder, first])
    assert g.questions[0].prompt == "from the test folder" and g.questions[0].page_key == "folder"


def test_groups_part7_follows_passages():
    blocks = [Block(147, 148, "passage", Box(0, 0, 0, 10, 10), "Notice"), Block(149, 151, "passage", Box(0, 0, 20, 10, 10), "Email"),
              Block(149, 151, "passage", Box(0, 0, 40, 10, 10), "Form"), Block(150, 152, "passage", Box(0, 0, 60, 10, 10), "overlaps")]
    groups = assemble.groups([page("p", [pq(n) for n in range(147, 154)], blocks)])
    assert spans(groups) == [(7, 147, 148, [147, 148]), (7, 149, 151, [149, 150, 151]), (7, 152, 152, [152]), (7, 153, 153, [153])]
    assert groups[1].passage == "Email\n\nForm" and len(groups[1].images) == 2
    assert [i.kind for i in groups[1].images] == ["passage", "passage"]


def test_groups_attach_images():
    blocks = [Block(1, 1, "picture", Box(0, 5, 5, 50, 50), ""), Block(62, 64, "picture", Box(0, 9, 9, 90, 90), ""),
              Block(131, 134, "passage", Box(0, 1, 1, 10, 10), "Memo text")]
    groups = assemble.groups([page("p", [pq(62), pq(63), pq(64), pq(131)], blocks)])
    by_first = {g.first: g for g in groups}
    assert [(i.page_key, i.box, i.kind) for i in by_first[1].images] == [("p", Box(0, 5, 5, 50, 50), "photo")]
    assert by_first[2].images == []
    assert [i.kind for i in by_first[62].images] == ["photo"]
    assert by_first[131].passage == "Memo text" and by_first[131].images[0].kind == "passage"
    assert by_first[62].passage is None


def test_transcripts_by_segment():
    groups = assemble.groups([page("p", [pq(32), pq(33), pq(34)])])
    out = assemble.transcripts([(32, 34, "M: Hi."), (7, 7, "Where is it?"), (33, 33, "W: More."), (150, 150, "no")], groups)
    assert out == {32: "M: Hi.\nW: More.", 7: "Where is it?"}


def test_groups_keep_one_copy_of_a_picture_or_passage_read_twice():
    folder = page("folder", [pq(62), pq(147)], [Block(62, 64, "picture", Box(0, 1, 1, 5, 5), ""),
                                                 Block(147, 148, "passage", Box(0, 1, 1, 5, 5), "Memo")], priority=0)
    book = page("book", [pq(62), pq(63), pq(147)], [Block(62, 64, "picture", Box(1, 2, 2, 6, 6), ""),
                                                     Block(147, 148, "passage", Box(1, 2, 2, 6, 6), "Memo")], priority=1)
    by_first = {g.first: g for g in assemble.groups([book, folder])}
    assert [(i.page_key, i.kind) for i in by_first[62].images] == [("folder", "photo")]
    assert [(i.page_key, i.kind) for i in by_first[147].images] == [("folder", "passage")]
    assert by_first[147].passage == "Memo"


def test_groups_a_number_named_in_a_heading_does_not_hide_its_question():
    """"Questions 181-185 refer to…" is read as five empty questions; the real ones are on the next page."""
    heading = page("p1", [pq(n, "", ()) for n in range(181, 186)], [Block(181, 185, "passage", Box(0, 0, 0, 9, 9), "Memo")])
    (g,) = assemble.groups([heading, page("p2", [pq(n) for n in range(181, 186)])])
    assert [(q.prompt, q.page_key) for q in g.questions] == [("Question?", "p2")] * 5


def test_groups_a_printed_table_is_the_graphic_of_its_listening_group():
    table = Block(68, 70, "passage", Box(0, 0, 0, 9, 9), "Stage 1 Framing")
    ask = pq(69, "Look at the graphic. What stage is next?")
    g = assemble.groups([page("p1", [pq(68), ask, pq(70)], [table])])[-1]
    assert [(i.kind, i.box) for i in g.images] == [("photo", table.box)] and g.passage is None
    g = assemble.groups([page("p1", [pq(68), pq(69), pq(70)], [table])])[-1]  # nobody asks about a graphic: a script?
    assert g.images == []


def test_groups_never_show_a_script_as_the_graphic():
    """A transcript page taken for a question page: its script, answers in colour, must not reach students."""
    ask = pq(69, "Look at the graphic. What stage is next?")
    for text in ("M-Cn Hello.\nW-Br Hi.", "W: Hello.\nM: Hi."):
        script = Block(68, 70, "passage", Box(0, 0, 0, 9, 9), text)
        assert assemble.groups([page("p1", [pq(68), ask, pq(70)], [script])])[-1].images == []


def test_groups_a_picture_is_enough_for_a_listening_group():
    picture = Block(69, 69, "picture", Box(0, 0, 0, 9, 9), "")
    table = Block(68, 70, "passage", Box(1, 0, 0, 9, 9), "Stage 1 Framing")
    pages = [page("p1", [pq(68), pq(69, "Look at the graphic. Which?"), pq(70)], [picture]), page("p2", [], [table], priority=1)]
    assert [i.page_key for i in assemble.groups(pages)[-1].images] == ["p1"]


# --- a teacher's own exam: no TOEIC numbering ---

def test_custom_groups_one_question_each():
    groups = assemble.custom_groups([page("p", [pq(1), pq(2), pq(3)])])
    assert spans(groups) == [(None, 1, 1, [1]), (None, 2, 2, [2]), (None, 3, 3, [3])]
    assert all(g.passage is None and g.images == [] for g in groups)


def test_custom_groups_passage_joins_its_questions():
    blocks = [Block(4, 6, "passage", Box(0, 1, 1, 10, 10), "Read the text.")]
    groups = assemble.custom_groups([page("p", [pq(n) for n in range(3, 8)], blocks)])
    assert spans(groups) == [(None, 3, 3, [3]), (None, 4, 6, [4, 5, 6]), (None, 7, 7, [7])]
    assert groups[1].passage == "Read the text."
    assert [(i.page_key, i.kind) for i in groups[1].images] == [("p", "passage")]


def test_custom_groups_picture_goes_to_its_first_question():
    blocks = [Block(2, 2, "picture", Box(0, 5, 5, 50, 50), "")]
    groups = assemble.custom_groups([page("p", [pq(1), pq(2)], blocks)])
    assert groups[0].images == [] and [i.kind for i in groups[1].images] == ["photo"]


def test_custom_groups_single_question_passage_stays_alone():
    blocks = [Block(2, 2, "passage", Box(0, 1, 1, 10, 10), "Short text")]
    groups = assemble.custom_groups([page("p", [pq(1), pq(2), pq(3)], blocks)])
    assert spans(groups) == [(None, 1, 1, [1]), (None, 2, 2, [2]), (None, 3, 3, [3])]


def test_custom_groups_keeps_the_read_with_options():
    groups = assemble.custom_groups([page("a", [pq(1, "heading", options=())]), page("b", [pq(1, "real")])])
    assert [q.prompt for g in groups for q in g.questions] == ["real"]


def test_transcripts_skip_groups_without_part():
    gs = assemble.custom_groups([PageRead("p", 0, [pq(1)], [])])
    assert assemble.transcripts([(1, 1, "A: Hi.")], gs) == {}
