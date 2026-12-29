package class

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"msnhung/api/internal/auth/principal"
	"msnhung/api/internal/httpx"
	"msnhung/api/internal/store"
)

var (
	ErrDuplicatePending = errors.New("a pending request for this class already exists")
	ErrAlreadyDecided   = errors.New("request already decided")
	ErrRequestNotFound  = errors.New("request not found")
	ErrNotInFromClass   = errors.New("student is not in the class they leave")
	ErrAlreadyMember    = errors.New("student is already in the target class")
	ErrVisitDate        = errors.New("visit needs a valid date")
	ErrPastVisit        = errors.New("visit date is in the past")
	ErrVisitTooFar      = errors.New("visit date is more than a year ahead")
	ErrVisitPassed      = errors.New("the visit day is over")
)

// vietnam is the center's time zone: "today" for visits is the Vietnamese calendar day.
var vietnam = time.FixedZone("ICT", 7*3600)

// Today is the current calendar day in Vietnam, as midnight UTC (how dates are stored).
func Today() time.Time { return day(time.Now()) }

func day(t time.Time) time.Time {
	t = t.In(vietnam)
	return time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, time.UTC)
}

// Request is a student's ask to visit another class for one day or to move to it.
type Request struct {
	ID            int64      `json:"id"`
	UserID        int64      `json:"user_id"`
	UserName      string     `json:"user_name"`
	FromClassID   *int64     `json:"from_class_id"`
	FromClassName string     `json:"from_class_name"`
	ToClassID     int64      `json:"to_class_id"`
	ToClassName   string     `json:"to_class_name"`
	Kind          string     `json:"kind"`       // "visit" or "transfer"
	VisitDate     *string    `json:"visit_date"` // YYYY-MM-DD, visits only
	Message       string     `json:"message"`
	Status        string     `json:"status"` // pending, approved, rejected
	Reply         string     `json:"reply"`
	CreatedAt     time.Time  `json:"created_at"`
	DecidedAt     *time.Time `json:"decided_at"`
}

type RequestInput struct {
	ToClassID   int64   `json:"to_class_id"`
	FromClassID *int64  `json:"from_class_id"`
	Kind        string  `json:"kind"`
	VisitDate   *string `json:"visit_date"`
	Message     string  `json:"message"`
}

type DirectoryEntry struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
}

func requestFromRow(r store.ListClassRequestsRow) Request {
	out := Request{
		ID: r.ID, UserID: r.UserID, UserName: r.UserName, FromClassID: r.FromClassID, ToClassID: r.ToClassID,
		ToClassName: r.ToClassName, Kind: r.Kind, Message: r.Message, Status: r.Status, Reply: r.Reply,
		CreatedAt: r.CreatedAt, DecidedAt: r.DecidedAt,
	}
	if r.FromClassName != nil {
		out.FromClassName = *r.FromClassName
	}
	if r.VisitDate != nil {
		d := r.VisitDate.Format(time.DateOnly)
		out.VisitDate = &d
	}
	return out
}

// Directory lists every class by name, for a student to pick the one to visit or move to.
func (s *Service) Directory(ctx context.Context) ([]DirectoryEntry, error) {
	rows, err := s.q.ClassDirectory(ctx)
	if err != nil {
		return nil, err
	}
	out := make([]DirectoryEntry, len(rows))
	for i, r := range rows {
		out[i] = DirectoryEntry{ID: r.ID, Name: r.Name}
	}
	return out, nil
}

func (s *Service) request(ctx context.Context, q *store.Queries, id int64) (Request, error) {
	rows, err := q.ListClassRequests(ctx, store.ListClassRequestsParams{ID: &id})
	if err != nil {
		return Request{}, err
	}
	if len(rows) == 0 {
		return Request{}, ErrRequestNotFound
	}
	return requestFromRow(rows[0]), nil
}

