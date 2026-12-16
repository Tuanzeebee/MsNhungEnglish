"""Cuts a box out of a page image."""


def crop(img, box):
    return img[box.y : box.y + box.h, box.x : box.x + box.w]
