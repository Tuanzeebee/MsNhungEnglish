package shop

import (
	"context"
	"errors"
	"net/http"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"msnhung/api/internal/httpx"
	"msnhung/api/internal/store"
)

// What staff do by hand. Every change needs a note and records who made it.

const maxNote = 500

// ErrState: the order or transfer is no longer in the state the action needs.
var ErrState = errors.New("already handled")

type StaffOrder struct {
	Order
	BuyerName   string     `json:"buyer_name"`
	BuyerEmail  string     `json:"buyer_email"`
	RefundedAt  *time.Time `json:"refunded_at"`
	ConfirmedBy *string    `json:"confirmed_by"` // the last teacher who changed it by hand
	Note        string     `json:"note"`
}

type BankTransaction struct {
	ID         int64     `json:"id"`
	AmountVND  int64     `json:"amount_vnd"`
	Content    string    `json:"content"`
	Reference  string    `json:"reference"`
	BankTime   string    `json:"bank_time"`
	ReceivedAt time.Time `json:"received_at"`
	Status     string    `json:"status"` // matched, review, resolved
	Reason     string    `json:"reason"` // no_order, amount, order_closed, already_owned, exam_deleted
	OrderCode  *string   `json:"order_code"`
	ResolvedBy *string   `json:"resolved_by"`
	Note       string    `json:"note"`
}

type noteInput struct {
	Note string `json:"note"`
}

type resolveInput struct {
	OrderCode string `json:"order_code"`
	Note      string `json:"note"`
}

func checkNote(note string) (string, error) {
	note = strings.TrimSpace(note)
	if n := utf8.RuneCountInString(note); n == 0 || n > maxNote {
		return "", CartError{"note": "Ghi chú là bắt buộc, tối đa 500 ký tự."}
	}
	return note, nil
}

func (s *Service) AllOrders(ctx context.Context, status, search string) ([]StaffOrder, error) {
	if !slices.Contains([]string{"", "pending", "paid", "refunded"}, status) {
		return nil, CartError{"status": "Trạng thái không hợp lệ."}
	}
	rows, err := s.q.ListAllOrders(ctx, store.ListAllOrdersParams{Status: status, Q: strings.TrimSpace(search)})
	if err != nil {
		return nil, err
	}
	plain := make([]store.ExamOrder, 0, len(rows))
	for _, r := range rows {
		plain = append(plain, r.ExamOrder)
	}
	orders, err := s.withDetails(ctx, plain)
	if err != nil {
		return nil, err
	}
	out := make([]StaffOrder, 0, len(rows))
	for i, r := range rows {
		out = append(out, StaffOrder{
			Order: orders[i], BuyerName: r.BuyerName, BuyerEmail: r.BuyerEmail,
			RefundedAt: r.ExamOrder.RefundedAt, ConfirmedBy: r.StaffName, Note: r.ExamOrder.Note,
		})
	}
	return out, nil
}

// Confirm opens an order whose payment never reached us through the webhook.
func (s *Service) Confirm(ctx context.Context, staffID int64, code, note string) (StaffOrder, error) {
	err := s.changeOrder(ctx, code, "pending", note, func(q *store.Queries, o store.ExamOrder, note string) error {
		return markPaid(ctx, q, o, &staffID, note)
	})
	if err != nil {
		return StaffOrder{}, err
	}
	s.mailReceipt(code)
	return s.staffOrder(ctx, code)
}

// Refund closes an order after the teacher sent the money back. The website never moves money itself.
func (s *Service) Refund(ctx context.Context, staffID int64, code, note string) (StaffOrder, error) {
	err := s.changeOrder(ctx, code, "paid", note, func(q *store.Queries, o store.ExamOrder, note string) error {
		return q.RefundOrder(ctx, store.RefundOrderParams{ID: o.ID, StaffID: staffID, Note: note})
	})
	if err != nil {
		return StaffOrder{}, err
	}
	s.mailOrder(code, "Đã hoàn tiền đơn "+code, func(o Order) string {
		return "Trung tâm đã hoàn tiền đơn " + o.Code + " (" + vnd(o.TotalVND) + "). Các đề trong đơn đã được khóa lại.\n\n" +
			"Nếu bạn chưa nhận được tiền, vui lòng trả lời kèm mã đơn này.\n"
	})
	return s.staffOrder(ctx, code)
}

