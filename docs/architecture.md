# Kiến trúc

## Tổng quan

```
 Trình duyệt ──► Next.js (apps/web) ──/api/* (rewrite)──► Go API (apps/api) ──► PostgreSQL
 App Expo ───────────────────────────── HTTPS + Bearer ──►        │           └► S3 (audio, ảnh)
                                                                   └► SMTP (Mailpit khi dev)
```

- **Web** gọi API qua rewrite `/api/*` của Next.js nên cookie đăng nhập (httpOnly) là cookie cùng site. Trang công khai render phía server (SEO); server component gọi thẳng `API_INTERNAL_URL` và chuyển tiếp cookie.
- **Lưu file:** chuẩn S3. Dev dùng SeaweedFS (MinIO đã ngừng phát hành image, xem ADR 0002), production dùng S3/R2. Upload bằng presigned URL: client `PUT` thẳng lên S3.
- **Mobile** gọi thẳng API, gửi `Authorization: Bearer <access token>`, lưu refresh token trong SecureStore.
- **Hợp đồng API** là `docs/openapi.yaml`. `make api-client` sinh kiểu TypeScript vào `packages/api-client`, dùng chung cho web và mobile. Một test Go kiểm tra mọi route trong router đều có trong OpenAPI và ngược lại.

## Backend (apps/api)

- `cmd/api`: một binary, nhiều lệnh: `serve` (mặc định), `migrate up|down|status|reset`, `seed`.
- `internal/<domain>`: mỗi domain (auth, exam, attempt, vocab, lead, user, storage) có `service.go` (logic, gọi sqlc) và `handler.go` (HTTP).
- `internal/store`: code do sqlc sinh, là lớp repository.
- `db/migrations`: migration goose (nhúng vào binary bằng `embed`). `db/queries`: SQL cho sqlc. `db/seed`: dữ liệu mẫu.
- Chấm điểm luôn ở server: `GET /v1/exams/{id}` không bao giờ trả đáp án; `POST /v1/attempts/{id}/submit` chấm dựa trên `started_at` lưu ở server.

## Xác thực

- Mật khẩu băm bằng argon2id.
- Access token JWT (HS256, mặc định 15 phút) + refresh token ngẫu nhiên, lưu dạng SHA-256 trong bảng `refresh_tokens`, **xoay vòng** mỗi lần refresh. Dùng lại refresh token đã thu hồi ⇒ thu hồi toàn bộ phiên của người dùng đó.
- Web: token nằm trong cookie httpOnly, `SameSite=Lax`. Mobile: token trong body, gửi lại qua header (`X-Client: mobile`).
- Vai trò: `admin`, `teacher`, `student`. Chỉ teacher/admin được tạo, sửa, xóa, nhập đề.

## Công cụ

| Việc          | Công cụ                                               | Cài                                                                     |
| ------------- | ----------------------------------------------------- | ----------------------------------------------------------------------- |
| Sinh code SQL | sqlc                                                  | `go install github.com/sqlc-dev/sqlc/cmd/sqlc@latest`                   |
| Migration     | goose (thư viện, chạy qua `go run ./cmd/api migrate`) | CLI tùy chọn: `go install github.com/pressly/goose/v3/cmd/goose@latest` |
| Hot reload    | air                                                   | `go install github.com/air-verse/air@latest` (container dev đã có sẵn)  |
| Lint Go       | golangci-lint                                         | `winget install GolangCI.golangci-lint` / `brew install golangci-lint`  |
