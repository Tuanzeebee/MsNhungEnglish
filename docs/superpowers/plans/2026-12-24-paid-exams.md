# Bán đề chọn lọc — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cô bán đề chọn lọc trên web bằng VietQR + SePay; ai chưa mua thì không lấy được nội dung đề.

**Architecture:**

- Quyền xem đề nằm ở một hàm trong `internal/exam`. File đề bán nằm trong bucket S3 riêng; DB lưu link gốc, server ký khi đọc.
- Gói Go mới `internal/shop` giữ cửa hàng, đơn, webhook, combo, mã giảm giá. Mọi thay đổi trạng thái tiền chạy trong một DB
  transaction có khóa dòng, nên chạy nhiều bản API cùng lúc vẫn đúng.
- Web thêm trang cửa hàng, giỏ, đơn, đề đã mua và ba trang quản trị. Giỏ chỉ lưu id; giá luôn do API trả.

**Tech Stack:** Go chi + pgx + sqlc + goose + minio-go, Next.js 16 + React 19 + Tailwind v4. Thư viện mới duy nhất: `pdfcpu` (Task 9).

**Spec:** `docs/superpowers/specs/2026-12-24-paid-exams-design.md`

## Global Constraints

- Code, tên biến, comment bằng tiếng Anh. Chữ trên giao diện, tài liệu bằng tiếng Việt.
- Route mới phải có trong `docs/openapi.yaml`, rồi chạy `make api-client`. Lỗi theo bảng trong `apps/api/CLAUDE.md`.
- Không có quyền xem đề hoặc đơn thì trả **404**, không phải 403. CORS không mở PATCH.
- Tiền là `int64` VND. Client không bao giờ gửi giá; `httpx.Decode` từ chối trường lạ.
- Giá bán tối thiểu 10.000đ. Tổng sau giảm làm tròn **xuống** nghìn đồng. Đơn chờ hạn 24 giờ. Link file ký hạn 6 giờ.
- PDF tối đa 50 MB. Giới hạn mỗi tài khoản: 10 lần tạo đơn/phút, 10 lần thử mã giảm giá/phút, 10 lượt tải PDF/giờ.
- Không sửa migration đã commit. Migration mới phải chạy được up → down → up.
- Không đọc/sửa `.env`. Biến mới vào `.env.example`. Không `git push`, không sửa `legacy-html/`.
- Được sửa `docker-compose.prod.yml` (người dùng đồng ý 2026-12-24), chỉ thêm biến dạng `${TÊN}`, không ghi khóa thật.
- Dữ liệu thử ghi `[Dữ liệu mẫu]`, không dùng nội dung sách ETS. Màu lấy từ token.
- Không có số "đã bán", đánh giá, hay chữ "trúng đề", "đảm bảo điểm". Nội dung pháp lý chưa có để `[...]`.
- Mỗi task xong: `go test ./...` (có `TEST_DATABASE_URL`), `make lint`, `make test-web`, rồi commit theo Conventional Commits.

## Review Focus

1. **Trả tiền hai lần cho cùng một đề** (hai đơn khác nhau, hoặc quét lại QR cũ): khoản thứ hai vào "Cần xử lý", không âm thầm nhận. Test ở Task 4.
2. **Ngân hàng chèn thêm chữ quanh mã đơn** (`MBVCB.123.mnabcd2345.CT tu…`) hoặc SePay để trống `code`: vẫn nhận ra đơn. Test ở Task 4.
3. **Lưu đề từ client cũ không gửi `price_vnd`**: giá giữ nguyên, đề bán không tự thành miễn phí. Test ở Task 2.
4. **Đổi giỏ khi đang có đơn chờ dùng mã giảm giá**: đơn cũ hết hạn ngay và trả lại lượt mã; tiền đã chuyển cho đơn cũ vẫn mở đề. Test ở Task 7.
5. **Tải PDF lớn trên mạng chậm** quá 30 giây (`WriteTimeout`): tải vẫn xong. Test ở Task 9.

## Cấu trúc file

| File                                              | Nhiệm vụ                                                          |
| ------------------------------------------------- | ----------------------------------------------------------------- |
| `apps/api/internal/storage/private.go`            | Bucket riêng: ký link, bỏ chữ ký, chép từ bucket công khai        |
| `apps/api/internal/exam/access.go`, `sale.go`     | Quy tắc xem đề; chuẩn bị file khi đặt giá                         |
| `apps/api/internal/mailer/mailer.go`              | Gửi email (chuyển từ `lead/mail.go`), dùng chung cho lead và shop |
| `apps/api/internal/shop/pricing.go`               | Tính tiền, hàm thuần                                              |
| `apps/api/internal/shop/service.go`, `handler.go` | Cửa hàng, tạo đơn, đọc đơn                                        |
| `apps/api/internal/shop/payment.go`, `sepay.go`   | Mở đơn; xác thực và đọc webhook                                   |
| `apps/api/internal/shop/manage.go`                | Đơn, giao dịch, combo, mã giảm giá phía cô                        |
| `apps/api/internal/shop/download.go`, `stamp.go`  | Tải PDF đóng dấu, tải MP3                                         |
| `apps/web/lib/cart.ts`, `lib/shop.ts`             | Giỏ hàng; định dạng tiền và nhãn trạng thái                       |

---

