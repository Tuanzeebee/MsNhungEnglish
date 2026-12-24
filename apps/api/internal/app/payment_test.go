package app

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"testing"
	"time"
)

// sepay posts a webhook the way SePay does, signed with secret.
func sepay(t *testing.T, base, secret, body string) (int, string) {
	t.Helper()
	ts := strconv.FormatInt(time.Now().Unix(), 10)
	m := hmac.New(sha256.New, []byte(secret))
	m.Write([]byte(ts + "." + body))
	req, _ := http.NewRequest("POST", base+"/v1/webhooks/sepay", strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-SePay-Timestamp", ts)
	req.Header.Set("X-SePay-Signature", "sha256="+hex.EncodeToString(m.Sum(nil)))
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Error(err)
		return 0, ""
	}
	defer func() { _ = res.Body.Close() }()
	b, _ := io.ReadAll(res.Body)
	return res.StatusCode, strings.TrimSpace(string(b))
}

// catchMail collects the shop's emails instead of sending them.
func catchMail(a *App) chan string {
	mails := make(chan string, 50)
	a.Shop.SendMail = func(to, subject, body string) error {
		mails <- to + "\n" + subject + "\n" + body
		return nil
	}
	return mails
}

// transfer is a SePay payload; change overrides or adds fields.
func transfer(id int, content string, amount int64, change map[string]any) string {
	p := map[string]any{
		"id": id, "gateway": "MBBank", "transactionDate": "2026-12-24 10:00:00", "accountNumber": "0123456789", "subAccount": nil,
		"code": nil, "content": content, "transferType": "in", "description": "x", "transferAmount": amount, "accumulated": 0,
		"referenceCode": "FT123", "someNewField": map[string]any{"a": 1},
	}
	for k, v := range change {
		p[k] = v
	}
	b, _ := json.Marshal(p)
	return string(b)
}

