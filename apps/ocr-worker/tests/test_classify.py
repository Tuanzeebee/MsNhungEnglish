import unicodedata

from worker.classify import classify, useful


def f(path, sha):
    return {"path": unicodedata.normalize("NFD", path), "key": "uploads/" + sha, "size": 1, "sha256": sha}


def paths(files):
    return sorted(unicodedata.normalize("NFC", x["path"]) for x in files)


def test_classify_audio_and_docs():
    root = "Đề ETS 2023/"
    files = [f(root + "Test 3/ĐỀ.pdf", "de3"), f(root + "Test 3/AUDIO.mp3", "au3")]
    files += [f(root + f"Test {n}/ĐÁP ÁN ACBD LISTENING.pdf", "lc-key") for n in range(3, 11)]
    files += [
        f(root + "Test 2/Đáp án Reading.jpg", "rc2"),
        f(root + "Test 10/Lời giải LC.pdf", "lc10"),
        f(root + ".DS_Store", "ds"),
        f(root + "ETS 2023 LC.pdf", "book"),
        f(root + "intro.mp3", "loose-audio"),
        f(root + "Test 4/notes.docx", "notes"),
    ]
    tests, unrecognized = classify(files)

    assert set(tests) == {0, 2, *range(3, 11)}  # every Test folder seen gets a draft
    assert paths(tests[3]["doc"]) == ["Đề ETS 2023/Test 3/ĐỀ.pdf"]
    assert tests[3]["audio"][0]["kind"] == "audio" and tests[3]["audio"][0]["test_no"] == 3
    assert sorted(x["sha256"] for x in tests[0]["doc"]) == ["book", "lc-key"]  # shared key moved to 0, once
    assert paths(tests[2]["doc"]) == ["Đề ETS 2023/Test 2/Đáp án Reading.jpg"]
    assert paths(tests[10]["doc"]) == ["Đề ETS 2023/Test 10/Lời giải LC.pdf"]
    assert tests[9] == {} and tests[4] == {}  # only the shared key was there
    assert sorted(unicodedata.normalize("NFC", p) for p in unrecognized) == [
        "Đề ETS 2023/Test 4/notes.docx",
        "Đề ETS 2023/intro.mp3",
    ]


def test_classify_skips_mac_junk_and_unuploaded():
    files = [
        f("__MACOSX/Test 1/._AUDIO.mp3", "junk"),
        {"path": "Test 1/scan.heic", "key": "", "size": 5},
        f("Test 1/audio part 1.MP3", "a1"),
        f("test1/de.pdf", "d1"),
        f("book.PNG", "png"),
    ]
    tests, unrecognized = classify(files)
    assert unrecognized == ["Test 1/scan.heic"]
    assert len(tests[1]["audio"]) == 1 and len(tests[1]["doc"]) == 1
    assert tests[0]["doc"][0]["test_no"] == 0


def test_useful():
    assert useful("ets 2023 lc.pdf") and useful("x.jpeg") and useful("a.wav")
    assert not useful("notes.docx") and not useful("scan.heic")