// CreateRequest files a pending request. The handler has already checked kind, message and from != to;
// a visit needs a date (YYYY-MM-DD) that is not before today (a Vietnamese calendar day, see Today).
func (s *Service) CreateRequest(ctx context.Context, userID int64, in RequestInput, today time.Time) (Request, error) {
	var visitDay *time.Time
	if in.Kind == "visit" {
		if in.VisitDate == nil {
			return Request{}, ErrVisitDate
		}
		d, err := time.Parse(time.DateOnly, *in.VisitDate)
		if err != nil {
			return Request{}, ErrVisitDate
		}
		if d.Before(today) {
			return Request{}, ErrPastVisit
		}
		if d.After(today.AddDate(1, 0, 0)) {
			return Request{}, ErrVisitTooFar
		}
		visitDay = &d
	}
	ok, err := s.q.ClassExists(ctx, in.ToClassID)
	if err != nil {
		return Request{}, err
	}
	if !ok {
		return Request{}, ErrNotFound
	}
	if in.FromClassID != nil {
		member, err := s.q.IsClassMember(ctx, store.IsClassMemberParams{ClassID: *in.FromClassID, UserID: userID})
		if err != nil {
			return Request{}, err
		}
		if !member {
			return Request{}, ErrNotInFromClass
		}
	}
	member, err := s.q.IsClassMember(ctx, store.IsClassMemberParams{ClassID: in.ToClassID, UserID: userID})
	if err != nil {
		return Request{}, err
	}
	if member {
		return Request{}, ErrAlreadyMember
	}
	id, err := s.q.CreateClassRequest(ctx, store.CreateClassRequestParams{
		UserID: userID, FromClassID: in.FromClassID, ToClassID: in.ToClassID, Kind: in.Kind, VisitDate: visitDay,
		Message: in.Message,
	})
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "23505" {
		return Request{}, ErrDuplicatePending
	}
	if err != nil {
		return Request{}, err
	}
	return s.request(ctx, s.q, id)
}

// MyRequests lists a student's own requests, newest first.
func (s *Service) MyRequests(ctx context.Context, userID int64) ([]Request, error) {
	return s.listRequests(ctx, store.ListClassRequestsParams{UserID: &userID})
}

// ListRequests lists requests for the staff, optionally only one status.
func (s *Service) ListRequests(ctx context.Context, status string) ([]Request, error) {
	p := store.ListClassRequestsParams{}
	if status != "" {
		p.Status = &status
	}
	return s.listRequests(ctx, p)
}

func (s *Service) listRequests(ctx context.Context, p store.ListClassRequestsParams) ([]Request, error) {
	rows, err := s.q.ListClassRequests(ctx, p)
	if err != nil {
		return nil, err
	}
	out := make([]Request, len(rows))
	for i, r := range rows {
		out[i] = requestFromRow(r)
	}
	return out, nil
}

// Decide approves or rejects a pending request. Approving a transfer moves the student in the same transaction;
// a visit whose day (before today) is over can only be rejected.
func (s *Service) Decide(ctx context.Context, id int64, approve bool, reply string, today time.Time) (Request, error) {
	var out Request
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := store.New(tx)
		r, err := q.LockClassRequest(ctx, id)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrRequestNotFound
		}
		if err != nil {
			return err
		}
		if r.Status != "pending" {
			return ErrAlreadyDecided
		}
		if approve && r.Kind == "visit" && r.VisitDate != nil && r.VisitDate.Before(today) {
			return ErrVisitPassed
		}
		status := "rejected"
		if approve {
			status = "approved"
			if r.Kind == "transfer" {
				if err := q.AddClassMember(ctx, store.AddClassMemberParams{ClassID: r.ToClassID, UserID: r.UserID}); err != nil {
					return err
				}
				if r.FromClassID != nil {
					err := q.RemoveClassMember(ctx, store.RemoveClassMemberParams{ClassID: *r.FromClassID, UserID: r.UserID})
					if err != nil {
						return err
					}
				}
			}
		}
		if err := q.DecideClassRequest(ctx, store.DecideClassRequestParams{ID: id, Status: status, Reply: reply}); err != nil {
			return err
		}
		out, err = s.request(ctx, q, id)
		return err
	})
	return out, err
}

