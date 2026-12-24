package shop

import (
	"context"
	"errors"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"msnhung/api/internal/config"
	"msnhung/api/internal/mailer"
	"msnhung/api/internal/store"
)

const maxCart = 50

var (
	ErrNotFound    = errors.New("order not found")
	ErrUnavailable = errors.New("payment is not configured")
)

// CartError is a field → Vietnamese message map: the cart cannot be ordered as it is.
type CartError map[string]string

func (CartError) Error() string { return "invalid cart" }

type Service struct {
	pool *pgxpool.Pool
	q    *store.Queries
	pay  config.SePay
	site string

	// SendMail delivers receipts; tests replace it.
	SendMail func(to, subject, body string) error
	mailing  chan struct{} // caps emails in flight
}

func NewService(pool *pgxpool.Pool, cfg config.Config) *Service {
	return &Service{
		pool: pool, q: store.New(pool), pay: cfg.SePay, site: cfg.SiteURL,
		SendMail: func(to, subject, body string) error { return mailer.Send(cfg.SMTP, to, subject, body) },
		mailing:  make(chan struct{}, 4),
	}
}

// Cart is all a client may say about an order. Prices are never part of it.
type Cart struct {
	ExamIDs   []int64 `json:"exam_ids"`
	BundleIDs []int64 `json:"bundle_ids"`
	Coupon    string  `json:"coupon"`
}

type ShopExam struct {
	ID            int64  `json:"id"`
	Title         string `json:"title"`
	Skill         string `json:"skill"`
	Level         string `json:"level"`
	Minutes       int32  `json:"minutes"`
	Cover         string `json:"cover"`
	QuestionCount int32  `json:"question_count"`
	PriceVND      int64  `json:"price_vnd"`
	SaleBlurb     string `json:"sale_blurb"`
	HasPDF        bool   `json:"has_pdf"`
}

// Window is what visitors see.
type Window struct {
	Enabled bool       `json:"enabled"` // payments are configured
	Exams   []ShopExam `json:"exams"`
}

type Purchase struct {
	ID            int64  `json:"id"`
	Title         string `json:"title"`
	Skill         string `json:"skill"`
	Level         string `json:"level"`
	Minutes       int32  `json:"minutes"`
	Cover         string `json:"cover"`
	QuestionCount int32  `json:"question_count"`
	HasPDF        bool   `json:"has_pdf"`
	HasAudio      bool   `json:"has_audio"`
}

type ExamRef struct {
	ID    int64  `json:"id"`
	Title string `json:"title"`
}

// Line is one item of a quote or an order.
type Line struct {
	Kind     string `json:"kind"` // exam, bundle
	ID       int64  `json:"id"`
	Title    string `json:"title"`
	PriceVND int64  `json:"price_vnd"`
}

// Dropped is a cart item that cannot be bought, and why.
type Dropped struct {
	Kind   string `json:"kind"`
	ID     int64  `json:"id"`
	Reason string `json:"reason"`
}

type Quote struct {
	Lines       []Line    `json:"lines"`
	Dropped     []Dropped `json:"dropped"`
	SubtotalVND int64     `json:"subtotal_vnd"`
	DiscountVND int64     `json:"discount_vnd"`
	TotalVND    int64     `json:"total_vnd"`

	opens []int64 // the exams an order for this gives access to, sorted
}

type Payment struct {
	QRURL       string `json:"qr_url"`
	Bank        string `json:"bank"`
	Account     string `json:"account"`
	AccountName string `json:"account_name"`
	AmountVND   int64  `json:"amount_vnd"`
	Content     string `json:"content"`
}

type Order struct {
	Code        string     `json:"code"`
	Status      string     `json:"status"`  // pending, paid, refunded
	Expired     bool       `json:"expired"` // pending, and no longer waiting for the money
	SubtotalVND int64      `json:"subtotal_vnd"`
	DiscountVND int64      `json:"discount_vnd"`
	TotalVND    int64      `json:"total_vnd"`
	Lines       []Line     `json:"lines"`
	Exams       []ExamRef  `json:"exams"`
	CreatedAt   time.Time  `json:"created_at"`
	ExpiresAt   time.Time  `json:"expires_at"`
	PaidAt      *time.Time `json:"paid_at"`
	Payment     *Payment   `json:"payment"` // how to pay, while the order waits for the money
}

func (s *Service) Window(ctx context.Context) (Window, error) {
	rows, err := s.q.ListShopExams(ctx)
	if err != nil {
		return Window{}, err
	}
	w := Window{Enabled: s.pay.Enabled(), Exams: make([]ShopExam, 0, len(rows))}
	for _, r := range rows {
		w.Exams = append(w.Exams, ShopExam{
			ID: r.ID, Title: r.Title, Skill: r.Skill, Level: r.Level, Minutes: r.Minutes, Cover: r.Cover,
			QuestionCount: r.QuestionCount, PriceVND: r.PriceVnd, SaleBlurb: r.SaleBlurb, HasPDF: r.HasPdf,
		})
	}
	return w, nil
}

