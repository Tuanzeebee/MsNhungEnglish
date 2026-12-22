package class

import (
	"context"
	"crypto/rand"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"msnhung/api/internal/auth/principal"
	"msnhung/api/internal/httpx"
	"msnhung/api/internal/store"
	"msnhung/api/internal/user"
)

const (
	studentsPerPage = 50
	maxBulk         = 1000 // students in one bulk add

	codeLength   = 6
	codeAlphabet = "23456789ABCDEFGHJKMNPQRSTUVWXYZ" // no 0/O, 1/I/L: students type it by hand
)

var ErrBadCode = errors.New("no class has this join code")

type ClassRef struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
}

// Student is a student account with the classes they belong to.
type Student struct {
	Member
	CreatedAt time.Time  `json:"created_at"`
	Classes   []ClassRef `json:"classes"`
}

type StudentPage struct {
	Items    []Student `json:"items"`
	Total    int       `json:"total"`
	PageSize int       `json:"page_size"`
}

// StudentFilter narrows the student list; the zero value is everyone, newest sign-up first.
type StudentFilter struct {
	Query      string
	ClassID    *int64
	Unassigned bool // only students without a class
	Page       int  // from 1
}

func (s *Service) Students(ctx context.Context, f StudentFilter) (StudentPage, error) {
	pattern := ""
	if q := strings.TrimSpace(f.Query); q != "" {
		pattern = "%" + strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(q) + "%"
	}
	rows, err := s.q.ListStudents(ctx, store.ListStudentsParams{
		Pattern: pattern, ClassID: f.ClassID, Unassigned: f.Unassigned,
		PageSize: studentsPerPage, Skip: int32((f.Page - 1) * studentsPerPage),
	})
	if err != nil {
		return StudentPage{}, err
	}
	out := StudentPage{Items: make([]Student, len(rows)), PageSize: studentsPerPage}
	ids, at := make([]int64, len(rows)), make(map[int64]int, len(rows))
	for i, r := range rows {
		out.Total = int(r.Total)
		ids[i], at[r.ID] = r.ID, i
		out.Items[i] = Student{Member: Member{ID: r.ID, Name: r.Name, Email: r.Email}, CreatedAt: r.CreatedAt, Classes: []ClassRef{}}
	}
	classes, err := s.q.ListClassesOfStudents(ctx, ids)
	if err != nil {
		return StudentPage{}, err
	}
	for _, c := range classes {
		st := &out.Items[at[c.UserID]]
		st.Classes = append(st.Classes, ClassRef{ID: c.ID, Name: c.Name})
	}
	return out, nil
}

// BulkInput names students by id (ticked in the list) or by email (pasted).
type BulkInput struct {
	UserIDs []int64  `json:"user_ids"`
	Emails  []string `json:"emails"`
}

type BulkResult struct {
	Added    int      `json:"added"`
	Already  int      `json:"already"`   // were in the class before
	NotFound []string `json:"not_found"` // emails without a student account
}

// AddMembers puts many students in a class at once. Emails without a student account are reported, not an error.
func (s *Service) AddMembers(ctx context.Context, classID int64, in BulkInput) (BulkResult, error) {
	if _, err := s.get(ctx, s.q, classID); err != nil {
		return BulkResult{}, err
	}
	emails := make([]string, len(in.Emails))
	for i, e := range in.Emails {
		emails[i] = user.NormalizeEmail(e)
	}
	if in.UserIDs == nil {
		in.UserIDs = []int64{}
	}
	found, err := s.q.MatchStudents(ctx, store.MatchStudentsParams{UserIds: in.UserIDs, Emails: emails})
	if err != nil {
		return BulkResult{}, err
	}
	ids, seen := make([]int64, len(found)), make(map[string]bool, len(found))
	for i, u := range found {
		ids[i], seen[u.Email] = u.ID, true
	}
	added, err := s.q.AddClassMembers(ctx, store.AddClassMembersParams{ClassID: classID, UserIds: ids})
	if err != nil {
		return BulkResult{}, err
	}
	out := BulkResult{Added: int(added), Already: len(ids) - int(added), NotFound: []string{}}
	for _, e := range emails {
		if e != "" && !seen[e] {
			seen[e] = true // report a repeated email once
			out.NotFound = append(out.NotFound, e)
		}
	}
	return out, nil
}

func newCode() string {
	b := make([]byte, codeLength)
	for i := 0; i < codeLength; {
		var r [1]byte
		_, _ = rand.Read(r[:]) // never fails (Go 1.24+)
		// 248 = 8 × 31: dropping the rest keeps every letter equally likely.
		if r[0] < 248 {
			b[i] = codeAlphabet[int(r[0])%len(codeAlphabet)]
			i++
		}
	}
	return string(b)
}

