package app

import (
	"fmt"
	"net/url"
	"slices"
	"strings"
	"testing"

	"msnhung/api/internal/config"
)

const sepaySecret = "test-webhook-secret"

func withSePay(c *config.Config) {
	c.SePay = config.SePay{Secret: sepaySecret, Account: "0123456789", Bank: "MBBank", AccountName: "NGUYEN VAN A"}
	c.SiteURL = "http://site.test"
}

type orderJSON struct {
	Code        string `json:"code"`
	Status      string `json:"status"`
	Expired     bool   `json:"expired"`
	SubtotalVND int64  `json:"subtotal_vnd"`
	DiscountVND int64  `json:"discount_vnd"`
	TotalVND    int64  `json:"total_vnd"`
	Note        string `json:"note"`
	Lines       []struct {
		Title    string `json:"title"`
		PriceVND int64  `json:"price_vnd"`
	} `json:"lines"`
	Exams []struct {
		ID int64 `json:"id"`
	} `json:"exams"`
	Payment *struct {
		QRURL   string `json:"qr_url"`
		Account string `json:"account"`
		Amount  int64  `json:"amount_vnd"`
		Content string `json:"content"`
	} `json:"payment"`
}

func cart(examIDs ...int64) map[string]any { return map[string]any{"exam_ids": examIDs} }

func checkout(c *client, body map[string]any) orderJSON {
	c.t.Helper()
	var o orderJSON
	c.json("POST", "/v1/orders", body, 201, &o)
	return o
}

func TestCheckout(t *testing.T) {
	a, srv := setup(t, withSePay)
	useFakeFiles(a)
	teacher := teacherClient(t, a, srv.URL)
	visitor := newClient(t, srv.URL, false)
	n := 0
	student := func() *client {
		n++
		return registerStudent(t, srv.URL, fmt.Sprintf("hs%d@example.com", n), "Học sinh")
	}
	one := createExam(teacher, saleExam("[Dữ liệu mẫu] Đề 1", 50000))
	two := createExam(teacher, saleExam("[Dữ liệu mẫu] Đề 2", 30000))
	free := createExam(teacher, saleExam("[Dữ liệu mẫu] Miễn phí", 0))
	draftBody := saleExam("[Dữ liệu mẫu] Nháp", 40000)
	draftBody["published"] = false
	draft := createExam(teacher, draftBody)

	// The shop window: only what is on sale, and nothing of its content.
	var window struct {
		Enabled bool `json:"enabled"`
		Exams   []struct {
			ID       int64 `json:"id"`
			PriceVND int64 `json:"price_vnd"`
			HasPDF   bool  `json:"has_pdf"`
		} `json:"exams"`
	}
	visitor.json("GET", "/v1/shop", nil, 200, &window)
	if !window.Enabled || len(window.Exams) != 2 || !window.Exams[0].HasPDF {
		t.Fatalf("shop = %+v", window)
	}
	_, raw := visitor.do("GET", "/v1/shop", nil)
	for _, leak := range []string{"audio_url", "pdf_url", "sections", "files.test"} {
		if strings.Contains(string(raw), leak) {
			t.Errorf("the shop leaks %s", leak)
		}
	}

	// The server sets the price, and a repeated id counts once.
	s1 := student()
	o := checkout(s1, cart(one.ID, two.ID, one.ID))
	if o.TotalVND != 80000 || len(o.Lines) != 2 || len(o.Exams) != 2 || o.Status != "pending" || o.Payment == nil {
		t.Fatalf("order = %+v", o)
	}
	qr, err := url.Parse(o.Payment.QRURL)
	if err != nil || qr.Host != "vietqr.app" {
		t.Fatalf("qr = %s", o.Payment.QRURL)
	}
	if q := qr.Query(); q.Get("acc") != "0123456789" || q.Get("bank") != "MBBank" || q.Get("amount") != "80000" || q.Get("des") != o.Code || o.Payment.Content != o.Code {
		t.Errorf("qr = %v, content = %s", q, o.Payment.Content)
	}
	for _, extra := range []string{"price_vnd", "total_vnd", "status"} {
		b := cart(one.ID)
		b[extra] = 1
		if s, _ := s1.do("POST", "/v1/orders", b); s != 400 {
			t.Errorf("sending %s = %d, want 400", extra, s)
		}
	}

	// Same cart: same order. Another cart: a new order, the old one stops waiting.
	if again := checkout(s1, cart(two.ID, one.ID)); again.Code != o.Code {
		t.Errorf("same cart gave %s, want %s", again.Code, o.Code)
	}
	next := checkout(s1, cart(one.ID))
	var old orderJSON
	s1.json("GET", "/v1/orders/"+o.Code, nil, 200, &old)
	if next.Code == o.Code || !old.Expired || old.Payment != nil {
		t.Errorf("after changing the cart: new %s, old %+v", next.Code, old)
	}

	// A price change does not touch an existing order; ordering again uses the new price.
	body := saleExam("[Dữ liệu mẫu] Đề 1", 70000)
	teacher.json("PUT", fmt.Sprintf("/v1/exams/%d", one.ID), body, 200, nil)
	var kept orderJSON
	s1.json("GET", "/v1/orders/"+next.Code, nil, 200, &kept)
	if kept.TotalVND != 50000 || kept.Payment.Amount != 50000 {
		t.Errorf("order after the price change = %+v", kept)
	}
	if o := checkout(s1, cart(one.ID)); o.TotalVND != 70000 || o.Code == next.Code {
		t.Errorf("order at the new price = %+v", o)
	}

	// What cannot be bought.
	s2 := student()
	grantOrder(t, a, "hs2@example.com", "MNBBBBBBBB", "paid", one.ID)
	for name, ids := range map[string][]int64{"empty": {}, "free": {free.ID}, "draft": {draft.ID}, "unknown": {999999}, "owned": {one.ID}, "owned and new": {one.ID, two.ID}} {
		if s, b := s2.do("POST", "/v1/orders", cart(ids...)); s != 422 {
			t.Errorf("%s = %d %s, want 422", name, s, b)
		}
	}
	// The quote says which items to drop and prices the rest.
	var quote struct {
		TotalVND int64 `json:"total_vnd"`
		Lines    []any `json:"lines"`
		Dropped  []struct {
			Kind   string `json:"kind"`
			ID     int64  `json:"id"`
			Reason string `json:"reason"`
		} `json:"dropped"`
	}
	s2.json("POST", "/v1/shop/quote", cart(one.ID, two.ID, draft.ID), 200, &quote)
	if quote.TotalVND != 30000 || len(quote.Lines) != 1 || len(quote.Dropped) != 2 || quote.Dropped[0].ID != one.ID {
		t.Errorf("quote = %+v", quote)
	}

	// Orders are private.
	for _, c := range []*client{s2, teacher} {
		wantStatus(t, c, "GET", "/v1/orders/"+next.Code, 404)
	}
	wantStatus(t, visitor, "GET", "/v1/orders/"+next.Code, 401)
	for _, p := range []string{"/v1/orders", "/v1/shop/quote"} {
		if s, _ := visitor.do("POST", p, cart(one.ID)); s != 401 {
			t.Errorf("visitor POST %s = %d", p, s)
		}
	}
	var mine []orderJSON
	s1.json("GET", "/v1/me/orders", nil, 200, &mine)
	if len(mine) != 3 || mine[0].TotalVND != 70000 {
		t.Errorf("my orders = %+v", mine)
	}
	var bought []struct {
		ID       int64 `json:"id"`
		HasPDF   bool  `json:"has_pdf"`
		HasAudio bool  `json:"has_audio"`
	}
	s2.json("GET", "/v1/me/purchases", nil, 200, &bought)
	if len(bought) != 1 || bought[0].ID != one.ID || !bought[0].HasPDF || !bought[0].HasAudio {
		t.Errorf("purchases = %+v", bought)
	}
	s1.json("GET", "/v1/me/purchases", nil, 200, &bought)
	if len(bought) != 0 {
		t.Errorf("an unpaid order gives nothing, got %+v", bought)
	}

	s3 := student()
	var statuses []int
	for range 11 {
		s, _ := s3.do("POST", "/v1/orders", cart(two.ID))
		statuses = append(statuses, s)
	}
	if statuses[9] != 201 || statuses[10] != 429 {
		t.Errorf("11 orders in a minute = %v", statuses)
	}
}

