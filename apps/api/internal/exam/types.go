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
	Skills       = []string{"Grammar", "Vocabulary", "Reading", "Listening", "Writing", "TOEIC"}
	Visibilities = []string{"public", "members"} // members: signed-in users only
	Levels       = []string{"Cơ bản", "Trung cấp", "Nâng cao"}
	Covers       = []string{"mint", "blue", "peach", "cream"}
)

const (
	minOptions = 2
	maxOptions = 6
	maxNumber  = 200 // questions of a TOEIC test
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
	Visibility    string    `json:"visibility"`
	AudioURL      *string   `json:"audio_url"` // whole-test audio (TOEIC "exam" mode)
	QuestionCount int32     `json:"question_count"`
	AttemptCount  int32     `json:"attempt_count"`
	PriceVND      int64     `json:"price_vnd"` // 0: free
	SaleBlurb     string    `json:"sale_blurb"`
	HasPDF        bool      `json:"has_pdf"`
	CreatedAt     time.Time `json:"created_at"`
}

// ---- Public (student) view: never contains answers or explanations. ----

type PublicExam struct {
	Summary
	Sections []PublicSection `json:"sections"`
}

type PublicSection struct {
	ID       int64   `json:"id"`
	Passage  *string `json:"passage"`
	AudioURL *string `json:"audio_url"`
	Media
	Questions []PublicQuestion `json:"questions"`
}

// Media is what a TOEIC section adds: its part, pictures and where its audio starts and ends in
// the exam's audio. The transcript is not here: it is only revealed after submission.
type Media struct {
	Part         *int16   `json:"part"`
	ImageURLs    []string `json:"image_urls"`
	AudioStartMs *int32   `json:"audio_start_ms"`
	AudioEndMs   *int32   `json:"audio_end_ms"`
}

type PublicQuestion struct {
	ID       int64          `json:"id"`
	Position int32          `json:"position"`
	Number   int32          `json:"number"` // printed in the book, else the position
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
	PDFURL   *string       `json:"pdf_url"` // plain private link: staff only, never in PublicExam
	Sections []FullSection `json:"sections"`
}

type FullSection struct {
	ID       int64   `json:"id"`
	Passage  *string `json:"passage"`
	AudioURL *string `json:"audio_url"`
	Media
	Transcript string         `json:"transcript"`
	Questions  []FullQuestion `json:"questions"`
}

type FullQuestion struct {
	ID          int64        `json:"id"`
	Position    int32        `json:"position"`
	Number      *int32       `json:"number"` // printed in the book; nil: numbered by position
	Prompt      string       `json:"prompt"`
	Explanation string       `json:"explanation"`
	Options     []FullOption `json:"options"`
}

type FullOption struct {
	ID        int64  `json:"id"`
	Content   string `json:"content"`
	IsCorrect bool   `json:"is_correct"`
}

// PrintedNumber is the number students see: the book's, else the position in the exam.
func (q FullQuestion) PrintedNumber() int32 {
	if q.Number != nil {
		return *q.Number
	}
	return q.Position
}

