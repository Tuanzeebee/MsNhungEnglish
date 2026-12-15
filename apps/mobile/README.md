# Ứng dụng di động Ms.Nhung English (Expo)

Ứng dụng cho học viên: xem đề, làm bài có đồng hồ, xem kết quả kèm giải thích, học flashcard có phát âm.

## Chạy thử

1. Bật backend: `make dev` (ở thư mục gốc repo).
2. `make mobile`, rồi quét mã QR bằng app **Expo Go** trên điện thoại (hoặc bấm `a` để mở Android emulator).
3. Điện thoại thật cần biết địa chỉ máy tính trong mạng LAN:
   `EXPO_PUBLIC_API_URL=http://<IP-máy-tính>:8080 pnpm --filter mobile start`

Hướng dẫn cho lập trình viên: xem `CLAUDE.md`.