func failRequest(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, ErrRequestNotFound):
		httpx.Error(w, http.StatusNotFound, "not_found", "Không tìm thấy yêu cầu.")
	case errors.Is(err, ErrNotFound):
		httpx.ValidationError(w, map[string]string{"to_class_id": "Không tìm thấy lớp muốn vào."})
	case errors.Is(err, ErrNotInFromClass):
		httpx.ValidationError(w, map[string]string{"from_class_id": "Bạn không học lớp này."})
	case errors.Is(err, ErrAlreadyMember):
		httpx.ValidationError(w, map[string]string{"to_class_id": "Bạn đã ở lớp này rồi."})
	case errors.Is(err, ErrVisitDate):
		httpx.ValidationError(w, map[string]string{"visit_date": "Chọn ngày muốn học ghép."})
	case errors.Is(err, ErrPastVisit):
		httpx.ValidationError(w, map[string]string{"visit_date": "Ngày học ghép không được ở quá khứ."})
	case errors.Is(err, ErrVisitTooFar):
		httpx.ValidationError(w, map[string]string{"visit_date": "Chọn ngày trong vòng một năm tới."})
	case errors.Is(err, ErrVisitPassed):
		httpx.ValidationError(w, map[string]string{"visit_date": "Ngày học ghép đã qua, chỉ còn từ chối được."})
	case errors.Is(err, ErrDuplicatePending):
		httpx.Error(w, http.StatusConflict, "conflict", "Bạn đã gửi yêu cầu vào lớp này, cô chưa trả lời.")
	case errors.Is(err, ErrAlreadyDecided):
		httpx.Error(w, http.StatusConflict, "conflict", "Yêu cầu này đã được xử lý.")
	default:
		httpx.Internal(w, r, err)
	}
}

// Directory handles GET /v1/class-directory.
func (h *Handler) Directory(w http.ResponseWriter, r *http.Request) {
	out, err := h.s.Directory(r.Context())
	if err != nil {
		httpx.Internal(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, out)
}

// MyRequests handles GET /v1/me/class-requests.
func (h *Handler) MyRequests(w http.ResponseWriter, r *http.Request) {
	out, err := h.s.MyRequests(r.Context(), principal.From(r.Context()).UserID)
	if err != nil {
		httpx.Internal(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, out)
}

func checkText(field, text string) (string, map[string]string) {
	text = strings.TrimSpace(text)
	if utf8.RuneCountInString(text) > 1000 {
		return "", map[string]string{field: "Tối đa 1000 ký tự."}
	}
	return text, nil
}

// CreateRequest handles POST /v1/me/class-requests. Only students ask; the staff manage classes directly.
func (h *Handler) CreateRequest(w http.ResponseWriter, r *http.Request) {
	p := principal.From(r.Context())
	if p.Role != "student" {
		httpx.Error(w, http.StatusForbidden, "forbidden", "Chỉ tài khoản học sinh gửi được yêu cầu.")
		return
	}
	var in RequestInput
	if !httpx.Decode(w, r, &in) {
		return
	}
	problems := map[string]string{}
	switch in.Kind {
	case "transfer":
		in.VisitDate = nil
	case "visit":
	default:
		problems["kind"] = "Chọn học ghép 1 buổi hoặc chuyển hẳn."
	}
	if in.FromClassID != nil && *in.FromClassID == in.ToClassID {
		problems["to_class_id"] = "Lớp muốn vào phải khác lớp đang học."
	}
	msg, bad := checkText("message", in.Message)
	for k, v := range bad {
		problems[k] = v
	}
	if len(problems) > 0 {
		httpx.ValidationError(w, problems)
		return
	}
	in.Message = msg
	out, err := h.s.CreateRequest(r.Context(), p.UserID, in, Today())
	if err != nil {
		failRequest(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, out)
}

// ListRequests handles GET /v1/manage/class-requests?status=.
func (h *Handler) ListRequests(w http.ResponseWriter, r *http.Request) {
	status := r.URL.Query().Get("status")
	switch status {
	case "", "pending", "approved", "rejected", "decided": // decided = approved or rejected
	default:
		httpx.ValidationError(w, map[string]string{"status": "Trạng thái không hợp lệ."})
		return
	}
	out, err := h.s.ListRequests(r.Context(), status)
	if err != nil {
		httpx.Internal(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, out)
}

func (h *Handler) decide(w http.ResponseWriter, r *http.Request, approve bool) {
	id, ok := httpx.IDParam(w, r, "id")
	if !ok {
		return
	}
	var in struct {
		Reply string `json:"reply"`
	}
	if !httpx.Decode(w, r, &in) {
		return
	}
	reply, bad := checkText("reply", in.Reply)
	if bad != nil {
		httpx.ValidationError(w, bad)
		return
	}
	out, err := h.s.Decide(r.Context(), id, approve, reply, Today())
	if err != nil {
		failRequest(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, out)
}

// Approve handles POST /v1/manage/class-requests/{id}/approve.
func (h *Handler) Approve(w http.ResponseWriter, r *http.Request) { h.decide(w, r, true) }

// Reject handles POST /v1/manage/class-requests/{id}/reject.
func (h *Handler) Reject(w http.ResponseWriter, r *http.Request) { h.decide(w, r, false) }