// Public strips answers and explanations.
func (f FullExam) Public() PublicExam {
	p := PublicExam{Summary: f.Summary, Sections: make([]PublicSection, 0, len(f.Sections))}
	for _, s := range f.Sections {
		ps := PublicSection{ID: s.ID, Passage: s.Passage, AudioURL: s.AudioURL, Media: s.Media, Questions: make([]PublicQuestion, 0, len(s.Questions))}
		for _, q := range s.Questions {
			pq := PublicQuestion{ID: q.ID, Position: q.Position, Number: q.PrintedNumber(), Prompt: q.Prompt, Options: make([]PublicOption, 0, len(q.Options))}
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
	Title      string  `json:"title"`
	Skill      string  `json:"skill"`
	Level      string  `json:"level"`
	Minutes    int32   `json:"minutes"`
	Cover      string  `json:"cover"`
	Visibility string  `json:"visibility"`
	AudioURL   *string `json:"audio_url,omitempty"`
	Published  *bool   `json:"published,omitempty"`
	// PriceVND nil (a client that does not know about sales) keeps all three sale fields on update.
	PriceVND  *int64         `json:"price_vnd,omitempty"`
	SaleBlurb string         `json:"sale_blurb,omitempty"`
	PDFURL    *string        `json:"pdf_url,omitempty"`
	Sections  []SectionInput `json:"sections"`
}

type SectionInput struct {
	Passage      *string         `json:"passage,omitempty"`
	AudioURL     *string         `json:"audio_url,omitempty"`
	Part         *int16          `json:"part,omitempty"`
	ImageURLs    []string        `json:"image_urls,omitempty"`
	AudioStartMs *int32          `json:"audio_start_ms,omitempty"`
	AudioEndMs   *int32          `json:"audio_end_ms,omitempty"`
	Transcript   string          `json:"transcript,omitempty"`
	Questions    []QuestionInput `json:"questions"`
}

type QuestionInput struct {
	Number      *int32        `json:"number,omitempty"` // printed in the book; set on every question or on none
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
	if in.Visibility == "" {
		in.Visibility = "public"
	}
	in.AudioURL = trimPtr(in.AudioURL)
	in.PDFURL = trimPtr(in.PDFURL)
	in.SaleBlurb = strings.TrimSpace(in.SaleBlurb)
	for si := range in.Sections {
		s := &in.Sections[si]
		s.Passage = trimPtr(s.Passage)
		s.AudioURL = trimPtr(s.AudioURL)
		s.Transcript = strings.TrimSpace(s.Transcript)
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
	if !slices.Contains(Visibilities, in.Visibility) {
		errs["visibility"] = "Chế độ hiển thị phải là public hoặc members."
	}
	if in.AudioURL != nil && !isHTTP(*in.AudioURL) {
		errs["audio_url"] = "Đường dẫn audio phải bắt đầu bằng http:// hoặc https://."
	}
	if p := in.PriceVND; p != nil && *p != 0 && (*p < MinPrice || *p > MaxPrice) {
		errs["price_vnd"] = "Giá bán từ 10.000đ đến 100.000.000đ, hoặc để 0 nếu miễn phí."
	}
	if utf8.RuneCountInString(in.SaleBlurb) > maxBlurb {
		errs["sale_blurb"] = "Mô tả đề bán tối đa 500 ký tự."
	}
	numbered := in.numbered()
	seen := map[int32]bool{}
	total := 0
	for si, s := range in.Sections {
		key := func(field string) string { return fmt.Sprintf("sections[%d].%s", si, field) }
		if s.AudioURL != nil && !isHTTP(*s.AudioURL) {
			errs[key("audio_url")] = "Đường dẫn audio phải bắt đầu bằng http:// hoặc https://."
		}
		if s.Part != nil && (*s.Part < 1 || *s.Part > 7) {
			errs[key("part")] = "Part phải từ 1 đến 7."
		}
		if in.Skill == "TOEIC" && s.Part == nil {
			errs[key("part")] = "Đề TOEIC cần ghi Part cho mỗi nhóm câu."
		}
		for _, u := range s.ImageURLs {
			if !isHTTP(u) {
				errs[key("image_urls")] = "Đường dẫn ảnh phải bắt đầu bằng http:// hoặc https://."
			}
		}
		if (s.AudioStartMs == nil) != (s.AudioEndMs == nil) ||
			(s.AudioStartMs != nil && (*s.AudioStartMs < 0 || *s.AudioStartMs >= *s.AudioEndMs)) {
			errs[key("audio_start_ms")] = "Mốc audio cần có cả điểm đầu và điểm cuối, điểm đầu nhỏ hơn điểm cuối."
		}
		// Parts 1 and 2 have no printed question: the question is in the audio.
		noPrompt := s.Part != nil && (*s.Part == 1 || *s.Part == 2)
		for qi, q := range s.Questions {
			total++
			key := fmt.Sprintf("sections[%d].questions[%d]", si, qi)
			if msg := q.validate(noPrompt); msg != "" {
				errs[key] = fmt.Sprintf("Câu %d: %s", total, msg)
				continue
			}
			switch {
			case q.Number == nil && numbered:
				errs[key] = fmt.Sprintf("Câu %d: thiếu số câu (các câu khác đã có số).", total)
			case q.Number == nil:
			case *q.Number < 1 || *q.Number > maxNumber:
				errs[key] = fmt.Sprintf("Số câu phải từ 1 đến %d.", maxNumber)
			case seen[*q.Number]:
				errs[key] = fmt.Sprintf("Số câu %d bị trùng.", *q.Number)
			default:
				seen[*q.Number] = true
			}
		}
	}
	if total == 0 {
		errs["sections"] = "Đề cần ít nhất 1 câu hỏi."
	}
	return errs
}

// numbered reports whether any question carries the book's number.
func (in Input) numbered() bool {
	for _, s := range in.Sections {
		if slices.ContainsFunc(s.Questions, func(q QuestionInput) bool { return q.Number != nil }) {
			return true
		}
	}
	return false
}

func (q QuestionInput) validate(allowEmptyPrompt bool) string {
	if q.Prompt == "" && !allowEmptyPrompt {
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

func isHTTP(u string) bool {
	return strings.HasPrefix(u, "http://") || strings.HasPrefix(u, "https://")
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
