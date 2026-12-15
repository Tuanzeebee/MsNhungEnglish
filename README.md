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
make dev        # tạo .env từ .env.example, bật toàn bộ dịch vụ, chạy migration
make seed       # nạp dữ liệu MẪU + tài khoản giáo viên (đặt SEED_TEACHER_PASSWORD trong .env trước)
make help       # xem tất cả lệnh
```

| Dịch vụ                    | Địa chỉ                                          |
| -------------------------- | ------------------------------------------------ |
| Website                    | http://localhost:3000                            |
| API                        | http://localhost:8080/healthz                    |
| Mailpit (xem email gửi đi) | http://localhost:8025                            |
| S3 dev (SeaweedFS)         | http://localhost:9000 · UI http://localhost:9333 |

## Cấu trúc

```
apps/api          Backend Go (chi, pgx, sqlc, goose)
apps/web          Website Next.js
apps/mobile       App Expo (React Native)
packages/api-client  Client TypeScript sinh từ docs/openapi.yaml
docs/             Kiến trúc, OpenAPI, quyết định (ADR), tiến độ
infra/docker/     Dockerfile + cấu hình phụ
legacy-html/      Bản HTML đã duyệt giao diện — KHÔNG sửa
```

Chi tiết kiến trúc: [`docs/architecture.md`](docs/architecture.md).
