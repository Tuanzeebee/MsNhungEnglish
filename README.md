# Ms.Nhung English — nền tảng học tiếng Anh

Website + app cho trung tâm tiếng Anh Ms.Nhung English:

- **Giai đoạn 1:** cô Nhung đăng đề trắc nghiệm; học viên làm bài có đếm giờ, chấm điểm ở máy chủ, xem giải thích; học từ vựng bằng flashcard; form đăng ký kiểm tra trình độ.
- **Giai đoạn 2 (chưa làm):** bán khóa học online, thanh toán VNPay/MoMo, video bài giảng.

## Yêu cầu

| Công cụ                           | Phiên bản                                                                                     |
| --------------------------------- | --------------------------------------------------------------------------------------------- |
| Docker Desktop (Windows cần WSL2) | mới nhất                                                                                      |
| Go                                | 1.26+                                                                                         |
| Node.js                           | 22+ · pnpm qua corepack (`npm i -g corepack && corepack enable pnpm`)                         |
| make                              | Windows: `choco install make` hoặc `winget install GnuWin32.Make` (Makefile tự dùng Git Bash) |
| sqlc, goose, air, golangci-lint   | xem `docs/architecture.md` → Công cụ                                                          |

## Chạy nhanh

```bash
pnpm install    # cài thư viện JS + cài git hook (lefthook)
make dev        # tạo .env từ .env.example, bật toàn bộ dịch vụ, chạy migration
                # → mở .env, đặt SEED_TEACHER_PASSWORD (tối thiểu 8 ký tự), rồi:
make seed       # nạp dữ liệu MẪU + tài khoản giáo viên + học viên mẫu
make help       # xem tất cả lệnh
```

Lần đầu `make dev` mất vài phút (tải image, cài thư viện trong container). Đăng nhập giáo viên bằng `SEED_TEACHER_EMAIL` / `SEED_TEACHER_PASSWORD` trong `.env`, vào **Quản trị** để tạo đề. Học viên mẫu (chỉ có ở môi trường dev): `hocsinh01`…`hocsinh05@example.com` và `sinhvien01`…`sinhvien05@example.com`, dùng chung mật khẩu `SEED_TEACHER_PASSWORD`.

| Dịch vụ                    | Địa chỉ                                          |
| -------------------------- | ------------------------------------------------ |
| Website                    | http://localhost:3000                            |
| API                        | http://localhost:8080/healthz                    |
| Mailpit (xem email gửi đi) | http://localhost:8025                            |
| S3 dev (SeaweedFS)         | http://localhost:9000 · UI http://localhost:9334 |

## Cấu trúc

```
apps/api          Backend Go (chi, pgx, sqlc, goose)
apps/web          Website Next.js
apps/mobile       App Expo (React Native)
packages/api-client  Client TypeScript sinh từ docs/openapi.yaml
packages/tokens   Màu, font, khung trang dùng chung web + mobile
docs/             Kiến trúc, OpenAPI, quyết định (ADR), tiến độ
infra/docker/     Dockerfile + cấu hình phụ
legacy-html/      Bản HTML đã duyệt giao diện — KHÔNG sửa
```

Chi tiết kiến trúc: [`docs/architecture.md`](docs/architecture.md).

## Công việc hằng ngày

| Việc                         | Lệnh                                                                            |
| ---------------------------- | ------------------------------------------------------------------------------- |
| Xem log một dịch vụ          | `make logs s=api` (hoặc `web`, `postgres`…)                                     |
| Thêm/sửa bảng dữ liệu        | tạo file trong `apps/api/db/migrations/`, rồi `make migrate`                    |
| Sửa câu SQL                  | sửa `apps/api/db/queries/*.sql`, rồi `make sqlc`                                |
| Đổi API                      | sửa code Go + `docs/openapi.yaml`, rồi `make api-client`                        |
| Nhập đề từ file văn bản      | `make import-exam f=de.txt title="..." skill=Grammar level="Cơ bản" minutes=15` |
| Chạy app điện thoại          | `make mobile`, quét QR bằng Expo Go (xem `apps/mobile/README.md`)               |
| Chụp màn hình web 390/1440px | `pnpm --filter web screenshot` (ảnh vào `screenshots/`)                         |
| Kiểm tra trước khi commit    | `make test` · `make lint` · `make fmt`                                          |

## Chất lượng code

- **Git hook (lefthook):** mỗi lần commit tự kiểm tra gofmt, golangci-lint (nếu máy có cài), prettier, eslint, typecheck web/mobile, và chặn sửa `legacy-html/`. Cài tự động khi `pnpm install`.
- **CI (GitHub Actions, `.github/workflows/ci.yml`):** lint + test Go với Postgres thật, kiểm tra file sinh tự động (tokens, api-client), prettier, eslint, typecheck, build web, build 2 Docker image (không push).
- **Claude Code:** cấu hình trong `CLAUDE.md`, `.claude/` (hook bảo vệ file bí mật, skill, subagent).

## Triển khai (tham khảo)

`make build` tạo image `msnhung-api:local` và `msnhung-web:local`. File mẫu `docker-compose.prod.yml` cho một máy chủ VPS: điền biến môi trường thật trên máy chủ (không commit), đặt HTTPS phía trước (Caddy/Nginx/Cloudflare), chạy `docker compose -f docker-compose.prod.yml run --rm api migrate up` mỗi lần cập nhật. File audio, ảnh để trên Cloudflare R2: xem `docs/cloudflare-r2.md`.

Giới hạn tần suất (đăng nhập/đăng ký 100 lần/phút mỗi IP để cả lớp dùng chung Wi-Fi vẫn vào được, riêng mỗi tài khoản 10 lần/phút mỗi IP; form đăng ký kiểm tra 5 lần/phút mỗi IP) lấy IP từ phần tử **cuối** của `X-Forwarded-For`. Reverse proxy phía trước phải nối IP thật của khách vào header này (Nginx: `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;`, Caddy và Cloudflare làm sẵn). Thiếu bước này, người dùng có thể giả header để vượt giới hạn. Cổng 8080 của API chỉ nên mở cho app mobile qua cùng reverse proxy đó.

## Trước khi đưa lên mạng

- Điền thông tin thật trong `apps/web/lib/site.ts` (tên hộ kinh doanh/công ty, MST, địa chỉ, hotline, mạng xã hội).
- Hoàn thiện 3 trang chính sách (đang là khung có `[...]`), nhờ luật sư rà soát, rồi mới thông báo website với Bộ Công Thương.
- Thay ảnh minh họa (Unsplash) bằng ảnh thật trong `apps/web/lib/images.ts`, thêm thông tin giáo viên và thành tích học viên **thật** (có đồng ý).
- Thay icon/splash của app trong `apps/mobile/assets/images/`.
- Xóa hoặc ẩn đề mẫu (`is_sample`), đặt `JWT_SECRET` ngẫu nhiên ≥ 32 ký tự, `COOKIE_SECURE=true`.