### Task 1: Bucket riêng và link có hạn

**Files:** Create `internal/storage/private.go`, `private_test.go` · Modify `internal/storage/storage.go`, `internal/config/config.go`,
`internal/app/app.go`, `infra/docker/s3/entrypoint.sh`, `docker-compose.yml`, `docker-compose.prod.yml`, `.env.example`, `docs/openapi.yaml`

**Interfaces — Produces** (trên `*storage.Handler`):

```go
func (h *Handler) Canonical(url string) string                                      // private: drops the query; others unchanged
func (h *Handler) IsPrivate(url string) bool
func (h *Handler) Sign(ctx context.Context, url string) (string, error)              // private: 6h GET link; others unchanged
func (h *Handler) SignDownload(ctx context.Context, url, filename string) (string, error) // same, Content-Disposition: attachment
func (h *Handler) MakePrivate(ctx context.Context, url string) (string, error)       // private: canonical; our public URL: copy; else ErrForeignURL
func (h *Handler) ReadPrivate(ctx context.Context, url string, maxBytes int64) ([]byte, error) // ErrTooLarge
```

`config.S3.PrivateBucket` từ `S3_PRIVATE_BUCKET`, mặc định `private-msnhung`. Tên này cố ý không bắt đầu bằng `msnhung`, để quyền đọc công khai
của bucket kia không thể khớp nhầm theo tiền tố.

- [ ] **Step 1: Viết `TestPrivateURLs`** (không cần S3, ký là việc offline). Khẳng định:
  - `Canonical(signed) == original`; `Canonical` hai lần cho cùng kết quả; link ngoài giữ nguyên.
  - `Sign(private)` có `X-Amz-Expires=21600`; `Sign(public)` giữ nguyên.
  - `IsPrivate` sai với `https://evil.test/private-msnhung/exams/a.mp3` và với link bucket công khai.
  - `MakePrivate("https://evil.test/a.mp3")` trả `ErrForeignURL`.
- [ ] **Step 2:** `go test ./internal/storage -run TestPrivateURLs` → FAIL (chưa có hàm).
- [ ] **Step 3: Viết `private.go`.** Tìm gốc link riêng bằng cách ký thử một key trong `NewHandler` rồi bỏ query, nhờ vậy đúng cho cả
      SeaweedFS lẫn S3/R2. Khi không có access key (integration test) thì để gốc rỗng, `IsPrivate` luôn sai. Key mới dạng
      `exams/<24 hex><đuôi file>`, chép bằng `CopyObject` phía server.
- [ ] **Step 4: `Presign` nhận thêm `private: bool`** (mặc định `false`): khi `true`, ký vào bucket riêng và trả link gốc riêng ở `public_url`. Cập nhật OpenAPI.
- [ ] **Step 5: Cấu hình.** `entrypoint.sh` tạo thêm bucket riêng, quyền `anonymous` chỉ có bucket cũ. Thêm `S3_PRIVATE_BUCKET` vào service `s3` của
      `docker-compose.yml`, `.env.example`, và service `api` của `docker-compose.prod.yml`.
- [ ] **Step 6: Kiểm thật.** `make dev`; tải một file lên bucket riêng. `curl -s -o /dev/null -w '%{http_code}'` với link gốc → **403**; với
      link đã ký → **200**; file cũ ở bucket công khai vẫn **200**.
- [ ] **Step 7:** Chạy kiểm tra chung, commit `feat(api): private bucket with expiring links for paid exam files`.

### Task 2: Giá bán và quyền xem đề

**Files:** Create `db/migrations/00018_paid_exams.sql`, `db/queries/shop.sql`, `internal/exam/access.go`, `internal/exam/sale.go`,
`internal/app/paid_exam_test.go` · Modify `db/queries/exams.sql`, `internal/exam/{types,service,handler}.go`,
`internal/attempt/{service,handler}.go`, `internal/app/app.go`, `docs/openapi.yaml`

**Interfaces**

- Consumes: các hàm storage ở Task 1.
- Produces:

```go
type Files interface { Canonical; IsPrivate; Sign; MakePrivate; ReadPrivate } // signatures from Task 1; exam.Service.Files, nil-safe
func (s *Service) CanView(ctx context.Context, e Summary, p principal.Principal) (bool, error)
func (s *attempt.Service) Start(ctx context.Context, p principal.Principal, examID int64, opt StartOptions) (Attempt, error)
func (s *attempt.Service) Result(ctx context.Context, p principal.Principal, attemptID int64) (Result, error)
```

- `Input` thêm `price_vnd *int64`, `sale_blurb string`, `pdf_url *string`. `Summary` thêm `price_vnd`, `sale_blurb`, `has_pdf`. `FullExam` thêm `pdf_url`.
- `Result` thêm `locked bool`: còn điểm nhưng không được xem câu hỏi.

- [ ] **Step 1: Viết migration** với đủ bảng cho mọi task sau:

