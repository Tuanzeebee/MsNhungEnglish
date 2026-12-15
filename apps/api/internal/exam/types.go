// Package exam manages exams: CRUD for staff, answer-free views for students, and text import.
package exam

import (
	"fmt"
	"slices"
	"strings"
	"time"
	"unicode/utf8"
)

var (
	Skills = []string{"Grammar", "Vocabulary", "Reading", "Listening", "Writing"}
	Levels = []string{"Cơ bản", "Trung cấp", "Nâng cao"}
	Covers = []string{"mint", "blue", "peach", "cream"}
)

const (
	minOptions = 2
	maxOptions = 6
)

// Summary is one exam in a listing.
type Summary struct {
	ID            int64     `json:"id"`
	Title         string    `json:"title"`
	Skill         string    `json:"skill"`
	Level         string    `json:"level"`
	Minutes       int32     `json:"minutes"`
	Cover         string    `json:"cover"`
	Published     bool      `json:"published"`
	IsSample      bool      `json:"is_sample"`
	QuestionCount int32     `json:"question_count"`
	AttemptCount  int32     `json:"attempt_count"`
	CreatedAt     time.Time `json:"created_at"`
}

// ---- Public (student) view: never contains answers or explanations. ----

type PublicExam struct {
	Summary
	Sections []PublicSection `json:"sections"`
}

type PublicSection struct {
	ID        int64            `json:"id"`
	Passage   *string          `json:"passage"`
	AudioURL  *string          `json:"audio_url"`
	Questions []PublicQuestion `json:"questions"`
}

type PublicQuestion struct {
	ID       int64          `json:"id"`
	Position int32          `json:"position"`
	Prompt   string         `json:"prompt"`
	Options  []PublicOption `json:"options"`
}

type PublicOption struct {
	ID      int64  `json:"id"`
	Content string `json:"content"`
}

// ---- Full (staff) view. ----

type FullExam struct {
	Summary
	Sections []FullSection `json:"sections"`
}

type FullSection struct {
	ID        int64          `json:"id"`
	Passage   *string        `json:"passage"`
	AudioURL  *string        `json:"audio_url"`
	Questions []FullQuestion `json:"questions"`
}

type FullQuestion struct {
	ID          int64        `json:"id"`
	Position    int32        `json:"position"`
	Prompt      string       `json:"prompt"`
	Explanation string       `json:"explanation"`
	Options     []FullOption `json:"options"`
}

type FullOption struct {
	ID        int64  `json:"id"`
	Content   string `json:"content"`
	IsCorrect bool   `json:"is_correct"`
}

// Public strips answers and explanations.
func (f FullExam) Public() PublicExam {
	p := PublicExam{Summary: f.Summary, Sections: make([]PublicSection, 0, len(f.Sections))}
	for _, s := range f.Sections {
		ps := PublicSection{ID: s.ID, Passage: s.Passage, AudioURL: s.AudioURL, Questions: make([]PublicQuestion, 0, len(s.Questions))}
		for _, q := range s.Questions {
			pq := PublicQuestion{ID: q.ID, Position: q.Position, Prompt: q.Prompt, Options: make([]PublicOption, 0, len(q.Options))}
			for _, o := range q.Options {
				pq.Options = append(pq.Options, PublicOption{ID: o.ID, Content: o.Content})
			}
			ps.Questions = append(ps.Questions, pq)
		}
		p.Sections = append(p.Sections, ps)
	}
	return p
}

// ---- Write model. ----

type Input struct {
	Title     string         `json:"title"`
	Skill     string         `json:"skill"`
	Level     string         `json:"level"`
	Minutes   int32          `json:"minutes"`
	Cover     string         `json:"cover"`
	Published *bool          `json:"published,omitempty"`
	Sections  []SectionInput `json:"sections"`
}

type SectionInput struct {
	Passage   *string         `json:"passage,omitempty"`
	AudioURL  *string         `json:"audio_url,omitempty"`
	Questions []QuestionInput `json:"questions"`
}

type QuestionInput struct {
	Prompt      string        `json:"prompt"`
	Explanation string        `json:"explanation"`
	Options     []OptionInput `json:"options"`
}

type OptionInput struct {
	Content   string `json:"content"`
	IsCorrect bool   `json:"is_correct"`
}

// Normalize trims text fields and drops empty optional strings.
func (in *Input) Normalize() {
	in.Title = strings.TrimSpace(in.Title)
	in.Level = strings.TrimSpace(in.Level)
	if in.Cover == "" {
		in.Cover = "blue"
	}
	for si := range in.Sections {
		s := &in.Sections[si]
		s.Passage = trimPtr(s.Passage)
		s.AudioURL = trimPtr(s.AudioURL)
		for qi := range s.Questions {
			q := &s.Questions[qi]
			q.Prompt = strings.TrimSpace(q.Prompt)
			q.Explanation = strings.TrimSpace(q.Explanation)
			for oi := range q.Options {
				q.Options[oi].Content = strings.TrimSpace(q.Options[oi].Content)
			}
		}
	}
}

// Validate returns field → Vietnamese message; empty means valid. Call Normalize first.
func (in Input) Validate() map[string]string {
	errs := map[string]string{}
	if n := utf8.RuneCountInString(in.Title); n == 0 || n > 200 {
		errs["title"] = "Tên đề cần từ 1 đến 200 ký tự."
	}
	if !slices.Contains(Skills, in.Skill) {
		errs["skill"] = "Kỹ năng phải là một trong: " + strings.Join(Skills, ", ") + "."
	}
	if !slices.Contains(Levels, in.Level) {
		errs["level"] = "Trình độ phải là một trong: " + strings.Join(Levels, ", ") + "."
	}
	if in.Minutes < 1 || in.Minutes > 300 {
		errs["minutes"] = "Thời gian làm bài từ 1 đến 300 phút."
	}
	if !slices.Contains(Covers, in.Cover) {
		errs["cover"] = "Màu ảnh bìa không hợp lệ."
	}
	total := 0
	for si, s := range in.Sections {
		if s.AudioURL != nil && !strings.HasPrefix(*s.AudioURL, "http://") && !strings.HasPrefix(*s.AudioURL, "https://") {
			errs[fmt.Sprintf("sections[%d].audio_url", si)] = "Đường dẫn audio phải bắt đầu bằng http:// hoặc https://."
		}
		for qi, q := range s.Questions {
			total++
			key := fmt.Sprintf("sections[%d].questions[%d]", si, qi)
			if msg := q.validate(); msg != "" {
				errs[key] = fmt.Sprintf("Câu %d: %s", total, msg)
			}
		}
	}
	if total == 0 {
		errs["sections"] = "Đề cần ít nhất 1 câu hỏi."
	}
	return errs
}

func (q QuestionInput) validate() string {
	if q.Prompt == "" {
		return "thiếu nội dung câu hỏi."
	}
	if len(q.Options) < minOptions || len(q.Options) > maxOptions {
		return fmt.Sprintf("cần từ %d đến %d đáp án.", minOptions, maxOptions)
	}
	correct := 0
	for _, o := range q.Options {
		if o.Content == "" {
			return "có đáp án để trống."
		}
		if o.IsCorrect {
			correct++
		}
	}
	if correct != 1 {
		return "cần đúng 1 đáp án đúng."
	}
	return ""
}

func trimPtr(s *string) *string {
	if s == nil {
		return nil
	}
	t := strings.TrimSpace(*s)
	if t == "" {
		return nil
	}
	return &t
}
