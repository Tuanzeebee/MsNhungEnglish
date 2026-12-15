# ADR 0001 — Chọn stack

- **Trạng thái:** Đã chốt (theo yêu cầu dự án, 2026-12-15)
- **Quyết định:** Go (chi, pgx/v5, sqlc, goose, slog) · PostgreSQL · MinIO/S3 · Next.js App Router + Tailwind · Expo + NativeWind · OpenAPI 3 → openapi-typescript · Docker Compose + Makefile · GitHub Actions.

## Ghi chú khi dựng (những điểm lệch so với yêu cầu ban đầu)

1. **TypeScript:** bản mới nhất là 7.x nhưng `typescript-eslint` và `eslint-config-next` chỉ hỗ trợ `<6.1`. Dùng bản create-next-app chọn (5.x/6.0) cho đến khi hệ sinh thái hỗ trợ TS 7.
2. **pnpm qua corepack:** Node 25+ không còn đi kèm corepack ⇒ cài bằng `npm i -g corepack`.
3. **NativeWind 4.x (bản ổn định) cần Tailwind v3**, còn web dùng Tailwind v4. Token màu đặt ở một nơi (`packages/tokens`) để hai bên dùng chung, không phụ thuộc phiên bản Tailwind. Chuyển sang NativeWind 5 khi ra bản ổn định.
4. **Client API:** `openapi-typescript` chỉ sinh kiểu; dùng thêm `openapi-fetch` (cùng tác giả, ~6 kB) để có hàm gọi API có kiểu.
5. **MinIO → SeaweedFS khi dev:** xem ADR 0002 (cần duyệt).
6. **goose:** dùng dạng thư viện, nhúng migration vào binary, chạy bằng `go run ./cmd/api migrate …` ⇒ máy chỉ có Docker vẫn migrate được (qua container `api`).