```sql
-- +goose Up
ALTER TABLE exams
    ADD COLUMN price_vnd  bigint NOT NULL DEFAULT 0 CHECK (price_vnd = 0 OR price_vnd BETWEEN 10000 AND 100000000),
    ADD COLUMN sale_blurb text   NOT NULL DEFAULT '',
    ADD COLUMN pdf_url    text;

CREATE TABLE bundles (
    id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    title      text        NOT NULL,
    blurb      text        NOT NULL DEFAULT '',
    price_vnd  bigint      NOT NULL CHECK (price_vnd BETWEEN 10000 AND 100000000),
    active     boolean     NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE bundle_exams (
    bundle_id bigint NOT NULL REFERENCES bundles (id) ON DELETE CASCADE,
    exam_id   bigint NOT NULL REFERENCES exams (id),
    PRIMARY KEY (bundle_id, exam_id)
);
CREATE TABLE coupons (
    id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code       text        NOT NULL UNIQUE CHECK (code ~ '^[A-Z0-9]{3,20}$'),
    percent    integer     CHECK (percent BETWEEN 1 AND 100),
    amount_vnd bigint      CHECK (amount_vnd > 0),
    expires_at timestamptz,
    max_uses   integer     CHECK (max_uses > 0),
    active     boolean     NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (num_nonnulls(percent, amount_vnd) = 1)
);

-- Money records: never deleted from the website.
CREATE TABLE exam_orders (
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code         text        NOT NULL UNIQUE,
    user_id      bigint      NOT NULL REFERENCES users (id),
    subtotal_vnd bigint      NOT NULL CHECK (subtotal_vnd >= 0),
    discount_vnd bigint      NOT NULL DEFAULT 0 CHECK (discount_vnd >= 0),
    total_vnd    bigint      NOT NULL CHECK (total_vnd >= 0),
    coupon_id    bigint      REFERENCES coupons (id),
    status       text        NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'refunded')),
    created_at   timestamptz NOT NULL DEFAULT now(),
    expires_at   timestamptz NOT NULL,
    paid_at      timestamptz,
    refunded_at  timestamptz,
    confirmed_by bigint      REFERENCES users (id), -- staff who opened or refunded it by hand
    note         text        NOT NULL DEFAULT '',
    CHECK (total_vnd = subtotal_vnd - discount_vnd)
);
CREATE INDEX exam_orders_user_idx ON exam_orders (user_id, created_at DESC);
CREATE INDEX exam_orders_coupon_idx ON exam_orders (coupon_id) WHERE coupon_id IS NOT NULL;
CREATE TABLE exam_order_lines (
    order_id  bigint  NOT NULL REFERENCES exam_orders (id),
    position  integer NOT NULL,
    exam_id   bigint  REFERENCES exams (id),
    bundle_id bigint  REFERENCES bundles (id),
    title     text    NOT NULL,
    price_vnd bigint  NOT NULL,
    PRIMARY KEY (order_id, position),
    CHECK (num_nonnulls(exam_id, bundle_id) = 1)
);
-- What the order opens. A user owns an exam when a paid order of theirs has a row here.
CREATE TABLE exam_order_exams (
    order_id bigint NOT NULL REFERENCES exam_orders (id),
    exam_id  bigint NOT NULL REFERENCES exams (id),
    PRIMARY KEY (order_id, exam_id)
);
CREATE INDEX exam_order_exams_exam_idx ON exam_order_exams (exam_id);

CREATE TABLE bank_transactions (
    id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    sepay_id       bigint      NOT NULL UNIQUE,
    amount_vnd     bigint      NOT NULL,
    content        text        NOT NULL,
    account        text        NOT NULL,
    reference      text        NOT NULL DEFAULT '',
    bank_time      text        NOT NULL DEFAULT '',
    order_id       bigint      REFERENCES exam_orders (id),
    status         text        NOT NULL CHECK (status IN ('matched', 'review', 'resolved')),
    reason         text        NOT NULL DEFAULT '',
    resolved_by    bigint      REFERENCES users (id),
    note           text        NOT NULL DEFAULT '',
    received_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX bank_transactions_review_idx ON bank_transactions (received_at DESC) WHERE status = 'review';
```

`Down` xóa theo thứ tự ngược, rồi bỏ ba cột của `exams`. Query `OwnsExam(user_id, exam_id) :one` đặt trong `shop.sql`.

- [ ] **Step 2: Viết `TestPaidExamAccess`.** Tạo đề giá 50.000đ có audio, tạo đơn `paid` thẳng bằng SQL cho học sinh B. Khẳng định:

| Ai                              | Xem đề | Bắt đầu làm | Danh sách `/v1/exams`                           |
| ------------------------------- | ------ | ----------- | ----------------------------------------------- |
| Khách                           | 404    | 401         | không có đề bán, `audio_url` là `null` ở mọi đề |
| Học sinh A chưa mua             | 404    | 404         | không có đề bán, `audio_url` là `null`          |
| Học sinh B đã mua               | 200    | 201         | không có đề bán                                 |
| B, sau khi cô bỏ đăng đề        | 200    | 201         | —                                               |
| B, sau khi đơn thành `refunded` | 404    | 404         | —                                               |
| Giáo viên                       | 200    | 201         | có đủ, kèm giá                                  |

Thêm: đề `members` thì khách nhận 404 ở xem đề; A làm khi đề miễn phí, cô đặt giá, A xem lại bài → `locked: true`, có điểm, `sections` rỗng và
`exam_audio_url` là `null`; xóa đề có đơn `paid` → 409 "Đề đã có người mua nên không xóa được. Bạn có thể ngừng bán."; `PUT` thiếu
`price_vnd` → giá vẫn 50.000; giá 5.000 → 422; B xem đề không thấy chuỗi `pdf_url`.

