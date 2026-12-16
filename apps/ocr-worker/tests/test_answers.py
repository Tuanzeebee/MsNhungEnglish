from worker.answers import merge_answers


def test_merge_answers():
    answers, flags = merge_answers({1: "A", 2: "B"}, {1: "A", 2: "C", 3: "D"}, [1, 2, 3, 4])
    assert answers == {1: "A", 2: "B", 3: "D"}
    assert sorted((f["number"], f["kind"]) for f in flags) == [(2, "answer_mismatch"), (3, "low_conf"), (4, "answer_missing")]
    assert next(f for f in flags if f["number"] == 3)["message"] == "Đáp án chỉ có 1 nguồn"


def test_complete_key_grid_needs_no_second_source():
    key = {n: "A" for n in range(1, 201)}
    answers, flags = merge_answers(key, {5: "B"}, [4, 5])
    assert answers == {4: "A", 5: "A"}
    assert [(f["number"], f["kind"]) for f in flags] == [(5, "answer_mismatch")]


def test_incomplete_key_grid_still_flags_single_source():
    key = {n: "A" for n in range(1, 200)}  # 200 is missing
    _, flags = merge_answers(key, {}, [4])
    assert [(f["number"], f["kind"]) for f in flags] == [(4, "low_conf")]


