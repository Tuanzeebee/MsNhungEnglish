# ADR 0002 — Lưu file khi dev: SeaweedFS thay cho MinIO (CẦN CHỦ DỰ ÁN DUYỆT)

- **Trạng thái:** Đề xuất, đang dùng tạm (2026-12-15)
- **Bối cảnh:** Stack đã chốt dùng MinIO cho môi trường dev. Khi dựng Phase 4, image `minio/minio` (Docker Hub) và `quay.io/minio/minio` đều **không còn tải được**: MinIO đã ngừng phát hành bản build/ảnh Docker cho bản community. Không có image thì `make dev` không chạy được.
- **Quyết định tạm:** dùng **SeaweedFS** (`chrislusf/seaweedfs`, Apache-2.0) bật cổng S3 làm dịch vụ `s3` trong `docker-compose.yml`. Cổng `9000` trên máy vẫn là S3 API, nên `.env` và code không phải đổi.
- **Vì sao ít rủi ro:** backend chỉ dùng giao thức S3 (thư viện `minio-go` là client S3 chung, chạy được với AWS S3, Cloudflare R2, SeaweedFS…). Production vẫn dự kiến dùng S3/R2. Đổi dịch vụ dev chỉ là đổi một khối trong `docker-compose.yml`.

## Lựa chọn khác (nếu không muốn SeaweedFS)

| Lựa chọn                                 | Ghi chú                                                      |
| ---------------------------------------- | ------------------------------------------------------------ |
| Build MinIO từ mã nguồn trong Dockerfile | Vẫn là MinIO (AGPL), nhưng build lâu và tự bảo trì phiên bản |
| Garage (`dxflrs/garage`)                 | Nhẹ, S3-compatible, cần thêm bước tạo key/bucket             |
| Cloudflare R2 bucket riêng cho dev       | Giống production nhất, cần mạng + tài khoản                  |

Duyệt xong thì đổi trạng thái ADR này thành "Đã chốt".
