import unicodedata

from worker.classify import classify


def f(path, sha):
    return {"path": unicodedata.normalize("NFD", path), "key": "uploads/" + sha, "size": 1, "sha256": sha}


def paths(files):
    return sorted(unicodedata.normalize("NFC", x["path"]) for x in files)


def test_classify_nfd_and_unknown():
    root = "Đề ETS 2023/"
    files = [f(root + "Test 3/ĐỀ.pdf", "de3"), f(root + "Test 3/AUDIO.mp3", "au3")]
    files += [f(root + f"Test {n}/ĐÁP ÁN ACBD LISTENING.pdf", "lc-key") for n in range(3, 11)]
    files += [
        f(root + "Test 2/Đáp án Reading.jpg", "rc2"),
        f(root + "Test 9/ĐÁP ÁN ABCD READING.pdf", "rc-key"),
        f(root + "Test 10/ĐÁP ÁN ABCD READING.pdf", "rc-key"),
        f(root + "Test 10/Lời giải RC Part 5 - 6.pdf", "rc56"),
        f(root + "Test 10/Lời giải RC Part 7.pdf", "rc7"),
        f(root + "Test 10/Lời giải LC.pdf", "lc10"),
        f(root + "Test 10/Transcript.pdf", "tr10"),
        f(root + ".DS_Store", "ds"),
        f(root + "Test 2/.DS_Store", "ds2"),
        f(root + "ETS 2023 LC.pdf", "book"),
        f(root + "Test 4/notes.docx", "notes"),
    ]
    tests, unrecognized = classify(files)

    assert set(tests) == {0, 2, *range(3, 11)}  # every Test folder seen gets a draft
    assert paths(tests[3]["exam_pdf"]) == ["Đề ETS 2023/Test 3/ĐỀ.pdf"]
    assert tests[3]["audio"][0]["kind"] == "audio" and tests[3]["audio"][0]["test_no"] == 3
    assert len(tests[0]["key_listening"]) == 1 and tests[0]["key_listening"][0]["test_no"] == 0
    assert len(tests[0]["key_reading"]) == 1
    assert paths(tests[2]["key_reading"]) == ["Đề ETS 2023/Test 2/Đáp án Reading.jpg"]
    assert len(tests[10]["solution_rc"]) == 2
    assert len(tests[10]["solution_lc"]) == 1 and len(tests[10]["transcript"]) == 1
    assert tests[9] == {} and tests[4] == {}  # only shared keys were there
    assert sorted(unicodedata.normalize("NFC", p) for p in unrecognized) == [
        "Đề ETS 2023/ETS 2023 LC.pdf",
        "Đề ETS 2023/Test 4/notes.docx",
    ]


def test_classify_skips_mac_junk_and_unuploaded():
    files = [
        f("__MACOSX/Test 1/._AUDIO.mp3", "junk"),
        {"path": "Test 1/scan.heic", "key": "", "size": 5},
        f("Test 1/audio part 1.MP3", "a1"),
        f("test1/de.pdf", "d1"),
    ]
    tests, unrecognized = classify(files)
    assert unrecognized == ["Test 1/scan.heic"]
    assert len(tests[1]["audio"]) == 1 and len(tests[1]["exam_pdf"]) == 1
