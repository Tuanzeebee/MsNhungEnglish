"""Tesseract OCR into parse.Line rows. Docker-only (heavy imports)."""

import re
import statistics

import cv2
import pytesseract

from worker.parse import Line

HANGUL = re.compile("[가-힣ᄀ-ᇿ㄰-㆏]")
WORD_GAP = 2.5  # a horizontal gap wider than this many line heights splits a row (two columns)


def _words(img, lang):
    d = pytesseract.image_to_data(img, lang=lang, output_type=pytesseract.Output.DICT)
    out = []
    for i, t in enumerate(d["text"]):
        t = t.strip()
        if t and float(d["conf"][i]) >= 0:
            out.append({
                "t": t, "c": float(d["conf"][i]), "x": d["left"][i], "y": d["top"][i], "w": d["width"][i], "h": d["height"][i],
                "k": (d["block_num"][i], d["par_num"][i], d["line_num"][i]),
            })
    return out


def _rows(words):
    """Tesseract lines, split at wide gaps, then fragments on the same row re-joined when close
    (a question number printed apart from its text)."""
    by_line = {}
    for w in words:
        by_line.setdefault(w["k"], []).append(w)
    frags = []
    for ws in by_line.values():
        ws.sort(key=lambda w: w["x"])
        h = statistics.median(w["h"] for w in ws)
        cur = [ws[0]]
        for w in ws[1:]:
            if w["x"] - (cur[-1]["x"] + cur[-1]["w"]) > WORD_GAP * h:
                frags.append(cur)
                cur = []
            cur.append(w)
        frags.append(cur)
    frags.sort(key=lambda f: (f[0]["y"], f[0]["x"]))
    merged = []
    for f in frags:
        for m in merged:
            mh = statistics.median(w["h"] for w in m)
            same_row = abs((f[0]["y"] + f[0]["h"] / 2) - (m[0]["y"] + m[0]["h"] / 2)) < 0.5 * mh
            # f may sit on either side of m (a number one pixel lower is sorted after its text)
            gap = max(f[0]["x"] - (m[-1]["x"] + m[-1]["w"]), m[0]["x"] - (f[-1]["x"] + f[-1]["w"]))
            if same_row and 0 <= gap <= WORD_GAP * mh:
                m.extend(f)
                m.sort(key=lambda w: w["x"])
                break
        else:
            merged.append(list(f))
    return merged


def _red_ratio(hsv, x, y, w, h):
    patch = hsv[y : y + h, x : x + w]
    if patch.size == 0:
        return 0.0
    hue, sat, val = patch[..., 0], patch[..., 1], patch[..., 2]
    ink = (val < 150) | (sat >= 80)
    red = ((hue <= 5) | (hue >= 170)) & (sat >= 80) & (val >= 80)  # OpenCV hue is 0-179
    return red.sum() / max(ink.sum(), 1)


def _ink(gray, x, y, h):
    patch = gray[y : y + h, x : x + int(1.8 * h)]
    return float((patch < 128).mean()) if patch.size else 0.0


def ocr_lines(img, page_no, lang="eng"):
    """Lines of one page in Tesseract order (parse.order_lines sorts them). Drops lines with Korean,
    page numbers/headers in the top 4% and bottom 6%, and the side tab at the right edge."""
    H, W = img.shape[:2]
    hsv = cv2.cvtColor(img, cv2.COLOR_RGB2HSV)
    gray = cv2.cvtColor(img, cv2.COLOR_RGB2GRAY)
    out = []
    for ws in _rows(_words(img, lang)):
        text = " ".join(w["t"] for w in ws)
        x = min(w["x"] for w in ws)
        y = min(w["y"] for w in ws)
        w_ = max(w["x"] + w["w"] for w in ws) - x
        h = max(w["y"] + w["h"] for w in ws) - y
        if HANGUL.search(text) or x > 0.92 * W:
            continue
        if (y < 0.04 * H or y > 0.94 * H) and len(text) < 30:
            continue
        confs = [w["c"] for w in ws if sum(ch.isalnum() for ch in w["t"]) >= 2] or [w["c"] for w in ws]
        out.append(Line(
            text=text, conf=sum(confs) / len(confs), x=x, y=y, w=w_, h=h, page=page_no,
            red=bool(_red_ratio(hsv, x, y, w_, h) > 0.4), ink=_ink(gray, x, y, h),
        ))
    return out


def ocr_text(img, psm=6):
    return pytesseract.image_to_string(img, lang="eng", config=f"--psm {psm}")
