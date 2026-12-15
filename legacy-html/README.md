# Ms.Nhung English — website (bản HTML + Tailwind)

Mở `index.html` bằng trình duyệt là chạy, không cần cài gì (cần có mạng để tải Tailwind và font Nunito).

## Các trang
| File | Nội dung |
|---|---|
| `index.html` | Trang chủ: banner, giới thiệu, chương trình học, cộng đồng, phòng thi thử, form kiểm tra trình độ, giáo viên, thành tích học viên, từ vựng |
| `phong-thi.html` | Danh sách đề, lọc theo kỹ năng/trình độ, tìm kiếm, lịch sử làm bài |
| `lam-bai.html?id=...` | Làm bài: đếm giờ, đánh dấu câu, nộp bài, chấm điểm, giải thích từng câu |
| `tu-vung.html` | Flashcard lật thẻ, nghe phát âm, danh sách từ, kiểm tra nhanh |
| `quan-tri.html` | Cô tạo/sửa/xóa đề, nhập nhanh nhiều câu dán từ Word, sao lưu ra file |

## Sửa nhanh
- **Hotline, email, địa chỉ, tên công ty, MST**: `assets/js/layout.js` → object `SITE` ở đầu file.
- **Menu**: `assets/js/layout.js` → `NAV`.
- **Màu thương hiệu**: `assets/js/tw-config.js`.
- **Đề mẫu & bộ từ vựng**: `assets/js/data.js`.
- **Ảnh**: ảnh minh họa đang lấy từ Unsplash (miễn phí, được dùng thương mại), khai báo tập trung ở object `IMG` trong `assets/js/data.js`. Muốn dùng ảnh riêng: chép ảnh vào `assets/img/` rồi đổi URL tương ứng thành `assets/img/ten-anh.jpg`.
- **Giáo viên / thành tích học viên**: mảng `TEACHERS` và `STUDENTS` cuối `index.html`, thêm `photo: 'assets/img/...'` để hiện ảnh thật. Chỉ đăng thành tích thật, có sự đồng ý của học viên.

## Định dạng nhập nhanh đề (trang Quản trị)
```
1. She ___ to school every day.
A. go
*B. goes
C. going
D. gone
Giải thích: Chủ ngữ số ít → goes.

2. I have lived here ___ 2019.
A. for
*B. since
```
Dấu `*` đánh dấu đáp án đúng, các câu cách nhau 1 dòng trống.

## Lưu ý trước khi chạy thật
- Đề cô tạo và kết quả học viên hiện lưu **trong trình duyệt** (localStorage), chỉ để thử. Bản chạy thật cần backend (đăng nhập, lưu đề trên máy chủ, thanh toán khóa học).
- Trang `quan-tri.html` chưa có mật khẩu — đừng đưa lên mạng ở dạng này.
- Khi lên production, build Tailwind thành file CSS thay cho script CDN.
- Hồ sơ thông báo website TMĐT với Bộ Công Thương (online.gov.vn) cần: thông tin chủ sở hữu ở footer, chính sách bảo mật, điều khoản, chính sách thanh toán/hoàn tiền — footer đã chừa sẵn link và chỗ gắn logo.
