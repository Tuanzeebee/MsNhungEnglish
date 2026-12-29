// Package importer manages ETS book imports: the teacher uploads a folder, the ocr-worker
// (apps/ocr-worker) turns each test into an exam draft, and staff review and publish drafts here.
package importer

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"msnhung/api/internal/exam"
	"msnhung/api/internal/storage"
	"msnhung/api/internal/store"
)

const maxFiles = 5000

var (
	ErrNotFound  = errors.New("not found")
	ErrBusy      = errors.New("draft is being processed")
	ErrPublished = errors.New("draft already published")
	ErrNotReady  = errors.New("draft not ready")
	ErrAI        = errors.New("AI key not configured")
)

// ValidationErrors maps a field to a Vietnamese message (422).
type ValidationErrors map[string]string

func (v ValidationErrors) Error() string { return "validation failed" }

type FileRef struct {
	Path string `json:"path"`
	Key  string `json:"key"`
	Size int64  `json:"size"`
}

type CreateInput struct {
	Title  string    `json:"title"`
	Kind   string    `json:"kind"` // book (default) | reading | listening | custom (a teacher's own exam)
	AutoAI bool      `json:"auto_ai"`
	Files  []FileRef `json:"files"`
}

type Book struct {
	ID           int64           `json:"id"`
	Title        string          `json:"title"`
	Kind         string          `json:"kind"`
	Status       string          `json:"status"`
	AutoAI       bool            `json:"auto_ai"`
	Files        json.RawMessage `json:"files"`
	Unrecognized json.RawMessage `json:"unrecognized"`
	Error        *string         `json:"error"`
	CreatedAt    time.Time       `json:"created_at"`
	Drafts       []DraftSummary  `json:"drafts,omitempty"`
}

type DraftSummary struct {
	ID        int64   `json:"id"`
	TestNo    int32   `json:"test_no"`
	Status    string  `json:"status"`
	Progress  int32   `json:"progress"`
	FlagCount int32   `json:"flag_count"`
	Error     *string `json:"error"`
	ExamID    *int64  `json:"exam_id"`
}

type Draft struct {
	ID     int64           `json:"id"`
	BookID int64           `json:"book_id"`
	TestNo int32           `json:"test_no"`
	Status string          `json:"status"`
	Draft  json.RawMessage `json:"draft"`
	Flags  json.RawMessage `json:"flags"`
	Notes  json.RawMessage `json:"notes"`
	Error  *string         `json:"error"`
	ExamID *int64          `json:"exam_id"`
	// PageBaseURL + sources[].page_key is the page image URL (review screen).
	PageBaseURL string `json:"page_base_url"`
	AIEnabled   bool   `json:"ai_enabled"`
}

type Service struct {
	q         *store.Queries
	exams     *exam.Service
	files     *storage.Handler
	AIEnabled bool
}

func NewService(pool *pgxpool.Pool, exams *exam.Service, files *storage.Handler, aiEnabled bool) *Service {
	return &Service{q: store.New(pool), exams: exams, files: files, AIEnabled: aiEnabled}
}

func (in *CreateInput) validate() ValidationErrors {
	errs := ValidationErrors{}
	in.Title = strings.TrimSpace(in.Title)
	if n := len([]rune(in.Title)); n == 0 || n > 200 {
		errs["title"] = "Tên sách cần từ 1 đến 200 ký tự."
	}
	if in.Kind == "" {
		in.Kind = "book"
	}
	if !slices.Contains([]string{"book", "reading", "listening", "custom"}, in.Kind) {
		errs["kind"] = "Loại đề phải là book, reading, listening hoặc custom."
	}
	if len(in.Files) == 0 || len(in.Files) > maxFiles {
		errs["files"] = fmt.Sprintf("Cần từ 1 đến %d file.", maxFiles)
	}
	for i, f := range in.Files {
		// key "" = a file the browser did not upload (unknown type); the worker lists it as unrecognized.
		okKey := f.Key == "" || (strings.HasPrefix(f.Key, "uploads/") && !strings.Contains(f.Key, ".."))
		if strings.TrimSpace(f.Path) == "" || len(f.Path) > 1000 || !okKey || f.Size < 0 {
			errs[fmt.Sprintf("files[%d]", i)] = "Đường dẫn hoặc khóa file không hợp lệ."
			break
		}
	}
	if len(errs) == 0 {
		return nil
	}
	return errs
}

