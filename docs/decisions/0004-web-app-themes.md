# ADR 0004 — Web app có 3 giao diện, đổi bằng biến CSS

- **Trạng thái:** Đã chốt (2026-12-28)
- **Bối cảnh:** Sau khi đăng nhập, học sinh dùng chung giao diện với trang giới thiệu. Chủ dự án duyệt ba bản mẫu (Atlas, Orbit nền tối, Tide) và muốn học sinh tự đổi giao diện, hình nền; khu quản trị theo Tide; nội dung trang giới thiệu giữ nguyên.

## Quyết định

1. **Một bộ tên class, ba bộ giá trị.** `packages/tokens` sinh biến CSS cho từng giao diện, `data-theme` trên khung `#app` chọn bộ nào. Trang không cần biết đang ở giao diện nào; chỉ `/hoc` có ba bố cục riêng.
2. **Lưu lựa chọn trong tài khoản** (`users.theme`, `users.background`, `PUT /v1/me/look`). Danh sách hợp lệ nằm trong Go, thêm hình nền không cần migration. Trình duyệt giữ một bản sao để vẽ đúng ngay khi mở trang.
3. **XP, cấp, chuỗi ngày, huy hiệu không lưu riêng** mà tính từ `attempts` và `user_known_words` mỗi lần hỏi. Không có số nào phải đồng bộ, đổi cách tính là áp dụng cho cả dữ liệu cũ. Bỏ đánh dấu một từ chỉ ghi `removed_at` để giữ ngày học.
4. **`/` vẫn là trang giới thiệu cho khách**; người có cookie đăng nhập được chuyển sang `/hoc` (cô giáo sang `/quan-tri`). Người đã đăng nhập xem trang giới thiệu ở `/gioi-thieu`, canonical trỏ về `/`.

## Hệ quả

- Mỗi trang học sinh phải xem ở cả ba giao diện. `scripts/shots.mjs` và `scripts/check-contrast.mjs` làm việc này với API giả, không cần Docker.
- `bg-white` là màu nền thẻ của giao diện, không phải lúc nào cũng trắng. Chỗ phải trắng thật (mã QR) ghi thẳng màu trắng; khối tối dùng `bg-solid`.
- Cô xóa một kho từ thì từ đã thuộc trong kho đó mất theo, nên XP của học sinh có thể giảm.
- App mobile vẫn dùng bảng màu cũ (`colors`).
