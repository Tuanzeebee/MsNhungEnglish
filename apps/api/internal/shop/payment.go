package shop

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5"

	"msnhung/api/internal/store"
)

// Receive stores a transfer and opens the order it pays for. One database transaction does both, so
// money is never recorded without its effect, and a repeated webhook does nothing.
func (s *Service) Receive(ctx context.Context, t Transaction) error {
	if t.TransferType != "in" || (t.AccountNumber != s.pay.Account && t.SubAccount != s.pay.Account) {
		slog.InfoContext(ctx, "sepay transfer ignored: not a payment into the shop's account", "sepay_id", t.ID)
		return nil
	}
	paid, reason := "", ""
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		paid, reason = "", ""
		q := store.New(tx)
		txID, err := q.StoreTransaction(ctx, store.StoreTransactionParams{
			SepayID: t.ID, AmountVnd: int64(t.TransferAmount), Content: clean(t.Content), Account: s.pay.Account,
			Reference: clean(t.ReferenceCode), BankTime: clean(t.TransactionDate),
		})
		if errors.Is(err, pgx.ErrNoRows) {
			reason = "repeated"
			return nil
		}
		if err != nil {
			return err
		}
		o, err := findOrder(ctx, q, OrderCodes(t.Code, t.Content))
		if errors.Is(err, pgx.ErrNoRows) {
			reason = "no_order"
			return q.SettleTransaction(ctx, store.SettleTransactionParams{ID: txID, Status: "review", Reason: reason})
		}
		if err != nil {
			return err
		}
		switch {
		case o.Status != "pending":
			reason = "order_closed"
		case o.TotalVnd != int64(t.TransferAmount):
			reason = "amount"
		default: // an order past its expiry still opens: the money is here
			if reason, err = q.OrderBlocker(ctx, o.ID); err != nil {
				return err
			}
		}
		status := "review"
		if reason == "" {
			status, paid = "matched", o.Code
			if err := markPaid(ctx, q, o, nil, ""); err != nil {
				return err
			}
		}
		return q.SettleTransaction(ctx, store.SettleTransactionParams{ID: txID, OrderID: &o.ID, Status: status, Reason: reason})
	})
	if err != nil {
		return err
	}
	slog.InfoContext(ctx, "sepay transfer received", "sepay_id", t.ID, "order", paid, "review", reason)
	if paid != "" {
		s.mailReceipt(paid)
	}
	return nil
}

// findOrder locks the first order one of the codes belongs to; pgx.ErrNoRows when there is none.
func findOrder(ctx context.Context, q *store.Queries, codes []string) (store.ExamOrder, error) {
	for _, c := range codes {
		o, err := q.GetOrder(ctx, c)
		if errors.Is(err, pgx.ErrNoRows) {
			continue
		}
		if err != nil {
			return store.ExamOrder{}, err
		}
		// The student first, like Checkout: two payments of one student are then seen one after the other.
		if err := q.LockUser(ctx, o.UserID); err != nil {
			return store.ExamOrder{}, err
		}
		return q.LockOrder(ctx, o.ID)
	}
	return store.ExamOrder{}, pgx.ErrNoRows
}

// markPaid opens a locked, pending order. staffID is set when a teacher does it by hand.
func markPaid(ctx context.Context, q *store.Queries, o store.ExamOrder, staffID *int64, note string) error {
	return q.PayOrder(ctx, store.PayOrderParams{ID: o.ID, ConfirmedBy: staffID, Note: note})
}

func (s *Service) mailReceipt(code string) {
	s.mailOrder(code, "Đã nhận thanh toán đơn "+code, func(o Order) string {
		var b strings.Builder
		fmt.Fprintf(&b, "Trung tâm đã nhận thanh toán của bạn. Đề đã mở, bạn có thể làm bài ngay.\n\nMã đơn: %s\n", o.Code)
		for _, l := range o.Lines {
			fmt.Fprintf(&b, "- %s: %s\n", l.Title, vnd(l.PriceVND))
		}
		if o.DiscountVND > 0 {
			fmt.Fprintf(&b, "Giảm giá: -%s\n", vnd(o.DiscountVND))
		}
		fmt.Fprintf(&b, "Tổng cộng: %s\n\nXem đơn và mở đề: %s/don-hang/%s\n", vnd(o.TotalVND), s.site, o.Code)
		return b.String()
	})
}

// mailOrder writes to the buyer in the background. A failed email is only logged: the order page
// shows the same thing.
func (s *Service) mailOrder(code, subject string, body func(Order) string) {
	go func() {
		s.mailing <- struct{}{}
		defer func() { <-s.mailing }()
		ctx := context.Background()
		err := func() error {
			row, err := s.q.GetOrder(ctx, code)
			if err != nil {
				return err
			}
			buyer, err := s.q.GetUserByID(ctx, row.UserID)
			if err != nil {
				return err
			}
			orders, err := s.withDetails(ctx, []store.ExamOrder{row})
			if err != nil {
				return err
			}
			return s.SendMail(buyer.Email, subject, body(orders[0]))
		}()
		if err != nil {
			slog.Warn("order email failed", "order", code, "err", err)
		}
	}()
}

// vnd writes 1250000 as "1.250.000đ".
func vnd(n int64) string {
	s := strconv.FormatInt(n, 10)
	for i := len(s) - 3; i > 0; i -= 3 {
		s = s[:i] + "." + s[i:]
	}
	return s + "đ"
}

// clean makes outside text storable: PostgreSQL refuses NUL bytes and broken UTF-8.
func clean(s string) string {
	return strings.ToValidUTF8(strings.ReplaceAll(s, "\x00", ""), "")
}