func TestSepayWebhook(t *testing.T) {
	a, srv := setup(t, withSePay)
	useFakeFiles(a)
	mails := catchMail(a)
	teacher := teacherClient(t, a, srv.URL)
	e := createExam(teacher, saleExam("[Dữ liệu mẫu] Đề 1", 50000))
	two := createExam(teacher, saleExam("[Dữ liệu mẫu] Đề 2", 30000))
	path := fmt.Sprintf("/v1/exams/%d", e.ID)
	n, txID := 0, 1000
	student := func() *client {
		n++
		return registerStudent(t, srv.URL, fmt.Sprintf("hs%d@example.com", n), "Học sinh")
	}
	send := func(content string, amount int64, change map[string]any) {
		t.Helper()
		txID++
		if s, b := sepay(t, srv.URL, sepaySecret, transfer(txID, content, amount, change)); s != 200 || b != `{"success":true}` {
			t.Fatalf("webhook = %d %s", s, b)
		}
	}
	status := func(c *client, code string) string {
		t.Helper()
		var o orderJSON
		c.json("GET", "/v1/orders/"+code, nil, 200, &o)
		return o.Status
	}
	// saved returns the last transaction as "status/reason", or "" when it was not stored.
	saved := func() (out string) {
		t.Helper()
		err := a.Pool.QueryRow(context.Background(), `SELECT coalesce(max(status || '/' || reason), '') FROM bank_transactions WHERE sepay_id = $1`, txID).Scan(&out)
		if err != nil {
			t.Fatal(err)
		}
		return out
	}
	want := func(c *client, code, wantOrder, wantTx string) {
		t.Helper()
		if o, tx := status(c, code), saved(); o != wantOrder || tx != wantTx {
			t.Errorf("order %s, transaction %q; want %s, %q", o, tx, wantOrder, wantTx)
		}
	}

	// Paid in full: the exam opens. Sending it again, even ten times at once, changes nothing.
	s1 := student()
	o := checkout(s1, cart(e.ID))
	wantStatus(t, s1, "GET", path, 404)
	send("MBVCB.99."+strings.ToLower(o.Code)+".CT tu 0999", 50000, nil)
	want(s1, o.Code, "paid", "matched/")
	wantStatus(t, s1, "GET", path, 200)
	select {
	case m := <-mails:
		for _, part := range []string{"hs1@example.com", o.Code, "Đề 1", "50.000đ", "http://site.test/don-hang/" + o.Code} {
			if !strings.Contains(m, part) {
				t.Errorf("receipt lacks %q: %s", part, m)
			}
		}
	case <-time.After(3 * time.Second):
		t.Error("no receipt was sent")
	}
	again := transfer(txID, o.Code, 50000, nil)
	done := make(chan int, 10)
	for range cap(done) {
		go func() { s, _ := sepay(t, srv.URL, sepaySecret, again); done <- s }()
	}
	for range cap(done) {
		if s := <-done; s != 200 {
			t.Errorf("repeated webhook = %d", s)
		}
	}
	var rows int
	_ = a.Pool.QueryRow(context.Background(), `SELECT count(*) FROM bank_transactions`).Scan(&rows)
	if rows != 1 {
		t.Errorf("%d transactions stored, want 1", rows)
	}
	send(o.Code, 50000, nil)
	want(s1, o.Code, "paid", "review/order_closed")
	if len(mails) != 0 {
		t.Errorf("one payment sent another receipt: %s", <-mails)
	}

	// Wrong amounts never open anything.
	s2 := student()
	o2 := checkout(s2, cart(e.ID))
	for _, amount := range []int64{49000, 51000, 1} {
		send(o2.Code, amount, nil)
		want(s2, o2.Code, "pending", "review/amount")
	}
	wantStatus(t, s2, "GET", path, 404)
	send("hoc phi thang 12", 50000, nil)
	want(s2, o2.Code, "pending", "review/no_order")
	send("MNZZZZ9999", 50000, nil)
	want(s2, o2.Code, "pending", "review/no_order")

	// Not ours: money going out, another account. Not stored, nothing opened.
	send(o2.Code, 50000, map[string]any{"transferType": "out"})
	want(s2, o2.Code, "pending", "")
	send(o2.Code, 50000, map[string]any{"accountNumber": "999"})
	want(s2, o2.Code, "pending", "")

	// A forged or broken call.
	txID++
	if s, _ := sepay(t, srv.URL, "wrong", transfer(txID, o2.Code, 50000, nil)); s != 401 {
		t.Errorf("wrong secret = %d", s)
	}
	want(s2, o2.Code, "pending", "")
	for _, bad := range []string{"{", "[]", `{"transferAmount":50000}`, transfer(0, o2.Code, 50000, nil), transfer(5, o2.Code, -50000, nil)} {
		if s, _ := sepay(t, srv.URL, sepaySecret, bad); s != 400 {
			t.Errorf("%.40s = %d, want 400", bad, s)
		}
	}
	if s, _ := sepay(t, srv.URL, sepaySecret, transfer(6, strings.Repeat("a", 70_000), 50000, nil)); s != 413 {
		t.Errorf("huge body = %d, want 413", s)
	}

	// Paying late still works, here into a virtual account.
	mustExec(t, a, `UPDATE exam_orders SET expires_at = now() - interval '3 days' WHERE code = $1`, o2.Code)
	send("x", 50000, map[string]any{"accountNumber": "555", "subAccount": "0123456789", "code": o2.Code})
	want(s2, o2.Code, "paid", "matched/")

	// Two orders for the same exam, both paid: the second payment waits for the teacher.
	s3 := student()
	first := checkout(s3, cart(e.ID))
	second := checkout(s3, cart(e.ID, two.ID))
	send(second.Code, 80000, nil)
	want(s3, second.Code, "paid", "matched/")
	send(first.Code, 50000, nil)
	want(s3, first.Code, "pending", "review/already_owned")

	mustExec(t, a, `UPDATE exam_orders SET status = 'refunded' WHERE code = $1`, second.Code)
	send(second.Code, 80000, nil)
	want(s3, second.Code, "refunded", "review/order_closed")
}

