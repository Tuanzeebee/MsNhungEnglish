"""PDF/image pages as upright RGB arrays (PyMuPDF + Tesseract OSD). Docker-only (heavy imports)."""

import re

import cv2
import numpy as np
import pymupdf
import pytesseract

DPI = 200
ROTATE = {90: cv2.ROTATE_90_CLOCKWISE, 180: cv2.ROTATE_180, 270: cv2.ROTATE_90_COUNTERCLOCKWISE}


def page_count(data, name):
    if name.lower().endswith(".pdf"):
        with pymupdf.open(stream=data, filetype="pdf") as doc:
            return doc.page_count
    return 1


def upright(img):
    """Fixes pages scanned sideways or upside down; keeps the page when OSD is unsure."""
    try:
        osd = pytesseract.image_to_osd(img, config="--psm 0")
    except pytesseract.TesseractError:
        return img
    rotate = int(re.search(r"Rotate: (\d+)", osd).group(1))
    conf = float(re.search(r"Orientation confidence: ([\d.]+)", osd).group(1))
    return cv2.rotate(img, ROTATE[rotate]) if rotate in ROTATE and conf >= 5 else img


def render_pages(data, name, dpi=DPI):
    """Yields upright pages of a PDF (its /Rotate applied) or of one image file. Landscape scans
    (two book pages side by side) are cut into left and right halves."""
    if name.lower().endswith(".pdf"):
        with pymupdf.open(stream=data, filetype="pdf") as doc:
            for page in doc:
                pix = page.get_pixmap(dpi=dpi)
                img = np.frombuffer(pix.samples, np.uint8).reshape(pix.h, pix.w, pix.n)[:, :, :3].copy()
                yield from _halves(img)
    else:
        img = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
        yield from _halves(cv2.cvtColor(img, cv2.COLOR_BGR2RGB))


def _halves(img):
    h, w = img.shape[:2]
    parts = [img[:, : w // 2], img[:, w // 2 :]] if w > h * 1.2 else [img]
    for p in parts:
        yield upright(np.ascontiguousarray(p))


def jpeg(img, quality=85):
    ok, buf = cv2.imencode(".jpg", cv2.cvtColor(img, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, quality])
    assert ok
    return buf.tobytes()
