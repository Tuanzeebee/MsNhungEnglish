from worker.markers import Word, apply_markers, find_markers


def words(*items):
    """items: (text, start_ms); each word lasts 300 ms."""
    return [Word(text=t, start_ms=s, end_ms=s + 300) for t, s in items]


SCRIPT = words(
    ("Number", 1000), ("7.", 1300), ("Where", 1700), ("is", 2000), ("the", 2300), ("bank?", 2600),
    ("Number", 9000), ("eight.", 9300), ("Room", 9700), ("number", 10000), ("five.", 10300),
    ("Questions", 20000), ("thirty-two", 20300), ("through", 20600), ("34", 20900),
    ("refer", 21200), ("to", 21500), ("the", 21800), ("following", 22100), ("conversation.", 22400),
)


def test_markers_numbers():
    marks, missing = find_markers(SCRIPT, [(7, 7), (8, 8), (32, 34)])
    assert marks == {7: (1000, 9000), 8: (9000, 20000), 32: (20000, 22700)}
    assert missing == []


def test_markers_missing():
    no_eight = [w for w in SCRIPT if w.start_ms not in (9000, 9300)]
    marks, missing = find_markers(no_eight, [(7, 7), (8, 8), (32, 34)])
    assert missing == [8]
    assert marks == {7: (1000, 20000), 32: (20000, 22700)}


def test_markers_hundred_and_order():
    script = words(
        ("Questions", 1000), ("98", 1300), ("through", 1600), ("one", 1900), ("hundred", 2200),
        ("Number", 3000), ("98", 3300),  # a later "number 98" must not move the group mark
    )
    marks, missing = find_markers(script, [(98, 100)])
    assert marks == {98: (1000, 3600)}
    assert missing == []


def test_apply_markers_sets_sections_and_flags():
    draft = {"exam": {"sections": [{"part": 1}, {"part": 2}, {"part": 5}]}}
    flags = []
    apply_markers(draft, flags, [7, 8, 101], {7: (1000, 9000)}, [8])
    s = draft["exam"]["sections"]
    assert (s[0]["audio_start_ms"], s[0]["audio_end_ms"]) == (1000, 9000)
    assert "audio_start_ms" not in s[1] and "audio_start_ms" not in s[2]
    assert flags == [{"path": "sections[1]", "kind": "missing_audio_mark", "message": "Câu 8: chưa tìm được mốc audio, cô nghe và điền mốc."}]


def test_no_words_means_every_group_is_missing():
    # audio that could not be decoded: every listening group gets a missing_audio_mark flag
    assert find_markers([], [(1, 1), (32, 34)]) == ({}, [1, 32])
