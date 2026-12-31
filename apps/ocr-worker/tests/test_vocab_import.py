"""Reading a vocabulary file into words. The AI model is always a fake here."""

import base64
import io
import threading
import time
import zipfile
from datetime import datetime, timezone

import cv2
import httpx
import numpy as np
import pymupdf
import pytest

from worker import llm, vocab_import
from worker.vocab_import import BadFile, chunks, clean, docx_lines, read

NS = (
    'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" '
    'xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" '
    'xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"'
)


def p(text):
    return f"<w:p><w:r><w:t>{text}</w:t></w:r></w:p>"


def table(*rows):
    cells = lambda row: "".join(f"<w:tc>{p(c) if c else '<w:p/>'}</w:tc>" for c in row)
    return "<w:tbl>" + "".join(f"<w:tr>{cells(r)}</w:tr>" for r in rows) + "</w:tbl>"


def docx(body, name="word/document.xml"):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr(name, f"<?xml version='1.0' encoding='UTF-8'?><w:document {NS}><w:body>{body}</w:body></w:document>")
    return buf.getvalue()


def pdf(*sizes, **save):
    """A PDF with one page per (width, height)."""
    with pymupdf.open() as doc:
        for w, h in sizes:
            doc.new_page(width=w, height=h).insert_text((20, 40), "go")
        return doc.tobytes(**save)


A4 = (595, 842)


def word(w, ai=(), **more):
    return {"word": w, "meaning": f"nghĩa {w}", "family": "", "part_of_speech": "", "ipa": "", "example": "", **more, "ai": list(ai)}


def rows(*words):
    return {"rows": [word(w) for w in words]}


BROKEN = {"rows": "nope"}


class Fake:
    """Answers in the order of the calls; an exception is raised instead of returned. The last answer repeats."""

    def __init__(self, *replies):
        self.replies, self.seen, self.lock = list(replies), [], threading.Lock()

    def call(self, kind, parts, schema, version=1, check=None):
        with self.lock:
            reply = self.replies[min(len(self.seen), len(self.replies) - 1)]
            self.seen.append((kind, parts))
        if isinstance(reply, Exception):
            raise reply
        assert check is not None  # a reply must be validated before it may be cached
        check(reply)
        return reply


@pytest.fixture(autouse=True)
def one_at_a_time(monkeypatch):
    monkeypatch.setenv("OPENAI_CONCURRENCY", "1")


def quiet(done, total):
    pass


def size(part):
    """(width, height) of the picture in a call."""
    data = base64.b64decode(part["image_url"].split(",", 1)[1])
    h, w = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR).shape[:2]
    return w, h


# ---- Word ----


def test_docx_lines_keep_order_and_cells():
    body = p("Unit 1") + table(("go", "đi", ""), ("come", "đến", "v.")) + p("") + p("End")
    assert docx_lines(docx(body)) == ["Unit 1", "go\tđi\t", "come\tđến\tv.", "End"]


def test_docx_tabs_line_breaks_and_wrapped_cells():
    tabbed = "<w:p><w:r><w:t>go</w:t><w:tab/><w:t>đi</w:t><w:br/><w:t>come</w:t></w:r></w:p>"
    cell = f"<w:tbl><w:tr><w:tc>{p('xã hội')}{p('(n)')}</w:tc><w:tc>{p('x')}</w:tc></w:tr></w:tbl>"
    assert docx_lines(docx(tabbed + cell)) == ["go\tđi", "come", "xã hội (n)\tx"]


def test_docx_keeps_the_hyphen_that_does_not_break():
    assert docx_lines(docx("<w:p><w:r><w:t>well</w:t><w:noBreakHyphen/><w:t>known</w:t></w:r></w:p>")) == ["well-known"]


def test_docx_layout_table_keeps_its_lines():
    """One big cell around a whole list is page layout, not a row of the list."""
    body = f"<w:tbl><w:tr><w:tc>{p('go: đi')}{p('come: đến')}</w:tc></w:tr></w:tbl>"
    assert docx_lines(docx(body)) == ["go: đi", "come: đến"]