- [ ] **Step 3: Viết `TestPaidExamFiles`** với `Files` giả: đặt giá thì ảnh, audio nhóm và audio cả đề đều đi qua `MakePrivate`, mỗi link một lần;
      link ngoài → 422; `GET /v1/manage/exams/{id}` rồi `PUT` nguyên link đã ký → DB vẫn lưu link không có `?`.
- [ ] **Step 4:** Chạy hai test → FAIL.
- [ ] **Step 5: Viết `CanView`:** staff, hoặc `OwnsExam`, hoặc (`published`, `price_vnd = 0`, và `public` hay đã đăng nhập). Dùng ở `GetPublic`, `Start`, `Result`.
- [ ] **Step 6: Sửa đọc/ghi đề.** `Service.Get` ký mọi link (trừ `pdf_url`). `Create`/`Update` bỏ chữ ký, và khi có giá thì gọi `MakePrivate` **trước** khi mở
      transaction. `pdf_url` luôn phải ở bucket riêng, bắt đầu bằng `%PDF-` và ≤ 50 MB. `UpdateExam` dùng `coalesce(narg, price_vnd)`. `SoftDeleteExam`
      từ chối khi có đơn `paid`, hoặc `pending` còn hạn. `Router()` gắn `a.Exams.Files` nếu còn `nil`, để test thay được.
- [ ] **Step 7:** `make sqlc`, OpenAPI (`price_vnd` **bắt buộc** trong `ExamInput` để TypeScript báo lỗi khi quên), `make api-client`.
      Thử `make migrate-down && make migrate`. Hai test PASS.
- [ ] **Step 8:** Commit `feat(api): exam prices and one access rule for every exam route`.

### Task 3: Cửa hàng và tạo đơn (đề lẻ)

**Files:** Create `internal/shop/{pricing,service,handler}.go`, `pricing_test.go`, `internal/app/shop_test.go` · Modify `db/queries/shop.sql`,
`internal/config/config.go`, `internal/app/app.go`, `.env.example`, `docker-compose.prod.yml`, `docs/openapi.yaml`

**Interfaces — Produces**

```go
type Discount struct { Percent int32; AmountVND int64 } // zero value: none
func Total(prices []int64, d Discount) (subtotal, discount, total int64)
func NewOrderCode() (string, error)                      // "MN" + 8 of ABCDEFGHJKLMNPQRSTUVWXYZ23456789, crypto/rand
type Cart struct { ExamIDs, BundleIDs []int64; Coupon string } // json: exam_ids, bundle_ids, coupon
func (s *Service) Quote(ctx context.Context, userID int64, c Cart) (Quote, error)
func (s *Service) Checkout(ctx context.Context, userID int64, c Cart) (Order, error)
func (c config.SePay) Enabled() bool                     // Secret, Account and Bank are all set
```

`Order` JSON: `code, status, expired, subtotal_vnd, discount_vnd, total_vnd, coupon, lines[{title, price_vnd}], exams[{id, title}], created_at, expires_at, paid_at,
payment`. `payment` là `null` trừ khi đơn đang chờ: `{qr_url, bank, account, account_name, amount_vnd, content}`.

| Route                                        | Ai        | Việc                                                                                                                                 |
| -------------------------------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /v1/shop`                               | mọi người | `{enabled, exams[], bundles[]}`; đề chỉ có `id, title, skill, level, minutes, cover, question_count, price_vnd, sale_blurb, has_pdf` |
| `POST /v1/shop/quote`                        | đăng nhập | Tính giỏ, trả `{lines, subtotal_vnd, discount_vnd, total_vnd, owned[], problems{}}`                                                  |
| `POST /v1/orders`                            | đăng nhập | Tạo đơn, 201                                                                                                                         |
| `GET /v1/orders/{code}`, `GET /v1/me/orders` | chủ đơn   | Đọc đơn                                                                                                                              |
| `GET /v1/me/purchases`                       | đăng nhập | Đề đã mua (tóm tắt đề, `has_pdf`, `has_audio`)                                                                                       |

- [ ] **Step 1: `TestTotal`:**

| Giá             | Giảm     | subtotal / discount / total |
| --------------- | -------- | --------------------------- |
| 50.000 + 30.000 | không    | 80.000 / 0 / 80.000         |
| 99.000          | 15%      | 99.000 / 15.000 / 84.000    |
| 50.000          | 20.500đ  | 50.000 / 21.000 / 29.000    |
| 50.000          | 200.000đ | 50.000 / 50.000 / 0         |
| 50.000          | 100%     | 50.000 / 50.000 / 0         |

Và `TestOrderCode`: 1.000 mã đều khớp `^MN[A-HJ-NP-Z2-9]{8}$` và khác nhau.

- [ ] **Step 2: `TestCheckout`:** tổng do server tính; body có `price_vnd` hoặc `total_vnd` → 400; giỏ rỗng, đề miễn phí, đề chưa đăng, đề đã
      mua → 422; id trùng chỉ tính một lần; bấm lại cùng giỏ → cùng mã đơn; đổi giỏ → mã mới, đơn cũ `expired`; cô đổi giá sau đó → đơn giữ giá cũ
      nhưng đặt lại thì ra đơn mới theo giá mới; người khác đọc đơn → 404; khách → 401; lần tạo thứ 11 trong một phút → 429; `/v1/shop` không chứa
      `audio_url`, `pdf_url`, `sections`; chưa cấu hình SePay → `enabled: false` và tạo đơn → 503 `payment_unavailable`.
- [ ] **Step 3:** Chạy → FAIL.
- [ ] **Step 4: Viết `Checkout`** trong một transaction: khóa dòng user (`FOR UPDATE`) để hai lần bấm cùng lúc nối đuôi nhau → tính giá → dùng lại đơn chờ còn hạn
      có cùng món, cùng mã giảm và cùng tổng, nếu không thì cho đơn chờ cũ hết hạn (`expires_at = now()`) → ghi đơn, dòng, và các đề được mở.
- [ ] **Step 5: QR:** `https://vietqr.app/img?acc=&bank=&amount=&des=`, tham số qua `url.Values`. `des` là `SEPAY_CONTENT_PREFIX` + khoảng trắng + mã
      đơn (không có prefix thì chỉ mã đơn). Không đưa email hay tên vào QR.
