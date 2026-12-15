package app

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"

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

// Seed loads the sample exams and vocabulary (once) and upserts the teacher account.
// It refuses to run without SEED_TEACHER_PASSWORD: there is no default password.
func (a *App) Seed(ctx context.Context) (string, error) {
	s := a.Config.Seed
	if s.TeacherPassword == "" {
		return "", errors.New("SEED_TEACHER_PASSWORD is required (set it in .env)")
	}
	if len(s.TeacherPassword) < 8 {
		return "", errors.New("SEED_TEACHER_PASSWORD must be at least 8 characters")
	}
	hash, err := auth.HashPassword(s.TeacherPassword)
	if err != nil {
		return "", err
	}
	teacher, err := a.Users.Upsert(ctx, s.TeacherEmail, s.TeacherName, hash, user.RoleTeacher)
	if err != nil {
		return "", fmt.Errorf("upsert teacher: %w", err)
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
	return fmt.Sprintf("teacher %s ready · %d sample exams added · %d sample vocab sets added (sample data / dữ liệu mẫu)",
		teacher.Email, addedExams, addedSets), nil
}