func (s *Service) Create(ctx context.Context, in CreateInput, createdBy int64) (Book, error) {
	if !s.AIEnabled { // the worker reads every page with the AI model: without a key the book would never be read
		return Book{}, ErrAI
	}
	if errs := in.validate(); errs != nil {
		return Book{}, errs
	}
	files, err := json.Marshal(in.Files)
	if err != nil {
		return Book{}, err
	}
	b, err := s.q.CreateImportBook(ctx, store.CreateImportBookParams{Title: in.Title, Kind: in.Kind, AutoAi: in.AutoAI, Files: files, CreatedBy: &createdBy})
	if err != nil {
		return Book{}, err
	}
	return toBook(b), nil
}

func (s *Service) List(ctx context.Context) ([]Book, error) {
	rows, err := s.q.ListImportBooks(ctx)
	if err != nil {
		return nil, err
	}
	out := make([]Book, 0, len(rows))
	for _, b := range rows {
		out = append(out, toBook(b))
	}
	return out, nil
}

func (s *Service) Get(ctx context.Context, id int64) (Book, error) {
	b, err := s.q.GetImportBook(ctx, id)
	if err != nil {
		return Book{}, notFound(err)
	}
	rows, err := s.q.ListBookDrafts(ctx, id)
	if err != nil {
		return Book{}, err
	}
	book := toBook(b)
	book.Drafts = make([]DraftSummary, 0, len(rows))
	for _, r := range rows {
		book.Drafts = append(book.Drafts, DraftSummary{ID: r.ID, TestNo: r.TestNo, Status: r.Status, Progress: r.Progress, FlagCount: r.FlagCount, Error: r.Error, ExamID: r.ExamID})
	}
	return book, nil
}

// Delete removes a book and its drafts, in any state: a worker still reading it stops at its next
// heartbeat. Exams already published from it stay.
// ponytail: the uploaded files stay in S3, since published exams play and show some of them; sweep
// unreferenced keys if storage ever matters.
func (s *Service) Delete(ctx context.Context, id int64) error {
	n, err := s.q.DeleteImportBook(ctx, id)
	if err != nil {
		return err
	}
	if n == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *Service) GetDraft(ctx context.Context, id int64) (Draft, error) {
	d, err := s.q.GetImportDraft(ctx, id)
	if err != nil {
		return Draft{}, notFound(err)
	}
	base := ""
	if s.files != nil {
		base = s.files.PublicURL("")
	}
	return Draft{ID: d.ID, BookID: d.BookID, TestNo: d.TestNo, Status: d.Status, Draft: d.Draft, Flags: d.Flags, Notes: d.Notes,
		Error: d.Error, ExamID: d.ExamID, PageBaseURL: base, AIEnabled: s.AIEnabled}, nil
}

// Save stores the teacher's edits (draft + remaining flags).
func (s *Service) Save(ctx context.Context, id int64, draft, flags json.RawMessage) (Draft, error) {
	if !isJSON(draft, '{') || !isJSON(flags, '[') {
		return Draft{}, ValidationErrors{"draft": "Bản nháp phải là object và flags phải là mảng."}
	}
	n, err := s.q.SaveImportDraft(ctx, store.SaveImportDraftParams{ID: id, Draft: draft, Flags: flags})
	return s.after(ctx, id, n, err)
}

func (s *Service) Retry(ctx context.Context, id int64) (Draft, error) {
	n, err := s.q.RetryImportDraft(ctx, id)
	return s.after(ctx, id, n, err)
}

func (s *Service) QueueAI(ctx context.Context, id int64, action string) (Draft, error) {
	if !s.AIEnabled {
		return Draft{}, ErrAI
	}
	if action != "fix" && action != "translate" {
		return Draft{}, ValidationErrors{"action": "Thao tác phải là fix hoặc translate."}
	}
	n, err := s.q.QueueAI(ctx, store.QueueAIParams{ID: id, Action: &action})
	return s.after(ctx, id, n, err)
}