- [ ] **Step 6: Cấu hình** `SEPAY_WEBHOOK_SECRET`, `SEPAY_ACCOUNT`, `SEPAY_BANK`, `SEPAY_ACCOUNT_NAME`, `SEPAY_CONTENT_PREFIX` vào `.env.example` (để trống) và service
      `api` của `docker-compose.prod.yml` dạng `${SEPAY_WEBHOOK_SECRET:-}`: thiếu thì web vẫn chạy, chỉ tắt nút mua.
- [ ] **Step 7:** Test PASS, OpenAPI, `make api-client`, commit `feat(api): shop listing and orders priced by the server`.

### Task 4: Webhook SePay và mở đề

**Files:** Create `internal/shop/{sepay,payment}.go`, `sepay_test.go`, `internal/mailer/mailer.go`, `internal/app/payment_test.go` · Delete `internal/lead/mail.go` ·
Modify `internal/lead/lead.go`, `db/queries/shop.sql`, `internal/app/app.go`, `docs/openapi.yaml`

**Interfaces — Produces**

```go
func VerifySignature(secret string, body []byte, signature, timestamp string, now time.Time) bool // "sha256=<hex>" of "{ts}.{body}", ±1h
func OrderCodes(code, content string) []string                                       // candidates, upper-cased, `code` first
func (s *Service) Receive(ctx context.Context, t Transaction) error                  // stores and matches, idempotent by t.ID
func (s *Service) markPaid(ctx context.Context, q *store.Queries, o store.ExamOrder, staffID *int64, note string) error
func mailer.Send(cfg config.SMTP, to, subject, body string) error                    // no-op when Host or to is empty
```

- [ ] **Step 1: `TestVerifySignature`:** đúng → true; sai một byte body, sai khóa, khóa rỗng, thiếu header, thiếu `sha256=`, timestamp lệch 61 phút, timestamp không phải
      số → false; lệch 40 phút (SePay gửi lại) → true.
- [ ] **Step 2: `TestOrderCodes`:** `code` có sẵn; `code` rỗng với content `MBVCB.123.mnabcd2345.CT tu 0123` → `MNABCD2345`; hai mã trong một nội dung → cả hai; không có mã → rỗng.
- [ ] **Step 3: `TestSepayWebhook`** (ký thật trong test, đọc DB sau mỗi lần):

| Gửi                                                  | Kết quả                                               |
| ---------------------------------------------------- | ----------------------------------------------------- |
| Đúng mã, đúng tiền                                   | 200 `{"success":true}`, đơn `paid`, xem đề được       |
| Gửi lại cùng `id`; và 10 request cùng `id` đồng thời | 200, vẫn một giao dịch                                |
| Thiếu 1.000đ; thừa 1.000đ                            | đơn vẫn `pending`, giao dịch `review`, lý do `amount` |
| Không có mã                                          | `review`, lý do `no_order`                            |
| Đơn đã `paid`; đơn `refunded`                        | `review`, lý do `order_closed`                        |
| Đơn khác nhưng mọi đề trong đó đã sở hữu             | đơn vẫn `pending`, `review`, lý do `already_owned`    |
| Đơn quá hạn, đúng tiền                               | `paid`                                                |
| `transferType: "out"`, hoặc tài khoản khác           | 200, không lưu, không mở                              |
| Có trường lạ; `subAccount: null`                     | xử lý bình thường                                     |
| Chữ ký sai; chưa cấu hình khóa                       | 401, không lưu                                        |
| Đúng chữ ký nhưng JSON hỏng hoặc thiếu `id`          | 400                                                   |
| Body quá 64 KB                                       | 413                                                   |

- [ ] **Step 4:** Chạy → FAIL.
- [ ] **Step 5: Viết handler:** đọc body thô qua `http.MaxBytesReader` → kiểm chữ ký bằng `hmac.Equal` → mới giải mã JSON (`json.Unmarshal`, **không** dùng
      `httpx.Decode`). Lỗi DB → 500 để SePay gửi lại. Log mã giao dịch và lý do, không log nội dung chuyển khoản.