// RenewCode gives a class a new join code; the old one (and its link) stops working.
func (s *Service) RenewCode(ctx context.Context, classID int64) (string, error) {
	for range 5 {
		code := newCode()
		n, err := s.q.SetJoinCode(ctx, store.SetJoinCodeParams{ID: classID, JoinCode: &code})
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			continue // another class has it
		}
		if err != nil {
			return "", err
		}
		if n == 0 {
			return "", ErrNotFound
		}
		return code, nil
	}
	return "", errors.New("no free join code after 5 tries")
}

// CloseCode turns joining by code off.
func (s *Service) CloseCode(ctx context.Context, classID int64) error {
	n, err := s.q.SetJoinCode(ctx, store.SetJoinCodeParams{ID: classID})
	if err == nil && n == 0 {
		return ErrNotFound
	}
	return err
}

// Invite is what a student sees before joining with a code.
type Invite struct {
	ID     int64  `json:"id"`
	Name   string `json:"name"`
	Slots  []Slot `json:"slots"`
	Member bool   `json:"member"` // already in the class
}

func (s *Service) Invite(ctx context.Context, code string, userID int64) (Invite, error) {
	id, err := s.q.ClassIDByJoinCode(ctx, strings.ToUpper(strings.TrimSpace(code)))
	if errors.Is(err, pgx.ErrNoRows) {
		return Invite{}, ErrBadCode
	}
	if err != nil {
		return Invite{}, err
	}
	c, err := s.get(ctx, s.q, id)
	if err != nil {
		return Invite{}, err
	}
	member, err := s.q.IsClassMember(ctx, store.IsClassMemberParams{ClassID: id, UserID: userID})
	return Invite{ID: id, Name: c.Name, Slots: c.Slots, Member: member}, err
}

// Join puts the calling student in the class that has this code.
func (s *Service) Join(ctx context.Context, code string, userID int64) (Invite, error) {
	in, err := s.Invite(ctx, code, userID)
	if err != nil {
		return Invite{}, err
	}
	in.Member = true
	return in, s.AddMember(ctx, in.ID, userID)
}

// Students handles GET /v1/manage/students?q=&class=&page= (class: an id, or "none" for students without one).
func (h *Handler) Students(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	f := StudentFilter{Query: q.Get("q"), Page: 1}
	if p := q.Get("page"); p != "" {
		n, err := strconv.Atoi(p)
		if err != nil || n < 1 || n > 100_000 {
			httpx.Error(w, http.StatusBadRequest, "bad_request", "Số trang không hợp lệ.")
			return
		}
		f.Page = n
	}
	switch c := q.Get("class"); c {
	case "":
	case "none":
		f.Unassigned = true
	default:
		id, err := strconv.ParseInt(c, 10, 64)
		if err != nil {
			httpx.Error(w, http.StatusBadRequest, "bad_request", "Lớp không hợp lệ.")
			return
		}
		f.ClassID = &id
	}
	out, err := h.s.Students(r.Context(), f)
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, out)
}

// AddMembers handles POST /v1/manage/classes/{id}/members.
func (h *Handler) AddMembers(w http.ResponseWriter, r *http.Request) {
	id, ok := httpx.IDParam(w, r, "id")
	if !ok {
		return
	}
	var in BulkInput
	if !httpx.Decode(w, r, &in) {
		return
	}
	if n := len(in.UserIDs) + len(in.Emails); n == 0 || n > maxBulk {
		httpx.ValidationError(w, map[string]string{"students": "Chọn từ 1 đến 1000 học sinh mỗi lần."})
		return
	}
	out, err := h.s.AddMembers(r.Context(), id, in)
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, out)
}

// RenewCode handles POST /v1/manage/classes/{id}/join-code.
func (h *Handler) RenewCode(w http.ResponseWriter, r *http.Request) {
	id, ok := httpx.IDParam(w, r, "id")
	if !ok {
		return
	}
	code, err := h.s.RenewCode(r.Context(), id)
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]string{"join_code": code})
}

// CloseCode handles DELETE /v1/manage/classes/{id}/join-code.
func (h *Handler) CloseCode(w http.ResponseWriter, r *http.Request) {
	id, ok := httpx.IDParam(w, r, "id")
	if !ok {
		return
	}
	if err := h.s.CloseCode(r.Context(), id); err != nil {
		fail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) invite(w http.ResponseWriter, r *http.Request, get func(context.Context, string, int64) (Invite, error)) {
	out, err := get(r.Context(), r.PathValue("code"), principal.From(r.Context()).UserID)
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, out)
}

// Invite handles GET /v1/class-codes/{code}.
func (h *Handler) Invite(w http.ResponseWriter, r *http.Request) { h.invite(w, r, h.s.Invite) }

// Join handles POST /v1/class-codes/{code}/join.
func (h *Handler) Join(w http.ResponseWriter, r *http.Request) { h.invite(w, r, h.s.Join) }
