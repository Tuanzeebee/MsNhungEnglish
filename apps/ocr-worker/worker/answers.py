"""Merges the two answer sources (the answer-key grid and answers marked in transcripts/solutions). Pure."""


def merge_answers(key, red, numbers):
    """Both sources agree, or only one has it → accepted (one source is flagged, unless the key grid
    is complete: all 200 cells read with no conflicting re-read). On disagreement the answer-key grid
    wins and the question is flagged. Flags carry the question number."""
    answers, flags = {}, []
    key_complete = all(n in key for n in range(1, 201))
    for n in numbers:
        k, r = key.get(n), red.get(n)
        if k and r:
            answers[n] = k
            if k != r:
                flags.append({"number": n, "kind": "answer_mismatch", "message": f"Đáp án lệch: bảng đáp án {k}, lời giải {r}. Đang dùng {k}."})
        elif k or r:
            answers[n] = k or r
            if not (k and key_complete):
                flags.append({"number": n, "kind": "low_conf", "message": "Đáp án chỉ có 1 nguồn"})
        else:
            flags.append({"number": n, "kind": "answer_missing", "message": "Không tìm thấy đáp án"})
    return answers, flags
