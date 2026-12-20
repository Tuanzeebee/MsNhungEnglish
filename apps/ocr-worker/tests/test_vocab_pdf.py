import csv

import pytest

from worker import vocab_pdf


def row(stt, word="w", meaning="m", **extra):
    return {"stt": stt, "word": word, "meaning": meaning, "family": "", "part_of_speech": "", "ipa": "", "example": "", **extra}


class Fake:
    def __init__(self, reply):
        self.reply, self.seen = reply, []

    def call(self, kind, parts, schema, version=1, check=None):
        self.seen.append((kind, parts))
        assert check is not None  # a reply must be validated before it may be cached
        check(self.reply)
        return self.reply


def test_read_page_sends_the_image_and_returns_rows():
    fake = Fake({"rows": [row(1, "government", "chính phủ")]})
    assert vocab_pdf.read_page(fake, b"jpeg-bytes") == [row(1, "government", "chính phủ")]
    kind, parts = fake.seen[0]
    assert kind == "vocab_page"
    assert parts[-1]["type"] == "input_image"


def test_read_page_rejects_a_reply_without_rows():
    with pytest.raises(ValueError):
        vocab_pdf.read_page(Fake({"rows": "nope"}), b"x")


def test_merge_sorts_and_reports_missing_numbers():
    rows, warnings = vocab_pdf.merge([[row(2), row(1)], [row(4)]])
    assert [r["stt"] for r in rows] == [1, 2, 4]
    assert warnings == ["Thiếu STT 3"]


def test_merge_keeps_the_fuller_duplicate():
    thin = row(5, "power", "quyền lực")
    full = row(5, "power", "quyền lực", ipa="/ˈpaʊə(r)/", example="He has the power.")
    rows, warnings = vocab_pdf.merge([[row(4), thin], [full, row(6)]])
    assert [r["stt"] for r in rows] == [4, 5, 6]
    assert rows[1] == full
    assert warnings == ["Trùng STT 5"]


def test_write_csv_is_utf8_with_bom(tmp_path):
    path = tmp_path / "out.csv"
    vocab_pdf.write_csv([row(1, "government", "chính phủ", part_of_speech="n.", ipa="/ˈɡʌvənmənt/", example="a, b")], path)
    raw = path.read_bytes()
    assert raw[:3] == b"\xef\xbb\xbf"
    with open(path, encoding="utf-8-sig", newline="") as fh:
        got = list(csv.reader(fh))
    assert got[0] == ["STT", "Từ", "Nghĩa", "Họ của từ", "Từ loại", "Phiên âm", "Ví dụ"]
    assert got[1] == ["1", "government", "chính phủ", "", "n.", "/ˈɡʌvənmənt/", "a, b"]


def test_cost_uses_the_luna_price():
    # 1M tokens in at 0.20 USD + 1M out at 1.20 USD
    assert vocab_pdf.cost_usd({"input": 1_000_000, "output": 1_000_000}) == pytest.approx(1.40)
