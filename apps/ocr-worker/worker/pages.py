"""PDF/image pages as RGB arrays (PyMuPDF + OpenCV). Docker-only (heavy imports).

Page index = position in the file after a landscape scan (two book pages side by side) is cut into its
left and right halves; the page map and the readers use the same index."""

import cv2
import numpy as np
import pymupdf

DPI = 200
THUMB_DPI = 72
THUMB_LONGEST = 640  # px, what the page map shows the model
PAGE_LONGEST = 4000  # px, a page sent to be read: the API refuses images over 30,000 patches of 32 px
ROTATE = {90: cv2.ROTATE_90_CLOCKWISE, 180: cv2.ROTATE_180, 270: cv2.ROTATE_90_COUNTERCLOCKWISE}


def _split(width, height):
    return 2 if width > height * 1.2 else 1


def _halves(img):
    h, w = img.shape[:2]
    if _split(w, h) == 2:
        return [np.ascontiguousarray(img[:, : w // 2]), np.ascontiguousarray(img[:, w // 2 :])]
    return [img]


def draw(page, dpi=DPI, parts=1):
    """A PDF page as an RGB array, its longer side (of each part it will be cut into) at most PAGE_LONGEST px: some
    photo PDFs have pages of several metres, which take gigabytes at a fixed DPI."""
    longest = max(page.rect.width / parts, page.rect.height)
    pix = page.get_pixmap(dpi=max(1, min(dpi, int(PAGE_LONGEST * 72 / longest))))
    return np.frombuffer(pix.samples, np.uint8).reshape(pix.h, pix.w, pix.n)[:, :, :3].copy()


def render_pages(data, name, dpi=DPI, only=None):
    """Yields (index, RGB array) of a PDF (its /Rotate applied) or of one image file. only: the indexes
    wanted (None = all); other PDF pages are not rasterized."""
    if name.lower().endswith(".pdf"):
        with pymupdf.open(stream=data, filetype="pdf") as doc:
            index = 0
            for page in doc:
                n = _split(page.rect.width, page.rect.height)
                if only is None or any(i in only for i in range(index, index + n)):
                    img = draw(page, dpi, n)
                    parts = _halves(img) if n == 2 else [img]
                    for k, part in enumerate(parts):
                        if only is None or index + k in only:
                            yield index + k, part
                index += n
    else:
        img = cv2.cvtColor(cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR), cv2.COLOR_BGR2RGB)
        for k, part in enumerate(_halves(img)):
            if only is None or k in only:
                yield k, part


def rotate(img, degrees):
    """Turns a page clockwise by 90, 180 or 270 degrees (the page map says how far)."""
    return cv2.rotate(img, ROTATE[degrees]) if degrees in ROTATE else img


def fit(img, longest=PAGE_LONGEST):
    """The page scaled down to at most longest px on its longer side."""
    h, w = img.shape[:2]
    scale = min(1.0, longest / max(h, w))
    return cv2.resize(img, (max(1, round(w * scale)), max(1, round(h * scale))), interpolation=cv2.INTER_AREA) if scale < 1 else img


def thumbnail(img, longest=THUMB_LONGEST):
    return jpeg(fit(img, longest), quality=80)


def jpeg(img, quality=85):
    ok, buf = cv2.imencode(".jpg", cv2.cvtColor(img, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, quality])
    assert ok
    return buf.tobytes()
