from worker.ocr import _rows


def W(t, x, y, k, w=40, h=30):
    return {"t": t, "c": 95.0, "x": x, "y": y, "w": w, "h": h, "k": k}


def test_rows_joins_number_printed_apart_from_its_text():
    # Tesseract puts "38." in its own block, one pixel lower than the question text
    words = [W("Who", 763, 590, (2, 1, 1)), W("is", 810, 590, (2, 1, 1)), W("38.", 708, 591, (3, 1, 1))]
    rows = _rows(words)
    assert [[w["t"] for w in r] for r in rows] == [["38.", "Who", "is"]]


def test_rows_splits_two_columns():
    words = [W("7.", 100, 100, (1, 1, 1)), W("Mark", 150, 100, (1, 1, 1)), W("20.", 800, 100, (1, 1, 1)), W("Mark", 850, 100, (1, 1, 1))]
    assert [[w["t"] for w in r] for r in _rows(words)] == [["7.", "Mark"], ["20.", "Mark"]]