func TestSepayWebhookNeedsSecret(t *testing.T) {
	_, srv := setup(t)
	if s, _ := sepay(t, srv.URL, "", transfer(1, "x", 50000, nil)); s != 401 {
		t.Errorf("webhook without a configured secret = %d, want 401", s)
	}
}

func TestManageOrders(t *testing.T) {
	a, srv := setup(t, withSePay)
	useFakeFiles(a)
	mails := catchMail(a)
	teacher := teacherClient(t, a, srv.URL)
	e := createExam(teacher, saleExam("[Dữ liệu mẫu] Đề 1", 50000))
	two := createExam(teacher, saleExam("[Dữ liệu mẫu] Đề 2", 30000))
	path := fmt.Sprintf("/v1/exams/%d", e.ID)
	s := registerStudent(t, srv.URL, "hs1@example.com", "Học sinh")
	other := registerStudent(t, srv.URL, "hs2@example.com", "Bạn khác")
	note := func(n string) map[string]any { return map[string]any{"note": n} }
	type staffOrder struct {
		orderJSON
		BuyerEmail  string  `json:"buyer_email"`
		ConfirmedBy *string `json:"confirmed_by"`
	}
	mail := func(part string) {
		t.Helper()
		select {
		case m := <-mails:
			if !strings.Contains(m, part) {
				t.Errorf("mail lacks %q: %s", part, m)
			}
		case <-time.After(3 * time.Second):
			t.Errorf("no mail about %q", part)
		}
	}

	// Staff only.
	o := checkout(s, cart(e.ID))
	order := "/v1/manage/orders/" + o.Code
	routes := [][2]string{{"GET", "/v1/manage/orders"}, {"POST", order + "/confirm"}, {"POST", order + "/refund"}, {"GET", "/v1/manage/bank-transactions"}, {"POST", "/v1/manage/bank-transactions/1/resolve"}}
	for _, r := range routes {
		if st, _ := s.do(r[0], r[1], note("x")); st != 403 {
			t.Errorf("student %v = %d", r, st)
		}
		if st, _ := newClient(t, srv.URL, false).do(r[0], r[1], note("x")); st != 401 {
			t.Errorf("visitor %v = %d", r, st)
		}
	}

	// Confirming by hand needs a reason, and works once.
	for _, bad := range []string{"", "   ", strings.Repeat("a", 501)} {
		if st, _ := teacher.do("POST", order+"/confirm", note(bad)); st != 422 {
			t.Errorf("note %.10q = %d, want 422", bad, st)
		}
	}
	if st, _ := teacher.do("POST", order+"/refund", note("x")); st != 409 {
		t.Errorf("refunding an unpaid order = %d", st)
	}
	var done staffOrder
	teacher.json("POST", order+"/confirm", note("Đối chiếu sao kê"), 200, &done)
	if done.Status != "paid" || done.Note != "Đối chiếu sao kê" || done.ConfirmedBy == nil || *done.ConfirmedBy != "Cô Test" || done.BuyerEmail != "hs1@example.com" {
		t.Errorf("confirmed = %+v", done)
	}
	wantStatus(t, s, "GET", path, 200)
	mail(o.Code)
	if st, _ := teacher.do("POST", order+"/confirm", note("x")); st != 409 {
		t.Errorf("confirming twice = %d", st)
	}
	if st, _ := teacher.do("POST", "/v1/manage/orders/MNZZZZ9999/confirm", note("x")); st != 404 {
		t.Errorf("unknown order = %d", st)
	}

	// A refund closes the exam again, unless another paid order still covers it.
	grantOrder(t, a, "hs1@example.com", "MNCCCCCCCC", "paid", e.ID)
	teacher.json("POST", order+"/refund", note("Mua nhầm"), 200, &done)
	mail("hoàn tiền")
	if done.Status != "refunded" {
		t.Errorf("refunded = %+v", done)
	}
	wantStatus(t, s, "GET", path, 200)
	teacher.json("POST", "/v1/manage/orders/MNCCCCCCCC/refund", note("Mua nhầm"), 200, nil)
	mail("MNCCCCCCCC")
	wantStatus(t, s, "GET", path, 404)
	if st, _ := teacher.do("POST", order+"/refund", note("x")); st != 409 {
		t.Errorf("refunding twice = %d", st)
	}

	// Search.
	var found []staffOrder
	for q, n := range map[string]int{"?q=hs1@": 2, "?q=" + strings.ToLower(o.Code): 1, "?status=paid": 0, "?status=refunded": 2, "?q=%25": 0} {
		teacher.json("GET", "/v1/manage/orders"+q, nil, 200, &found)
		if len(found) != n {
			t.Errorf("orders %s = %d, want %d", q, len(found), n)
		}
	}
	wantStatus(t, teacher, "GET", "/v1/manage/orders?status=x", 422)

	// A transfer without a code: the teacher finds out whose it is.
	o2 := checkout(other, cart(two.ID))
	for id := 1; id <= 2; id++ {
		if st, b := sepay(t, srv.URL, sepaySecret, transfer(id, "tien mua de", 30000, nil)); st != 200 {
			t.Fatal(st, b)
		}
	}
	var txs []struct {
		ID        int64   `json:"id"`
		Status    string  `json:"status"`
		Reason    string  `json:"reason"`
		AmountVND int64   `json:"amount_vnd"`
		OrderCode *string `json:"order_code"`
	}
	teacher.json("GET", "/v1/manage/bank-transactions?status=review", nil, 200, &txs)
	if len(txs) != 2 || txs[0].Reason != "no_order" || txs[0].AmountVND != 30000 || txs[0].OrderCode != nil {
		t.Fatalf("to review = %+v", txs)
	}
	resolve := func(i int, body map[string]any) int {
		st, _ := teacher.do("POST", fmt.Sprintf("/v1/manage/bank-transactions/%d/resolve", txs[i].ID), body)
		return st
	}
	if st := resolve(0, map[string]any{"order_code": "MNZZZZ9999", "note": "x"}); st != 422 {
		t.Errorf("resolving with an unknown order = %d", st)
	}
	if st := resolve(0, map[string]any{"order_code": " " + strings.ToLower(o2.Code) + " ", "note": ""}); st != 422 {
		t.Errorf("resolving without a note = %d", st)
	}
	results := make(chan int, 2)
	for range 2 {
		go func() { results <- resolve(0, map[string]any{"order_code": o2.Code, "note": "Bạn quên ghi mã"}) }()
	}
	if x, y := <-results, <-results; x+y != 200+409 {
		t.Errorf("two teachers at once = %d and %d", x, y)
	}
	wantStatus(t, other, "GET", fmt.Sprintf("/v1/exams/%d", two.ID), 200)
	mail(o2.Code)
	if st := resolve(1, map[string]any{"order_code": o2.Code, "note": "x"}); st != 409 {
		t.Errorf("a second transfer for a paid order = %d, want 409", st)
	}
	if st := resolve(1, map[string]any{"note": "Đã chuyển trả lại"}); st != 200 {
		t.Errorf("closing without an order = %d", st)
	}
	teacher.json("GET", "/v1/manage/bank-transactions?status=review", nil, 200, &txs)
	if len(txs) != 0 {
		t.Errorf("still to review = %+v", txs)
	}
	teacher.json("GET", "/v1/manage/bank-transactions", nil, 200, &txs)
	if len(txs) != 2 {
		t.Errorf("all transactions = %+v", txs)
	}
}
