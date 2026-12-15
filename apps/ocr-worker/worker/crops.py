"""Photo and passage boxes on a page. Docker-only (heavy imports)."""

import cv2

from worker.parse import Box

PAD = 12


def photo_boxes(img, lines, page_no):
    """Large mostly-non-text regions (Part 1 photos): contours ≥ 4% of the page with few OCR lines inside."""
    H, W = img.shape[:2]
    gray = cv2.cvtColor(img, cv2.COLOR_RGB2GRAY)
    mask = cv2.morphologyEx((gray < 200).astype("uint8") * 255, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_RECT, (25, 25)))
    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    out = []
    for c in contours:
        x, y, w, h = cv2.boundingRect(c)
        if w * h < 0.04 * W * H or w > 0.95 * W:
            continue
        inside = sum(1 for ln in lines if x <= ln.x + ln.w / 2 <= x + w and y <= ln.y + ln.h / 2 <= y + h)
        if inside <= 3:
            out.append(Box(page_no, x, y, w, h))
    return sorted(out, key=lambda b: (b.y, b.x))


def lines_boxes(lines, sizes):
    """One padded box per page around the given lines. sizes: {page: (width, height)}."""
    out = []
    for page in sorted({ln.page for ln in lines}):
        on = [ln for ln in lines if ln.page == page]
        W, H = sizes[page]
        x0 = max(min(ln.x for ln in on) - PAD, 0)
        y0 = max(min(ln.y for ln in on) - PAD, 0)
        x1 = min(max(ln.x + ln.w for ln in on) + PAD, W)
        y1 = min(max(ln.y + ln.h for ln in on) + PAD, H)
        out.append(Box(page, x0, y0, x1 - x0, y1 - y0))
    return out


def crop(img, box):
    return img[box.y : box.y + box.h, box.x : box.x + box.w]