def test_docx_text_box_is_read_once():
    box = f"<wps:txbx><w:txbxContent>{p('in the box')}</w:txbxContent></wps:txbx>"
    body = (
        "<w:p><w:r><w:t>before</w:t></w:r><w:r><mc:AlternateContent>"
        f"<mc:Choice Requires='wps'>{box}</mc:Choice><mc:Fallback>{box}</mc:Fallback>"
        "</mc:AlternateContent></w:r></w:p>"
    )
    assert docx_lines(docx(body)) == ["before", "in the box"]


def test_docx_skips_deleted_text():
    body = "<w:p><w:r><w:t>go</w:t></w:r><w:del><w:r><w:delText>gone</w:delText></w:r></w:del><w:ins><w:r><w:t>ing</w:t></w:r></w:ins></w:p>"
    moved = "<w:p><w:moveFrom><w:r><w:t>twice</w:t></w:r></w:moveFrom><w:moveTo><w:r><w:t>once</w:t></w:r></w:moveTo></w:p>"
    assert docx_lines(docx(body + moved)) == ["going", "once"]


def test_chunks():
    assert [len(c.split("\n")) for c in chunks([f"word{i}" for i in range(170)])] == [80, 80, 10]
    long = "nghĩa của từ " * 1000
    parts = chunks([long])
    assert all(len(c) <= 6000 for c in parts) and "".join(parts) == long
    assert "".join(chunks(["x" * 13000])) == "x" * 13000
    assert all(len(c) <= 6000 for c in chunks(["y" * 200] * 80))


def test_word_parts_are_sent_as_text():
    fake = Fake(rows("go"), BROKEN, BROKEN)
    words, notes = read(fake, docx("".join(p(f"w{i}") for i in range(81))), "Unit.DOCX", quiet)
    assert [w["word"] for w in words] == ["go"]
    assert notes == ["Phần bắt đầu từ “w80”: AI không đọc được, cô nhập tay phần này."]
    kind, parts = fake.seen[0]
    assert kind == "vocab_import" and parts[1]["text"].startswith("w0\nw1\n")


def test_dense_text_is_read_in_halves():
    """Too many entries for one reply: the same request again would only be cut off again."""

    class Short:
        def __init__(self, bad=""):
            self.bad, self.seen = bad, []

        def call(self, kind, parts, schema, version=1, check=None):
            text = parts[1]["text"]
            self.seen.append(text)
            entries = [e.split(":")[0].strip() for e in text.replace("\n", ";").split(";") if e.strip()]
            if len(entries) > 100 or (self.bad and self.bad in text):
                raise ValueError("AI reply is not JSON")
            return rows(*entries)

    names = [f"word{i}" for i in range(300)]
    data = docx(p("; ".join(f"{n}: nghĩa" for n in names)))
    fake = Short()
    words, notes = read(fake, data, "a.docx", quiet)
    assert [w["word"] for w in words] == names and notes == []
    assert len(set(fake.seen)) == len(fake.seen)  # nothing asked, and paid for, twice

    words, notes = read(Short(bad="word299"), data, "a.docx", quiet)
    assert 200 <= len(words) < 300 and len(notes) == 1
    first_lost = f"word{len(words)}: nghĩa"
    assert notes[0].startswith(f"Phần bắt đầu từ “{first_lost}") and notes[0].endswith("…”: AI không đọc được, cô nhập tay phần này.")


# ---- PDF ----


def test_pages_without_words_are_told():
    words, notes = read(Fake(rows("go"), rows(), rows("see"), rows()), pdf(A4, A4, A4, A4), "a.pdf", quiet)
    assert [w["word"] for w in words] == ["go", "see"]
    assert notes == ["Trang 2, 4: không thấy từ vựng nào, cô xem lại trong file."]


