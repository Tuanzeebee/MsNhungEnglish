// Package attempt runs exam attempts: start (server records the start time), submit (server
// grades and checks the deadline), and history.
package attempt

// GradeQuestion is what the grader needs to know about one question.
type GradeQuestion struct {
	ID              int64
	CorrectOptionID int64
	OptionIDs       []int64 // every valid option of this question
}

// GradedAnswer is the outcome for one question. OptionID is nil when the question was left blank
// or the submitted option does not belong to the question.
type GradedAnswer struct {
	QuestionID int64
	OptionID   *int64
	IsCorrect  bool
}

// Grade scores answers (question id → chosen option id) against the answer key.
// Unanswered questions count as wrong; options from other questions are ignored.
func Grade(questions []GradeQuestion, answers map[int64]int64) (graded []GradedAnswer, correct int) {
	graded = make([]GradedAnswer, 0, len(questions))
	for _, q := range questions {
		g := GradedAnswer{QuestionID: q.ID}
		if chosen, ok := answers[q.ID]; ok {
			for _, id := range q.OptionIDs {
				if id == chosen {
					g.OptionID = &chosen
					g.IsCorrect = chosen == q.CorrectOptionID
					break
				}
			}
		}
		if g.IsCorrect {
			correct++
		}
		graded = append(graded, g)
	}
	return graded, correct
}
