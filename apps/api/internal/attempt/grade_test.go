package attempt

import (
	"testing"

	"msnhung/api/internal/exam"
)

func TestGrade(t *testing.T) {
	key := []GradeQuestion{
		{ID: 1, CorrectOptionID: 11, OptionIDs: []int64{10, 11, 12}},
		{ID: 2, CorrectOptionID: 20, OptionIDs: []int64{20, 21}},
		{ID: 3, CorrectOptionID: 31, OptionIDs: []int64{30, 31}},
	}
	tests := []struct {
		name        string
		answers     map[int64]int64
		wantCorrect int
		wantChosen  []bool // per question: was an option recorded
		wantRight   []bool
	}{
		{name: "all correct", answers: map[int64]int64{1: 11, 2: 20, 3: 31}, wantCorrect: 3, wantChosen: []bool{true, true, true}, wantRight: []bool{true, true, true}},
		{name: "blank counts as wrong", answers: map[int64]int64{1: 11}, wantCorrect: 1, wantChosen: []bool{true, false, false}, wantRight: []bool{true, false, false}},
		{name: "wrong answer", answers: map[int64]int64{1: 10, 2: 21, 3: 31}, wantCorrect: 1, wantChosen: []bool{true, true, true}, wantRight: []bool{false, false, true}},
		{name: "option from another question is ignored", answers: map[int64]int64{1: 20, 2: 11}, wantCorrect: 0, wantChosen: []bool{false, false, false}, wantRight: []bool{false, false, false}},
		{name: "unknown question ids are ignored", answers: map[int64]int64{99: 11, 3: 31}, wantCorrect: 1, wantChosen: []bool{false, false, true}, wantRight: []bool{false, false, true}},
		{name: "nil answers", answers: nil, wantCorrect: 0, wantChosen: []bool{false, false, false}, wantRight: []bool{false, false, false}},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			graded, correct := Grade(key, tc.answers)
			if correct != tc.wantCorrect {
				t.Errorf("correct = %d, want %d", correct, tc.wantCorrect)
			}
			if len(graded) != len(key) {
				t.Fatalf("graded %d questions, want %d", len(graded), len(key))
			}
			for i, g := range graded {
				if (g.OptionID != nil) != tc.wantChosen[i] || g.IsCorrect != tc.wantRight[i] {
					t.Errorf("q%d: chosen=%v right=%v, want chosen=%v right=%v", i+1, g.OptionID != nil, g.IsCorrect, tc.wantChosen[i], tc.wantRight[i])
				}
			}
		})
	}
}

func TestKeyOfFiltersParts(t *testing.T) {
	p1, p5 := int16(1), int16(5)
	full := exam.FullExam{Sections: []exam.FullSection{
		{Media: exam.Media{Part: &p1}, Questions: []exam.FullQuestion{{ID: 1, Options: []exam.FullOption{{ID: 10, IsCorrect: true}}}}},
		{Media: exam.Media{Part: &p5}, Questions: []exam.FullQuestion{{ID: 2, Options: []exam.FullOption{{ID: 20, IsCorrect: true}}}}},
	}}
	if got := keyOf(full, []int16{5}); len(got) != 1 || got[0].ID != 2 {
		t.Fatalf("keyOf(parts=[5]) = %+v, want only question 2", got)
	}
	if got := keyOf(full, nil); len(got) != 2 {
		t.Fatalf("keyOf(nil) = %+v, want both questions", got)
	}
}