- [ ] **Step 6: Viết `Receive`:** một transaction: `INSERT … ON CONFLICT (sepay_id) DO NOTHING` → trùng thì dừng → tìm đơn, khóa `FOR UPDATE` → so sánh → `markPaid`
      hoặc ghi `review`. So tài khoản với `accountNumber` hoặc `subAccount`.
- [ ] **Step 7: Email biên nhận** gửi sau khi commit, trong goroutine, tối đa 4 email cùng lúc như `lead`: mã đơn, các món, giảm giá, tổng, link
      `/don-hang/{code}`. Lỗi gửi chỉ log. Link lấy từ biến mới `PUBLIC_SITE_URL` của API (`.env.example`, và prod dùng `${NEXT_PUBLIC_SITE_URL}`).
- [ ] **Step 8:** Test PASS (chạy thêm `-race` nếu máy có cgo), commit `feat(api): SePay webhook opens paid orders`.

### Task 5: Cô xử lý đơn và hoàn tiền (API)

**Files:** Create `internal/shop/manage.go` · Modify `internal/app/{app,payment_test}.go`, `db/queries/shop.sql`, `docs/openapi.yaml`

| Route (staff)                                                          | Việc                                                     |
| ---------------------------------------------------------------------- | -------------------------------------------------------- |
| `GET /v1/manage/orders?status=&q=`                                     | 200 đơn mới nhất; `q` tìm mã đơn hoặc email              |
| `POST /v1/manage/orders/{code}/confirm` `{note}`                       | `pending` → `paid` khi webhook mất                       |
| `POST /v1/manage/orders/{code}/refund` `{note}`                        | `paid` → `refunded`, khóa đề, gửi email cho học sinh     |
| `GET /v1/manage/bank-transactions?status=`                             | 200 giao dịch mới nhất                                   |
| `POST /v1/manage/bank-transactions/{id}/resolve` `{order_code?, note}` | Có mã đơn thì mở đơn đó; không thì chỉ đánh dấu đã xử lý |

- [ ] **Step 1: `TestManageOrders`:** `note` rỗng hoặc quá 500 ký tự → 422; `confirm` mở đề và lưu người làm; `confirm` lần hai → 409; `refund` khóa đề, nhưng đề còn sở hữu qua đơn khác vẫn
      mở; `refund` đơn chờ → 409; `resolve` với mã đơn mở đúng đơn; `resolve` lần hai → 409; hai cô `resolve` cùng lúc → một 200, một 409;
      học sinh gọi mọi route → 403, khách → 401.
- [ ] **Step 2:** FAIL → viết handler, dùng lại `markPaid`, khóa dòng `FOR UPDATE` → PASS.
- [ ] **Step 3:** OpenAPI, `make api-client`, commit `feat(api): staff can confirm, resolve and refund orders`.

### Task 6: Web cho học sinh và cô (đề lẻ)

**Files:**

- Create `apps/web/lib/{cart,shop}.ts`, `lib/cart.check.ts`; `app/(site)/de-chon-loc/{page,Shop}.tsx`; `gio-hang/{page,Cart}.tsx`; `don-hang/[code]/{page,OrderView}.tsx`;
  `de-da-mua/{page,Purchases}.tsx`; `app/quan-tri/de/SaleFields.tsx`; `app/quan-tri/don-hang/{page,Orders}.tsx`
- Modify `lib/{site,data}.ts`, `components/{Header,Icon}.tsx`, `app/quan-tri/{AdminShell,ExamList}.tsx`, `app/quan-tri/de/{ExamEditor,form,SectionEditor}`,
  `app/ket-qua/[id]/AttemptReview.tsx`, `app/sitemap.ts`, trang chính sách thanh toán, `admin.check.ts`, `Makefile`

**Interfaces — Produces**

```ts
export type Cart = { examIds: number[]; bundleIds: number[]; coupon: string };
export function parseCart(raw: string | null): Cart; // bad JSON, wrong types or duplicates never throw
export function toggle(cart: Cart, kind: 'examIds' | 'bundleIds', id: number): Cart;
export function useCart(): [Cart, (next: Cart) => void]; // useSyncExternalStore, key "msnhung.cart", syncs across tabs
export const vnd: (n: number) => string; // 50000 → "50.000đ"
```

- [ ] **Step 1: `cart.check.ts`:** `parseCart(null)`, `parseCart('{')`, `parseCart('{"examIds":["x",1,1]}')` → chỉ còn `[1]`; `toggle` thêm rồi bỏ; `vnd(50000)`. Trong
      `admin.check.ts`: `toPayload(toInput(paidExam))` giữ `price_vnd`, `sale_blurb`, `pdf_url`. Thêm file vào `make test-web`. Chạy → FAIL → viết → PASS.
- [ ] **Step 2: Trang soạn đề (`SaleFields`):** ô "Bán đề này", giá, mô tả (tối đa 500 ký tự), tải PDF vào bucket riêng. Khi đã bán, `SectionEditor` tải audio thẳng vào bucket
      riêng. Hiện cảnh báo "Đề từng để miễn phí: ai đã lưu link audio hoặc ảnh cũ vẫn mở được." Bỏ đăng đề bán ghi là "Ngừng bán". `ExamList` có nhãn giá.
- [ ] **Step 3: Cửa hàng và giỏ:** `/de-chon-loc` render phía server. Khách thêm giỏ được, tới lúc thanh toán mới đăng nhập (`/dang-nhap?next=/gio-hang`). Giỏ lấy giá từ `quote`,
      tự bỏ món không còn bán và báo tên món. `enabled: false` thì hiện "Sắp mở bán" và khóa nút.