func TestCheckoutTwiceAtOnce(t *testing.T) {
	a, srv := setup(t, withSePay)
	useFakeFiles(a)
	teacher := teacherClient(t, a, srv.URL)
	e := createExam(teacher, saleExam("[Dữ liệu mẫu] Đề 1", 50000))
	s := registerStudent(t, srv.URL, "a@example.com", "Bạn A")
	codes := make(chan string, 5)
	for range cap(codes) {
		go func() {
			_, b := s.do("POST", "/v1/orders", cart(e.ID))
			codes <- string(b)
		}()
	}
	var got []string
	for range cap(codes) {
		b := <-codes
		i := strings.Index(b, `"code":"MN`)
		if i < 0 {
			t.Fatalf("order failed: %s", b)
		}
		got = append(got, b[i:i+20])
	}
	slices.Sort(got)
	if len(slices.Compact(got)) != 1 {
		t.Errorf("clicking five times at once made several orders: %v", got)
	}
}

func TestShopWithoutSePay(t *testing.T) {
	a, srv := setup(t)
	useFakeFiles(a)
	teacher := teacherClient(t, a, srv.URL)
	e := createExam(teacher, saleExam("[Dữ liệu mẫu] Đề 1", 50000))
	s := registerStudent(t, srv.URL, "a@example.com", "Bạn A")
	if b := wantStatus(t, s, "GET", "/v1/shop", 200); !strings.Contains(string(b), `"enabled":false`) {
		t.Errorf("shop = %s", b)
	}
	if st, b := s.do("POST", "/v1/orders", cart(e.ID)); st != 503 || errCode(t, b) != "payment_unavailable" {
		t.Errorf("order without SePay = %d %s", st, b)
	}
}