def test_cut_off_pdf_is_told():
    whole = pdf(*[A4] * 8)
    words, notes = read(Fake(rows("go")), whole[: len(whole) * 6 // 10], "a.pdf", quiet)
    assert words and notes[0] == "File PDF bị hỏng một phần nên có thể thiếu trang hoặc thiếu chữ. Cô so lại với file gốc."
    assert read(Fake(rows("go")), whole, "a.pdf", quiet)[1] == []


def test_huge_page_is_drawn_small(monkeypatch):
    from worker import pages

    sizes, fit = [], pages.fit
    monkeypatch.setattr(pages, "fit", lambda img: sizes.append(img.shape[:2]) or fit(img))
    fake = Fake(rows("go"))
    read(fake, pdf((8160, 6120), A4), "a.pdf", quiet)
    assert max(sizes[0]) <= pages.PAGE_LONGEST + 1  # shrunk while drawing: at 200 DPI this page takes gigabytes
    assert size(fake.seen[1][1][1]) == (1653, 2339) or size(fake.seen[1][1][1]) == (1654, 2339)


def test_page_that_cannot_be_drawn_becomes_a_note(monkeypatch):
    from worker import pages

    draw, seen = pages.draw, []

    def broken(page, *a, **k):
        seen.append(page.number)
        if page.number == 1:
            raise MemoryError
        return draw(page, *a, **k)

    monkeypatch.setattr(pages, "draw", broken)
    words, notes = read(Fake(rows("go"), rows("see")), pdf(A4, A4, A4), "a.pdf", quiet)
    assert [w["word"] for w in words] == ["go", "see"] and seen == [0, 1, 2]
    assert notes == ["Trang 2: AI không đọc được, cô nhập tay trang này."]


def test_repeated_and_missing_numbers():
    words, notes = read(Fake(rows("go", "come"), rows("go", "see")), pdf(A4, A4), "a.pdf", quiet)
    assert [w["word"] for w in words] == ["go", "come", "go", "see"] and notes == []


def test_pages_stay_in_order_when_answers_do_not(monkeypatch):
    monkeypatch.setenv("OPENAI_CONCURRENCY", "3")

    class Slow:
        def call(self, kind, parts, schema, version=1, check=None):
            w, _ = size(parts[1])
            time.sleep((w < 1000) * 0.3)  # the first page is the narrow one
            return rows(f"w{w}")

    words, _ = read(Slow(), pdf((300, 400), (500, 600), (600, 700)), "a.pdf", quiet)
    widths = [int(w["word"][1:]) for w in words]
    assert len(widths) == 3 and widths == sorted(widths)


def test_landscape_page_is_not_cut():
    fake = Fake(rows("go"))
    read(fake, pdf((842, 595)), "a.pdf", quiet)
    assert len(fake.seen) == 1
    w, h = size(fake.seen[0][1][1])
    assert w > h


def test_bad_page_becomes_a_note():
    words, notes = read(Fake(rows("go"), BROKEN, BROKEN, rows("see")), pdf(A4, A4, A4), "a.pdf", quiet)
    assert [w["word"] for w in words] == ["go", "see"]
    assert notes == ["Trang 2: AI không đọc được, cô nhập tay trang này."]


@pytest.mark.parametrize("first", [BROKEN, httpx.ReadTimeout("slow")])
def test_page_read_again_once(first):
    fake = Fake(first, rows("go"))
    words, notes = read(fake, pdf(A4), "a.pdf", quiet)
    assert [w["word"] for w in words] == ["go"] and notes == [] and len(fake.seen) == 2


def test_quota_goes_through():
    with pytest.raises(llm.QuotaExhausted):
        read(Fake(llm.QuotaExhausted(datetime.now(timezone.utc), "billing")), pdf(A4), "a.pdf", quiet)


def test_tick():
    ticks = []
    read(Fake(rows("go")), pdf(A4, A4, A4), "a.pdf", lambda done, total: ticks.append((done, total)))
    assert ticks[0] == (0, 3) and ticks[-1] == (3, 3)

    class Gone(Exception):
        pass

    def cancelled(done, total):
        if done:
            raise Gone

    fake = Fake(rows("go"))
    with pytest.raises(Gone):
        read(fake, pdf(A4, A4, A4), "a.pdf", cancelled)
    assert len(fake.seen) == 1  # pages 2 and 3 were never asked for


# ---- both ----


def test_clean():
    got = clean([
        word(" go ", ai=["ipa", "family", "example", "ipa"], ipa="/ɡəʊ/ ", family="goer"),
        {**word(""), "meaning": " "},
        {**word(""), "meaning": "chỉ có\nnghĩa"},
    ])
    assert got[0]["word"] == "go" and got[0]["ipa"] == "/ɡəʊ/" and got[0]["ai"] == ["ipa"]
    assert len(got) == 2 and got[1]["meaning"] == "chỉ có nghĩa"


CANNOT_OPEN = "Không mở được file. Cô kiểm tra lại file rồi tải lại."


def damaged_docx():
    data = bytearray(docx(p("go đi " * 500)))
    at = data.index(b"document.xml") + len(b"document.xml")
    data[at : at + 12] = b"\xff" * 12
    return bytes(data)
NO_WORDS = "Không tìm thấy từ vựng nào trong file."


@pytest.mark.parametrize("name, data, message", [
    ("a.pdf", pdf(A4, encryption=pymupdf.PDF_ENCRYPT_AES_256, user_pw="x", owner_pw="y"), "File PDF có mật khẩu. Cô bỏ mật khẩu rồi tải lại."),
    ("a.pdf", b"", CANNOT_OPEN),
    ("a.pdf", b"not a pdf at all", CANNOT_OPEN),
    ("a.docx", b"", CANNOT_OPEN),
    ("a.docx", b"PK\x03\x04 broken", CANNOT_OPEN),
    ("a.docx", docx("", name="other.xml"), CANNOT_OPEN),
    ("a.docx", damaged_docx(), CANNOT_OPEN),
    ("a.docx", docx("<w:p>"), CANNOT_OPEN),
    ("a.pdf", pdf(*[(72, 72)] * 101), "File có 101 trang, tối đa 100 trang mỗi lần. Cô tách file rồi tải từng phần."),
    ("a.docx", docx(p("x") * 8001), "File Word quá dài. Cô tách file rồi tải từng phần."),
    ("a.docx", docx("<w:p/>" + " " * (20 << 20)), "File Word quá dài. Cô tách file rồi tải từng phần."),
    ("a.docx", docx("<w:p/>"), "File Word không có chữ. Nếu từ vựng nằm trong ảnh, cô lưu file thành PDF rồi tải lại."),
])
def test_bad_files(name, data, message):
    fake = Fake(rows("go"))
    with pytest.raises(BadFile) as e:
        read(fake, data, name, quiet)
    assert str(e.value) == message and fake.seen == []


def test_nothing_read():
    with pytest.raises(BadFile, match=NO_WORDS):
        read(Fake(rows()), pdf(A4), "a.pdf", quiet)
    with pytest.raises(BadFile, match="AI không đọc được trang nào trong file."):
        read(Fake(BROKEN), pdf(A4, A4), "a.pdf", quiet)
    with pytest.raises(BadFile) as e:  # says which page to look at
        read(Fake(rows(), BROKEN), pdf(A4, A4), "a.pdf", quiet)
    assert str(e.value) == NO_WORDS + " Trang 2: AI không đọc được, cô nhập tay trang này."


def test_schema_and_prompt_agree():
    item = vocab_import.SCHEMA["properties"]["rows"]["items"]
    assert set(item["required"]) == {"word", "meaning", "family", "part_of_speech", "ipa", "example", "ai"}
    assert item["properties"]["ai"]["items"]["enum"] == list(vocab_import.FILLABLE)
    assert "family" not in vocab_import.FILLABLE