- [ ] **Step 4: Trang đơn:** tóm tắt đơn, ảnh QR, thông tin chuyển khoản có nút sao chép, câu "Chuyển đúng số tiền và nội dung". Hỏi trạng thái mỗi 3 giây, dừng khi tab ẩn hoặc
      đơn hết hạn. Khi `paid` thì hiện nút vào từng đề. Sau 5 phút chưa thấy tiền thì hiện hotline kèm mã đơn. Tạo đơn thành công mới xóa giỏ.
- [ ] **Step 5: Hoàn tiền:** `SITE.refundEmail = '[Email hoàn tiền]'`. Nút mở `mailto:` có tiêu đề `Yêu cầu hoàn tiền đơn {code}`. Khi giá trị còn bắt đầu bằng `[` thì ẩn nút, hiện hotline.
- [ ] **Step 6: Header:** thêm "Đề chọn lọc" vào `NAV`, biểu tượng giỏ có số món (cả trên điện thoại), "Đề đã mua" cạnh "Lớp của tôi".
- [ ] **Step 7: `/quan-tri/don-hang`:** tab "Cần xử lý" (có số đếm trên menu) và "Tất cả đơn". Mọi thao tác dùng `useConfirm` kèm ô ghi chú bắt buộc.
- [ ] **Step 8:** `AttemptReview` khi `locked`: hiện điểm và "Đề này hiện là đề bán. Mua đề để xem lại câu hỏi và lời giải." Sửa trang chính sách theo skill `bct-compliance`: chuyển khoản
      VietQR, cách nhận đề, hoàn tiền qua email; điều kiện và thời hạn để `[...]`.
- [ ] **Step 9: Chạy thật** ở 390, 768, 1024, 1440px: mua một đề bằng webhook ký giả lập, đơn tự chuyển sang đã trả, làm bài, hoàn tiền thì đề khóa. Menu không tràn ở 768 và 1024px.
- [ ] **Step 10:** Commit hai lần: `feat(web): sell exams with cart and VietQR checkout` và `feat(web): order management for the teacher`.

**Checkpoint:** tới đây đã bán được đề lẻ. Báo người dùng thử trước khi làm tiếp.

### Task 7: Combo và mã giảm giá (API)

**Files:** Modify `internal/shop/{service,pricing,manage}.go`, `db/queries/shop.sql`, `internal/app/{app,shop_test}.go`, `docs/openapi.yaml`

Route staff: `GET|POST /v1/manage/bundles`, `PUT /v1/manage/bundles/{id}`, `GET|POST /v1/manage/coupons`, `PUT /v1/manage/coupons/{id}`. Không có xóa, chỉ tắt `active`.

- [ ] **Step 1: `TestBundles`:** dưới 2 đề, hoặc có đề miễn phí → 422; combo có đề ngừng bán thì tự ẩn khỏi cửa hàng; mua combo mở mọi đề; giỏ có combo và đề lẻ trong
      combo → 422 nêu tên đề; hai combo chung đề → 422; đã sở hữu một phần → mua được và `quote.owned` liệt kê đề đó; đã sở hữu hết → 422; cô đổi combo sau khi
      tạo đơn → người mua nhận đúng các đề lúc tạo đơn.
- [ ] **Step 2: `TestCoupons`:** mã không phân biệt hoa thường; hết hạn, bị tắt, hết lượt, không tồn tại → 422 với **cùng một câu** "Mã giảm giá không dùng được."; đã dùng trong đơn `paid` → từ
      chối; hai học sinh cùng giành lượt cuối → đúng một người được; đổi giỏ trả lại lượt, và tiền chuyển cho đơn cũ vẫn mở đề; đơn 0đ → `paid` ngay, có email,
      kể cả khi chưa cấu hình SePay; lần thử mã thứ 11 trong một phút → 429.
- [ ] **Step 3:** FAIL → viết. Khóa dòng coupon `FOR UPDATE` trước khi đếm; lượt đã dùng = đơn `paid` + đơn `pending` còn hạn. Chỉ tính giới hạn thử mã khi giỏ có mã. → PASS.
- [ ] **Step 4:** OpenAPI, `make api-client`, commit `feat(api): exam bundles and discount codes`.

### Task 8: Combo và mã giảm giá (web)

**Files:** Create `app/quan-tri/combo/{page,Bundles}.tsx`, `app/quan-tri/ma-giam-gia/{page,Coupons}.tsx` · Modify `Shop.tsx`, `Cart.tsx`, `AdminShell.tsx`

- [ ] **Step 1:** Trang combo: chọn đề đang bán, đặt giá, hiện "Mua lẻ {tổng}" để cô so sánh, bật/tắt bán.
- [ ] **Step 2:** Trang mã giảm giá: mã, giảm % hoặc số tiền, hạn dùng (`<input type="datetime-local">`), số lượt, đã dùng bao nhiêu, bật/tắt.
- [ ] **Step 3:** Cửa hàng hiện combo trước, liệt kê đề bên trong; giá mua lẻ gạch ngang chỉ hiện khi cao hơn giá combo. Giỏ có ô mã giảm giá và câu "Bạn đã có {đề}; giá combo không đổi."
- [ ] **Step 4:** Chạy thật ở 390 và 1440px: mua combo với mã 10%, và một đơn 0đ. Commit `feat(web): bundles and discount codes`.

