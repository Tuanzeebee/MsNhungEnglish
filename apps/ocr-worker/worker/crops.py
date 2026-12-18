"""Cuts a box out of a page image. Docker-only (OpenCV)."""

from dataclasses import replace

import cv2
import numpy as np

GUTTER = 0.02  # a blank strip this share of the page width ends a line of text (column gutters are 3.4-4.8%)


def crop(img, box):
    return img[box.y : box.y + box.h, box.x : box.x + box.w]


def snap(img, box):
    """The box with its left and right edges moved to the ink it frames: the model gets a question's top and
    bottom right, but guesses where its longest line ends."""
    rows = cv2.medianBlur(cv2.cvtColor(img[box.y : box.y + box.h], cv2.COLOR_RGB2GRAY), 3)  # drops scan specks
    ink = np.flatnonzero((rows < 128).sum(axis=0) >= 2)
    columns = np.split(ink, np.flatnonzero(np.diff(ink) > GUTTER * img.shape[1]) + 1)
    overlap = [min(c[-1] + 1, box.x + box.w) - max(c[0], box.x) if len(c) else 0 for c in columns]
    best = int(np.argmax(overlap))
    if overlap[best] <= 0:
        return box
    return replace(box, x=int(columns[best][0]), w=int(columns[best][-1] + 1 - columns[best][0]))