// after turns an UPDATE that matched no row into the reason (missing, busy, published, not ready)
// and otherwise returns the fresh draft.
func (s *Service) after(ctx context.Context, id int64, rows int64, err error) (Draft, error) {
	if err != nil {
		return Draft{}, err
	}
	d, err := s.GetDraft(ctx, id)
	if err != nil {
		return Draft{}, err
	}
	if rows == 0 {
		return Draft{}, stateErr(d.Status)
	}
	return d, nil
}

func stateErr(status string) error {
	switch status {
	case "published":
		return ErrPublished
	case "queued", "running", "ai_queued", "ai_running":
		return ErrBusy
	}
	return ErrNotReady
}

// Publish validates draft.exam like any exam and creates it. A draft is published at most once.
func (s *Service) Publish(ctx context.Context, id, userID int64) (int64, error) {
	d, err := s.GetDraft(ctx, id)
	if err != nil {
		return 0, err
	}
	if d.Status != "ready" {
		return 0, stateErr(d.Status)
	}
	var doc struct {
		Exam    *exam.Input    `json:"exam"`
		Sources []numberSource `json:"sources"`
	}
	if err := json.Unmarshal(d.Draft, &doc); err != nil || doc.Exam == nil {
		return 0, ValidationErrors{"draft": "Bản nháp chưa có nội dung đề thi."}
	}
	in := *doc.Exam
	fillNumbers(&in, doc.Sources)
	in.Normalize()
	if errs := in.Validate(); len(errs) > 0 {
		return 0, ValidationErrors(errs)
	}
	n, err := s.q.ClaimPublish(ctx, id)
	if err != nil {
		return 0, err
	}
	if n == 0 { // someone else published or re-queued it in between
		cur, err := s.GetDraft(ctx, id)
		if err != nil {
			return 0, err
		}
		return 0, stateErr(cur.Status)
	}
	examID, err := s.exams.Create(ctx, in, &userID, false)
	if err != nil {
		_ = s.q.UnclaimPublish(context.WithoutCancel(ctx), id)
		var invalid exam.InvalidError
		if errors.As(err, &invalid) {
			return 0, ValidationErrors(invalid)
		}
		return 0, err
	}
	return examID, s.q.SetPublishedExam(ctx, store.SetPublishedExamParams{ID: id, ExamID: &examID})
}

// numberSource is the part of a draft source that carries a question's printed number.
type numberSource struct {
	Section  int    `json:"section"`
	Question *int   `json:"question"`
	Number   *int32 `json:"number"`
}

// fillNumbers copies the printed numbers from sources into questions without one: drafts read before
// questions carried their number have it only there. When no question has its own number and the
// sources do not cover them all, the exam stays numbered by position.
func fillNumbers(in *exam.Input, sources []numberSource) {
	type at struct{ section, question int }
	byPath := map[at]*int32{}
	for _, s := range sources {
		if s.Question != nil && s.Number != nil {
			byPath[at{s.Section, *s.Question}] = s.Number
		}
	}
	own, covered := false, true
	for si, s := range in.Sections {
		for qi, q := range s.Questions {
			own = own || q.Number != nil
			covered = covered && (q.Number != nil || byPath[at{si, qi}] != nil)
		}
	}
	if !own && !covered {
		return
	}
	for si, s := range in.Sections {
		for qi := range s.Questions {
			if q := &s.Questions[qi]; q.Number == nil {
				q.Number = byPath[at{si, qi}]
			}
		}
	}
}

// PublishClean publishes every ready draft of the book that has no flags. Drafts that fail
// validation or are taken in between are skipped; they stay for review.
func (s *Service) PublishClean(ctx context.Context, bookID, userID int64) ([]int64, error) {
	if _, err := s.q.GetImportBook(ctx, bookID); err != nil {
		return nil, notFound(err)
	}
	ids, err := s.q.ListCleanDraftIDs(ctx, bookID)
	if err != nil {
		return nil, err
	}
	published := []int64{}
	for _, id := range ids {
		_, err := s.Publish(ctx, id, userID)
		var verr ValidationErrors
		switch {
		case err == nil:
			published = append(published, id)
		case errors.As(err, &verr), errors.Is(err, ErrBusy), errors.Is(err, ErrPublished), errors.Is(err, ErrNotReady):
		default:
			return nil, err
		}
	}
	return published, nil
}

