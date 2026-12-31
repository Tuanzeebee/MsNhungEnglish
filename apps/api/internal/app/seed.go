package app

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"

	"msnhung/api/db"
	"msnhung/api/internal/auth"
	"msnhung/api/internal/exam"
	"msnhung/api/internal/user"
	"msnhung/api/internal/vocab"
)

type sampleData struct {
	Exams     []exam.Input     `json:"exams"`
	VocabSets []vocab.SetInput `json:"vocab_sets"`
}

// sampleStudents are made-up accounts for trying out sign-in in dev. They live here and not in
// sample.json because that file is regenerated from legacy-html.
var sampleStudents = []struct{ email, name string }{
	{"hocsinh01@example.com", "Học sinh 01 [Dữ liệu mẫu]"},
	{"hocsinh02@example.com", "Học sinh 02 [Dữ liệu mẫu]"},
	{"hocsinh03@example.com", "Học sinh 03 [Dữ liệu mẫu]"},
	{"hocsinh04@example.com", "Học sinh 04 [Dữ liệu mẫu]"},
	{"hocsinh05@example.com", "Học sinh 05 [Dữ liệu mẫu]"},
	{"sinhvien01@example.com", "Sinh viên 01 [Dữ liệu mẫu]"},
	{"sinhvien02@example.com", "Sinh viên 02 [Dữ liệu mẫu]"},
	{"sinhvien03@example.com", "Sinh viên 03 [Dữ liệu mẫu]"},
	{"sinhvien04@example.com", "Sinh viên 04 [Dữ liệu mẫu]"},
	{"sinhvien05@example.com", "Sinh viên 05 [Dữ liệu mẫu]"},
}

// Seed loads the sample exams and vocabulary (once) and upserts the teacher account.
// Outside production it also upserts the sample students, who share the teacher's seed password.
// It refuses to run without SEED_TEACHER_PASSWORD: there is no default password.
func (a *App) Seed(ctx context.Context) (string, error) {
	s := a.Config.Seed
	if s.TeacherPassword == "" {
		return "", errors.New("SEED_TEACHER_PASSWORD is required (set it in .env)")
	}
	if len(s.TeacherPassword) < 8 {
		return "", errors.New("SEED_TEACHER_PASSWORD must be at least 8 characters")
	}
	if a.Config.IsProduction() && strings.HasSuffix(s.TeacherEmail, "@example.com") {
		return "", errors.New("SEED_TEACHER_EMAIL must be the teacher's real address in production")
	}
	hash, err := auth.HashPassword(s.TeacherPassword)
	if err != nil {
		return "", err
	}
	teacher, err := a.Users.Upsert(ctx, s.TeacherEmail, s.TeacherName, hash, user.RoleTeacher)
	if err != nil {
		return "", fmt.Errorf("upsert teacher: %w", err)
	}

	if a.Config.IsProduction() {
		return fmt.Sprintf("teacher %s ready (production: no sample data added)", teacher.Email), nil
	}

	students := 0
	for _, st := range sampleStudents {
		if _, err := a.Users.Upsert(ctx, st.email, st.name, hash, user.RoleStudent); err != nil {
			return "", fmt.Errorf("upsert sample student %s: %w", st.email, err)
		}
		students++
	}

	var data sampleData
	if err := json.Unmarshal(db.SampleData, &data); err != nil {
		return "", fmt.Errorf("parse sample data: %w", err)
	}
	existing, err := a.Exams.SampleTitles(ctx)
	if err != nil {
		return "", err
	}
	addedExams := 0
	for _, in := range data.Exams {
		if slices.Contains(existing, in.Title) {
			continue
		}
		in.Normalize()
		if errs := in.Validate(); len(errs) > 0 {
			return "", fmt.Errorf("sample exam %q invalid: %v", in.Title, errs)
		}
		if _, err := a.Exams.Create(ctx, in, &teacher.ID, true); err != nil {
			return "", fmt.Errorf("create sample exam %q: %w", in.Title, err)
		}
		addedExams++
	}
	addedSets := 0
	for i, set := range data.VocabSets {
		added, err := a.Vocab.CreateSetIfMissing(ctx, set, int32(i+1))
		if err != nil {
			return "", fmt.Errorf("create vocab set %q: %w", set.Slug, err)
		}
		if added {
			addedSets++
		}
	}
	return fmt.Sprintf("teacher %s ready · %d sample students ready · %d sample exams added · %d sample vocab sets added (sample data / dữ liệu mẫu)",
		teacher.Email, students, addedExams, addedSets), nil
}
