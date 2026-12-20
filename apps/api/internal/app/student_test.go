package app

import (
	"context"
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

func TestTeacherSeesResults(t *testing.T) {
	a, srv := setup(t)
	ctx := context.Background()
	teacher := teacherClient(t, a, srv.URL)
	var created struct {
		ID       int64 `json:"id"`
		Sections []struct {
			Questions []struct {
				ID      int64 `json:"id"`
				Options []struct {
					ID int64 `json:"id"`
				} `json:"options"`
			} `json:"questions"`
		} `json:"sections"`
	}
	teacher.json("POST", "/v1/exams", map[string]any{
		"title": "TOEIC", "skill": "TOEIC", "level": "Trung cấp", "minutes": 75, "visibility": "members",
		"sections": []map[string]any{{"part": 5, "questions": []map[string]any{choice("x", 101), choice("y", 102)}}},
	}, 201, &created)
	first := created.Sections[0].Questions[0]
	attemptsPath := fmt.Sprintf("/v1/exams/%d/attempts", created.ID)
	resultsPath := fmt.Sprintf("/v1/manage/exams/%d/attempts", created.ID)
	answer := map[string]any{"answers": []map[string]int64{{"question_id": first.ID, "option_id": first.Options[0].ID}}}

	type attempt struct{ ID int64 }
	var done, running, late, own attempt
	an := registerStudent(t, srv.URL, "a@example.com", "An")
	an.json("POST", attemptsPath, nil, 201, &done)
	an.json("POST", fmt.Sprintf("/v1/attempts/%d/submit", done.ID), answer, 200, nil)
	binh := registerStudent(t, srv.URL, "b@example.com", "Bình")
	binh.json("POST", attemptsPath, map[string]any{"mode": "practice", "parts": []int{5}}, 201, &running)
	registerStudent(t, srv.URL, "c@example.com", "Chi").json("POST", attemptsPath, nil, 201, &late)
	if _, err := a.Pool.Exec(ctx, "UPDATE attempts SET deadline_at = now() - interval '10 minutes' WHERE id = $1", late.ID); err != nil {
		t.Fatal(err)
	}
	teacher.json("POST", attemptsPath, nil, 201, &own)

	type row struct {
		ID           int64   `json:"id"`
		StudentName  string  `json:"student_name"`
		StudentEmail string  `json:"student_email"`
		Mode         string  `json:"mode"`
		Parts        []int   `json:"parts"`
		Status       string  `json:"status"`
		SubmittedAt  *string `json:"submitted_at"`
		Correct      *int    `json:"correct"`
		Total        *int    `json:"total"`
		Duration     *int    `json:"duration_seconds"`
	}
	var res struct {
		ExamTitle string `json:"exam_title"`
		Attempts  []row  `json:"attempts"`
	}
	teacher.json("GET", resultsPath, nil, 200, &res)
	if res.ExamTitle != "TOEIC" || len(res.Attempts) != 3 {
		t.Fatalf("want the 3 students' attempts only, got %+v", res)
	}
	c, b, an1 := res.Attempts[0], res.Attempts[1], res.Attempts[2]
	if c.ID != late.ID || c.Status != "expired" || c.Correct != nil || c.SubmittedAt != nil {
		t.Errorf("expired attempt: %+v", c)
	}
	if b.ID != running.ID || b.Status != "running" || b.Mode != "practice" || !slices.Equal(b.Parts, []int{5}) || b.Total != nil {
		t.Errorf("running attempt: %+v", b)
	}
	if an1.ID != done.ID || an1.Status != "submitted" || an1.StudentName != "An" || an1.StudentEmail != "a@example.com" ||
		an1.Correct == nil || *an1.Correct != 1 || an1.Total == nil || *an1.Total != 2 || an1.Duration == nil || an1.SubmittedAt == nil {
		t.Errorf("submitted attempt: %+v", an1)
	}

	guest := newClient(t, srv.URL, false)
	for name, tc := range map[string]struct {
		c    *client
		path string
		want int
	}{
		"guest list":            {guest, resultsPath, 401},
		"student list":          {an, resultsPath, 403},
		"unknown exam":          {teacher, "/v1/manage/exams/999999/attempts", 404},
		"other student's work":  {binh, fmt.Sprintf("/v1/attempts/%d", done.ID), 404},
		"teacher, not finished": {teacher, fmt.Sprintf("/v1/attempts/%d", running.ID), 409},
	} {
		if s, body := tc.c.do("GET", tc.path, nil); s != tc.want {
			t.Errorf("%s: %d %s, want %d", name, s, body, tc.want)
		}
	}
	// Staff may read a student's result, never submit for them.
	if s, body := teacher.do("POST", fmt.Sprintf("/v1/attempts/%d/submit", running.ID), answer); s != 404 {
		t.Errorf("teacher submitting a student's attempt: %d %s, want 404", s, body)
	}
	var review struct {
		Correct     int     `json:"correct"`
		StudentName *string `json:"student_name"`
	}
	teacher.json("GET", fmt.Sprintf("/v1/attempts/%d", done.ID), nil, 200, &review)
	if review.Correct != 1 || review.StudentName == nil || *review.StudentName != "An" {
		t.Errorf("teacher's view of a result: %+v", review)
	}
	an.json("GET", fmt.Sprintf("/v1/attempts/%d", done.ID), nil, 200, &review)
	if review.StudentName != nil {
		t.Errorf("own result must not carry student_name, got %q", *review.StudentName)
	}
}