func (s *Service) Purchases(ctx context.Context, userID int64) ([]Purchase, error) {
	rows, err := s.q.ListPurchases(ctx, userID)
	if err != nil {
		return nil, err
	}
	out := make([]Purchase, 0, len(rows))
	for _, r := range rows {
		out = append(out, Purchase{
			ID: r.ID, Title: r.Title, Skill: r.Skill, Level: r.Level, Minutes: r.Minutes, Cover: r.Cover,
			QuestionCount: r.QuestionCount, HasPDF: r.HasPdf, HasAudio: r.HasAudio,
		})
	}
	return out, nil
}

// Quote prices a cart, leaving out (and naming) what cannot be bought.
func (s *Service) Quote(ctx context.Context, userID int64, c Cart) (Quote, error) {
	return s.quote(ctx, s.q, userID, c)
}

func (s *Service) quote(ctx context.Context, q *store.Queries, userID int64, c Cart) (Quote, error) {
	if len(c.ExamIDs)+len(c.BundleIDs) > maxCart {
		return Quote{}, CartError{"cart": "Giỏ hàng tối đa 50 món."}
	}
	owned, err := q.OwnedExamIDs(ctx, userID)
	if err != nil {
		return Quote{}, err
	}
	rows, err := q.ExamsForCart(ctx, nonNil(c.ExamIDs))
	if err != nil {
		return Quote{}, err
	}
	exams := make(map[int64]store.ExamsForCartRow, len(rows))
	for _, r := range rows {
		exams[r.ID] = r
	}

	out := Quote{Lines: []Line{}, Dropped: []Dropped{}}
	for _, id := range unique(c.ExamIDs) {
		e, ok := exams[id]
		drop := func(reason string) { out.Dropped = append(out.Dropped, Dropped{"exam", id, reason}) }
		switch {
		case !ok || !e.OnSale: // no title: it may be a draft the student must not hear of
			drop("Có đề không còn bán, đã bỏ khỏi giỏ.")
		case slices.Contains(owned, id):
			drop("Bạn đã mua “" + e.Title + "”.")
		default:
			out.Lines = append(out.Lines, Line{"exam", id, e.Title, e.PriceVnd})
			out.opens = append(out.opens, id)
		}
	}
	prices := make([]int64, 0, len(out.Lines))
	for _, l := range out.Lines {
		prices = append(prices, l.PriceVND)
	}
	out.SubtotalVND, out.DiscountVND, out.TotalVND = Total(prices, Discount{})
	slices.Sort(out.opens)
	return out, nil
}

// Checkout turns a cart into an order. The same cart gives the same waiting order; another cart ends
// the wait for the previous one, so a student has at most one order to pay.
func (s *Service) Checkout(ctx context.Context, userID int64, c Cart) (Order, error) {
	var code string
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := store.New(tx)
		if err := q.LockUser(ctx, userID); err != nil {
			return err
		}
		quote, err := s.quote(ctx, q, userID, c)
		if err != nil {
			return err
		}
		if err := quote.problem(); err != nil {
			return err
		}
		if quote.TotalVND > 0 && !s.pay.Enabled() {
			return ErrUnavailable
		}
		live, err := q.LiveOrder(ctx, userID)
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
		if err == nil {
			same, err := sameOrder(ctx, q, live, quote)
			if err != nil {
				return err
			}
			if same {
				code = live.Code
				return nil
			}
		}
		if err := q.ExpireOrders(ctx, userID); err != nil {
			return err
		}
		o, err := createOrder(ctx, q, userID, quote)
		code = o.Code
		return err
	})
	if err != nil {
		return Order{}, err
	}
	return s.Order(ctx, userID, code)
}

// problem says why the cart cannot be ordered, or nil.
func (q Quote) problem() error {
	if len(q.Dropped) > 0 {
		reasons := make([]string, 0, len(q.Dropped))
		for _, d := range q.Dropped {
			reasons = append(reasons, d.Reason)
		}
		return CartError{"cart": strings.Join(unique(reasons), " ")}
	}
	if len(q.Lines) == 0 {
		return CartError{"cart": "Giỏ hàng đang trống."}
	}
	return nil
}

func createOrder(ctx context.Context, q *store.Queries, userID int64, quote Quote) (store.ExamOrder, error) {
	code, err := NewOrderCode()
	if err != nil {
		return store.ExamOrder{}, err
	}
	o, err := q.CreateOrder(ctx, store.CreateOrderParams{
		Code: code, UserID: userID, SubtotalVnd: quote.SubtotalVND, DiscountVnd: quote.DiscountVND, TotalVnd: quote.TotalVND,
	})
	if err != nil {
		return store.ExamOrder{}, err
	}
	for i, l := range quote.Lines {
		p := store.CreateOrderLineParams{OrderID: o.ID, Position: int32(i + 1), Title: l.Title, PriceVnd: l.PriceVND}
		if l.Kind == "exam" {
			p.ExamID = &l.ID
		} else {
			p.BundleID = &l.ID
		}
		if err := q.CreateOrderLine(ctx, p); err != nil {
			return store.ExamOrder{}, err
		}
	}
	return o, q.AddOrderExams(ctx, store.AddOrderExamsParams{OrderID: o.ID, ExamIds: quote.opens})
}