// Recrop cuts sources[index] again from its page image with a new box. For photo/passage sources
// the crop replaces sections[section].image_urls[image] in the exam.
func (s *Service) Recrop(ctx context.Context, id int64, index int, box [4]int) (Draft, error) {
	d, err := s.GetDraft(ctx, id)
	if err != nil {
		return Draft{}, err
	}
	if d.Status != "ready" && d.Status != "failed" {
		return Draft{}, stateErr(d.Status)
	}
	var doc map[string]any
	if err := json.Unmarshal(d.Draft, &doc); err != nil || doc == nil {
		return Draft{}, ValidationErrors{"draft": "Bản nháp chưa có nội dung đề thi."}
	}
	sources, _ := doc["sources"].([]any)
	if index < 0 || index >= len(sources) {
		return Draft{}, ValidationErrors{"source_index": "Không có vùng ảnh này."}
	}
	src, _ := sources[index].(map[string]any)
	pageKey, _ := src["page_key"].(string)
	if !strings.HasPrefix(pageKey, "imports/") || strings.Contains(pageKey, "..") {
		return Draft{}, ValidationErrors{"source_index": "Vùng ảnh này không có ảnh trang gốc."}
	}
	page, err := s.files.Get(ctx, pageKey)
	if err != nil {
		return Draft{}, err
	}
	crop, err := CropJPEG(page, box)
	if errors.Is(err, errEmptyCrop) {
		return Draft{}, ValidationErrors{"box": "Khung cắt nằm ngoài ảnh hoặc rỗng."}
	}
	if err != nil {
		return Draft{}, err
	}
	src["box"] = box
	if kind, _ := src["kind"].(string); kind == "photo" || kind == "passage" {
		url, err := s.files.Put(ctx, "imports/crops/"+randomHex()+".jpg", crop, "image/jpeg")
		if err != nil {
			return Draft{}, err
		}
		setImageURL(doc, src, url)
	}
	raw, err := json.Marshal(doc)
	if err != nil {
		return Draft{}, err
	}
	n, err := s.q.SetImportDraftContent(ctx, store.SetImportDraftContentParams{ID: id, Draft: raw})
	return s.after(ctx, id, n, err)
}

// setImageURL writes url into exam.sections[src.section].image_urls[src.image], when both exist;
// image == len(image_urls) appends (a photo the worker could not cut, added on the review screen).
func setImageURL(doc, src map[string]any, url string) {
	si, ok1 := asIndex(src["section"])
	ii, ok2 := asIndex(src["image"])
	examDoc, _ := doc["exam"].(map[string]any)
	sections, _ := examDoc["sections"].([]any)
	if !ok1 || !ok2 || si >= len(sections) {
		return
	}
	sec, _ := sections[si].(map[string]any)
	if sec == nil {
		return
	}
	urls, _ := sec["image_urls"].([]any)
	switch {
	case ii < len(urls):
		urls[ii] = url
	case ii == len(urls):
		sec["image_urls"] = append(urls, url)
	}
}

func asIndex(v any) (int, bool) {
	f, ok := v.(float64)
	if !ok || f < 0 || f != float64(int(f)) {
		return 0, false
	}
	return int(f), true
}

func toBook(b store.ImportBook) Book {
	return Book{ID: b.ID, Title: b.Title, Kind: b.Kind, Status: b.Status, AutoAI: b.AutoAi, Files: b.Files, Unrecognized: b.Unrecognized, Error: b.Error, CreatedAt: b.CreatedAt}
}

func notFound(err error) error {
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNotFound
	}
	return err
}

func isJSON(raw json.RawMessage, first byte) bool {
	s := strings.TrimSpace(string(raw))
	return s != "" && s[0] == first && json.Valid(raw)
}

func randomHex() string {
	b := make([]byte, 12)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}
