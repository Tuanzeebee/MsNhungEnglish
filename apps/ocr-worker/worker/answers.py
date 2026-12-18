"""Merges the two answer sources (the answer-key grid and answers marked in transcripts/solutions). Pure."""


def merge_answers(key, red, numbers):
    """Both sources agree, or only one has it → accepted (one source is flagged, unless the key grid
    of that half, Listening 1-100 or Reading 101-200, is complete: every cell read with no conflicting re-read). On disagreement the answer-key grid
    wins and the question is flagged. Flags carry the question number."""
    answers, flags = {}, []
    complete = {half: all(n in key for n in range(half * 100 + 1, half * 100 + 101)) for half in (0, 1)}
    for n in numbers:
        k, r = key.get(n), red.get(n)
        if k and r:
            answers[n] = k
            if k != r:
                flags.append({"number": n, "kind": "answer_mismatch", "message": f"Đáp án lệch: bảng đáp án {k}, lời giải {r}. Đang dùng {k}."})
        elif k or r:
            answers[n] = k or r
            if not (k and complete[(n - 1) // 100]):
                flags.append({"number": n, "kind": "low_conf", "message": "Đáp án chỉ có 1 nguồn"})
        else:
            flags.append({"number": n, "kind": "answer_missing", "message": "Không tìm thấy đáp án"})
    return answers, flags