func (s *Service) changeOrder(ctx context.Context, code, from, note string, change func(*store.Queries, store.ExamOrder, string) error) error {
	note, err := checkNote(note)
	if err != nil {
		return err
	}
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := store.New(tx)
		o, err := findOrder(ctx, q, []string{code})
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		if err != nil {
			return err
		}
		if o.Status != from {
			return ErrState
		}
		return change(q, o, note)
	})
}

func (s *Service) staffOrder(ctx context.Context, code string) (StaffOrder, error) {
	found, err := s.AllOrders(ctx, "", code)
	if err != nil {
		return StaffOrder{}, err
	}
	if len(found) == 0 {
		return StaffOrder{}, ErrNotFound
	}
	return found[0], nil
}

func (s *Service) Transactions(ctx context.Context, status string) ([]BankTransaction, error) {
	if !slices.Contains([]string{"", "matched", "review", "resolved"}, status) {
		return nil, CartError{"status": "Trạng thái không hợp lệ."}
	}
	rows, err := s.q.ListTransactions(ctx, status)
	if err != nil {
		return nil, err
	}
	out := make([]BankTransaction, 0, len(rows))
	for _, r := range rows {
		out = append(out, BankTransaction{
			ID: r.ID, AmountVND: r.AmountVnd, Content: r.Content, Reference: r.Reference, BankTime: r.BankTime, ReceivedAt: r.ReceivedAt,
			Status: r.Status, Reason: r.Reason, OrderCode: r.OrderCode, ResolvedBy: r.StaffName, Note: r.Note,
		})
	}
	return out, nil
}

// Resolve settles a transfer that matched nothing: with an order code it opens that order, without
// one it only records what the teacher did (sent the money back, a private transfer…).
func (s *Service) Resolve(ctx context.Context, staffID, id int64, in resolveInput) error {
	note, err := checkNote(in.Note)
	if err != nil {
		return err
	}
	code := strings.ToUpper(strings.TrimSpace(in.OrderCode))
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := store.New(tx)
		t, err := q.LockTransaction(ctx, id)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		if err != nil {
			return err
		}
		if t.Status != "review" {
			return ErrState
		}
		p := store.ResolveTransactionParams{ID: id, StaffID: &staffID, Note: note}
		if code != "" {
			o, err := findOrder(ctx, q, []string{code})
			if errors.Is(err, pgx.ErrNoRows) {
				return CartError{"order_code": "Không có đơn nào mang mã này."}
			}
			if err != nil {
				return err
			}
			if o.Status != "pending" {
				return ErrState
			}
			if err := markPaid(ctx, q, o, &staffID, note); err != nil {
				return err
			}
			p.OrderID = &o.ID
		}
		return q.ResolveTransaction(ctx, p)
	})
	if err == nil && code != "" {
		s.mailReceipt(code)
	}
	return err
}

// AllOrders handles GET /v1/manage/orders.
func (h *Handler) AllOrders(w http.ResponseWriter, r *http.Request) {
	respond(w, r, http.StatusOK)(h.svc.AllOrders(r.Context(), r.URL.Query().Get("status"), r.URL.Query().Get("q")))
}

// Confirm handles POST /v1/manage/orders/{code}/confirm.
func (h *Handler) Confirm(w http.ResponseWriter, r *http.Request) {
	var in noteInput
	if httpx.Decode(w, r, &in) {
		respond(w, r, http.StatusOK)(h.svc.Confirm(r.Context(), caller(r), chi.URLParam(r, "code"), in.Note))
	}
}

// Refund handles POST /v1/manage/orders/{code}/refund.
func (h *Handler) Refund(w http.ResponseWriter, r *http.Request) {
	var in noteInput
	if httpx.Decode(w, r, &in) {
		respond(w, r, http.StatusOK)(h.svc.Refund(r.Context(), caller(r), chi.URLParam(r, "code"), in.Note))
	}
}

// Transactions handles GET /v1/manage/bank-transactions.
func (h *Handler) Transactions(w http.ResponseWriter, r *http.Request) {
	respond(w, r, http.StatusOK)(h.svc.Transactions(r.Context(), r.URL.Query().Get("status")))
}

// Resolve handles POST /v1/manage/bank-transactions/{id}/resolve.
func (h *Handler) Resolve(w http.ResponseWriter, r *http.Request) {
	id, ok := httpx.IDParam(w, r, "id")
	if !ok {
		return
	}
	var in resolveInput
	if httpx.Decode(w, r, &in) {
		err := h.svc.Resolve(r.Context(), caller(r), id, in)
		respond(w, r, http.StatusOK)(map[string]bool{"success": true}, err)
	}
}
