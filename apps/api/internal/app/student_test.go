package app

import (
	"fmt"
	"slices"
	"testing"
)

type numberedExam struct {
	ID       int64 `json:"id"`
	Sections []struct {
		Questions []struct {
			ID       int64  `json:"id"`
			Position int32  `json:"position"`
			Number   *int32 `json:"number"`
			Options  []struct {
				ID int64 `json:"id"`
			} `json:"options"`
		} `json:"questions"`
	} `json:"sections"`
}

// numbers lists the question numbers in order (0 = null).
func (e numberedExam) numbers() []int32 {
	out := []int32{}
	for _, s := range e.Sections {
		for _, q := range s.Questions {
			n := int32(0)
			if q.Number != nil {
				n = *q.Number
			}
			out = append(out, n)
		}
	}
	return out
}

func choice(prompt string, number int) map[string]any {
	q := map[string]any{"prompt": prompt, "options": []map[string]any{{"content": "a", "is_correct": true}, {"content": "b"}}}
	if number > 0 {
		q["number"] = number
	}
	return q
}

func registerStudent(t *testing.T, base, email, name string) *client {
	t.Helper()
	c := newClient(t, base, false)
	c.json("POST", "/v1/auth/register", map[string]string{"email": email, "name": name, "password": "student-pass"}, 201, nil)
	return c
}

func TestQuestionNumbers(t *testing.T) {
	a, srv := setup(t)
	teacher := teacherClient(t, a, srv.URL)
	student := registerStudent(t, srv.URL, "numbers@example.com", "Học viên")

	// Sent out of order inside the group: stored in the book's order.
	var created numberedExam
	teacher.json("POST", "/v1/exams", map[string]any{
		"title": "TOEIC", "skill": "TOEIC", "level": "Trung cấp", "minutes": 75,
		"sections": []map[string]any{{"part": 7, "passage": "Text", "questions": []map[string]any{choice("a", 147), choice("c", 149), choice("b", 148)}}},
	}, 201, &created)
	var pub numberedExam
	student.json("GET", fmt.Sprintf("/v1/exams/%d", created.ID), nil, 200, &pub)
	if got := pub.numbers(); !slices.Equal(got, []int32{147, 148, 149}) {
		t.Fatalf("public numbers = %v", got)
	}
	for i, q := range pub.Sections[0].Questions {
		if q.Position != int32(i+1) {
			t.Fatalf("question %d has position %d", i, q.Position)
		}
	}
	var att struct{ ID int64 }
	student.json("POST", fmt.Sprintf("/v1/exams/%d/attempts", created.ID), nil, 201, &att)
	var res numberedExam
	student.json("POST", fmt.Sprintf("/v1/attempts/%d/submit", att.ID), map[string]any{"answers": []any{}}, 200, &res)
	if got := res.numbers(); !slices.Equal(got, []int32{147, 148, 149}) {
		t.Fatalf("result numbers = %v", got)
	}

	// Without printed numbers students see positions and the teacher sees null.
	teacher.json("POST", "/v1/exams", map[string]any{
		"title": "Grammar", "skill": "Grammar", "level": "Cơ bản", "minutes": 10,
		"sections": []map[string]any{{"questions": []map[string]any{choice("a", 0), choice("b", 0)}}},
	}, 201, &created)
	student.json("GET", fmt.Sprintf("/v1/exams/%d", created.ID), nil, 200, &pub)
	if got := pub.numbers(); !slices.Equal(got, []int32{1, 2}) {
		t.Fatalf("numbers by position = %v", got)
	}
	var full numberedExam
	teacher.json("GET", fmt.Sprintf("/v1/manage/exams/%d", created.ID), nil, 200, &full)
	if got := full.numbers(); !slices.Equal(got, []int32{0, 0}) {
		t.Fatalf("stored numbers = %v, want null", got)
	}
}