### Task 9: PDF đóng dấu và MP3

**Files:** Create `internal/shop/{stamp,download}.go`, `stamp_test.go`, `internal/shop/testdata/*.pdf` (tự tạo, không dùng sách) · Modify `go.mod`, `internal/app/{app,paid_exam_test}.go`,
`docs/openapi.yaml`, `Purchases.tsx`

**Interfaces — Produces:** `func Stamp(pdf []byte, label string) ([]byte, error)`; `GET /v1/exams/{id}/pdf` (`application/pdf`); `GET /v1/exams/{id}/audio` → `[{name, url}]`.

- [ ] **Step 1: Thử thư viện trước.** `go get github.com/pdfcpu/pdfcpu@v0.16.4`. Trong thư mục scratchpad, đóng dấu một PDF chữ và một PDF scan khoảng 40 MB; mở xem từng loại, đo thời gian và bộ
      nhớ. **Dừng và báo người dùng** nếu file hỏng, dấu không hiện trên trang scan, quá 20 giây hoặc quá 500 MB.
- [ ] **Step 2: `TestStamp`:** số trang không đổi; mọi trang có dấu; nhãn có `%`, xuống dòng hoặc ký tự ngoài ASCII không gây lỗi (thay bằng `?`); PDF hỏng hoặc có mật khẩu → lỗi, không trả byte nào.
- [ ] **Step 3: `TestDownloads`:** chưa mua → 404; đã mua → PDF có dấu, `Content-Disposition: attachment`, `Cache-Control: private, no-store`; đóng dấu lỗi → 500 và body không phải PDF; đề không có
      PDF → 404; lượt thứ 11 trong một giờ → 429; hoàn tiền xong → 404; client đọc chậm quá `WriteTimeout` (đặt 1 giây trong test) vẫn nhận đủ byte; MP3 không trùng nhau, chưa mua → 404.
- [ ] **Step 4:** FAIL → viết. Nhãn là `email · mã đơn` (giáo viên: `email · bản xem thử`). Semaphore 1 lượt, chờ theo `r.Context()`. Trước khi ghi, gọi
      `http.NewResponseController(w).SetWriteDeadline(now + 10 phút)`. → PASS.
- [ ] **Step 5:** Khi lưu đề, thử `Stamp` luôn file cô vừa tải lên; không được → 422 "Không đóng dấu được file PDF này (có thể đang đặt mật khẩu). Cô xuất lại PDF rồi tải lên."
- [ ] **Step 6:** `/de-da-mua` có nút "Tải PDF" (tải qua `browserApi`, `parseAs: 'blob'`, để phiên tự gia hạn) và "Tải MP3", kèm câu "File có in email của bạn, vui lòng không chia sẻ."
- [ ] **Step 7:** Commit `feat: stamped PDF and MP3 downloads for buyers`.

### Task 10: Rà soát bảo mật và bàn giao

**Files:** Create `docs/thanh-toan-sepay.md`, `docs/decisions/0004-sepay.md` · Modify `docs/{architecture,progress}.md`, `README.md`, `CLAUDE.md`

- [ ] **Step 1: Quét rò rỉ tự động:** `TestPaidExamNeverLeaks` gắn một chuỗi bí mật vào câu hỏi, đáp án, lời giải, transcript, tên file audio và PDF của đề bán, rồi gọi **mọi** route GET trong router bằng
      khách và học sinh chưa mua. Không phản hồi nào chứa chuỗi đó. Route mới sau này tự được kiểm.
- [ ] **Step 2:** Chạy skill `security-review` trên toàn nhánh. Sửa mọi lỗi liên quan tiền, quyền xem và file; ghi lại phần chấp nhận.
- [ ] **Step 3: Hướng dẫn cài đặt SePay:** Test mode; HMAC-SHA256; URL `https://<tên miền>/api/v1/webhooks/sepay`; bật gửi lại khi không nhận 2xx; mã thanh toán tiền tố `MN`, hậu tố đúng 8, "Số và chữ";
      tài khoản ảo; nên dùng tài khoản ngân hàng riêng để tiền cá nhân của cô không lẫn vào "Cần xử lý"; đổi khóa khi lộ; bucket riêng trên S3/R2 phải tắt truy cập công khai.
- [ ] **Step 4:** Chạy `docker compose -f docker-compose.prod.yml config -q` với giá trị giả, `make build`, `make test`, `make lint`. Sửa chỗ `CLAUDE.md` ghi "bán hàng là Phase 2".
- [ ] **Step 5:** Ghi `docs/progress.md`: phần đã kiểm thật, phần chỉ kiểm bằng test, và danh sách trước khi mở bán (spec mục 14). Commit `docs: SePay setup guide and paid exams handover`.

## Cần người dùng làm

- Tự điền `SEPAY_*` vào `.env` và biến môi trường máy chủ. Không gửi khóa vào chat.
- Cho biết ngân hàng của cô và email hoàn tiền (chưa có vẫn làm được hết các task).
- Trước khi mở bán: chuyển thử một giao dịch thật, và hoàn tất MST, chính sách, thông báo Bộ Công Thương.