// sameOrder: the waiting order is for exactly this quote, prices included.
func sameOrder(ctx context.Context, q *store.Queries, o store.ExamOrder, quote Quote) (bool, error) {
	if o.TotalVnd != quote.TotalVND || o.SubtotalVnd != quote.SubtotalVND {
		return false, nil
	}
	rows, err := q.OrderLines(ctx, []int64{o.ID})
	if err != nil {
		return false, err
	}
	exams, err := q.OrderExams(ctx, []int64{o.ID})
	if err != nil {
		return false, err
	}
	opens := make([]int64, 0, len(exams))
	for _, e := range exams {
		opens = append(opens, e.ExamID)
	}
	key := func(l Line) string {
		return l.Kind + strconv.FormatInt(l.ID, 10) + ":" + strconv.FormatInt(l.PriceVND, 10)
	}
	var have, want []string
	for _, r := range rows {
		have = append(have, key(toLine(r)))
	}
	for _, l := range quote.Lines {
		want = append(want, key(l))
	}
	slices.Sort(have)
	slices.Sort(want)
	return slices.Equal(have, want) && slices.Equal(opens, quote.opens), nil
}

// Order returns one of the caller's own orders.
func (s *Service) Order(ctx context.Context, userID int64, code string) (Order, error) {
	o, err := s.q.GetOrder(ctx, code)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && o.UserID != userID) {
		return Order{}, ErrNotFound
	}
	if err != nil {
		return Order{}, err
	}
	out, err := s.withDetails(ctx, []store.ExamOrder{o})
	if err != nil {
		return Order{}, err
	}
	return out[0], nil
}

// Orders lists the caller's orders, newest first.
func (s *Service) Orders(ctx context.Context, userID int64) ([]Order, error) {
	rows, err := s.q.ListUserOrders(ctx, userID)
	if err != nil {
		return nil, err
	}
	return s.withDetails(ctx, rows)
}

func (s *Service) withDetails(ctx context.Context, rows []store.ExamOrder) ([]Order, error) {
	ids := make([]int64, 0, len(rows))
	for _, o := range rows {
		ids = append(ids, o.ID)
	}
	lines, err := s.q.OrderLines(ctx, ids)
	if err != nil {
		return nil, err
	}
	exams, err := s.q.OrderExams(ctx, ids)
	if err != nil {
		return nil, err
	}
	out := make([]Order, 0, len(rows))
	for _, o := range rows {
		x := Order{
			Code: o.Code, Status: o.Status, Expired: o.Status == "pending" && !o.ExpiresAt.After(time.Now()),
			SubtotalVND: o.SubtotalVnd, DiscountVND: o.DiscountVnd, TotalVND: o.TotalVnd,
			Lines: []Line{}, Exams: []ExamRef{}, CreatedAt: o.CreatedAt, ExpiresAt: o.ExpiresAt, PaidAt: o.PaidAt,
		}
		for _, l := range lines {
			if l.OrderID == o.ID {
				x.Lines = append(x.Lines, toLine(l))
			}
		}
		for _, e := range exams {
			if e.OrderID == o.ID {
				x.Exams = append(x.Exams, ExamRef{e.ExamID, e.Title})
			}
		}
		if o.Status == "pending" && !x.Expired && s.pay.Enabled() {
			x.Payment = s.payment(o)
		}
		out = append(out, x)
	}
	return out, nil
}

// payment is the bank transfer an order waits for. The QR carries the order code and nothing about the student.
func (s *Service) payment(o store.ExamOrder) *Payment {
	content := strings.TrimSpace(s.pay.ContentPrefix + " " + o.Code)
	qr := url.Values{"acc": {s.pay.Account}, "bank": {s.pay.Bank}, "amount": {strconv.FormatInt(o.TotalVnd, 10)}, "des": {content}}
	return &Payment{
		QRURL: "https://vietqr.app/img?" + qr.Encode(), Bank: s.pay.Bank, Account: s.pay.Account, AccountName: s.pay.AccountName,
		AmountVND: o.TotalVnd, Content: content,
	}
}

func toLine(l store.ExamOrderLine) Line {
	if l.ExamID != nil {
		return Line{"exam", *l.ExamID, l.Title, l.PriceVnd}
	}
	return Line{"bundle", *l.BundleID, l.Title, l.PriceVnd}
}

// unique keeps the first of each value, in order.
func unique[T comparable](in []T) []T {
	seen := make(map[T]bool, len(in))
	out := make([]T, 0, len(in))
	for _, v := range in {
		if !seen[v] {
			seen[v] = true
			out = append(out, v)
		}
	}
	return out
}

func nonNil(ids []int64) []int64 {
	if ids == nil {
		return []int64{}
	}
	return ids
}
