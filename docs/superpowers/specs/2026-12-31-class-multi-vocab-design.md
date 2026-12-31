# Thiết kế: Nhiều kho từ cho một lớp và kho từ cộng đồng

Ngày: 2026-12-31 · Trạng thái: đã duyệt trong chat, làm liền một mạch · Chỉ làm web

## 1. Mục tiêu

Nhiều lớp học theo trình độ (ví dụ B1), mỗi trình độ có nhiều chủ đề. Trước đây một lớp chỉ gắn được một kho và có một
mốc. Bây giờ:

- Mọi kho nằm trong một thư viện chung. **Gắn kho vào lớp** thì học sinh lớp đó thấy và học được ngay; cô gắn từng kho
  lúc vào dạy hoặc gắn hết từ đầu. Không có nút khóa/mở riêng.
- Bật **Công khai** cho một kho thì mọi người học được ở `/tu-vung` (kho cộng đồng). Chỉ cô và trợ giảng làm được.
- Một kho dùng được cho nhiều lớp và công khai cùng lúc. Sửa một lần là mọi nơi đều đổi; dấu "Đã nhớ" gắn với từng từ
  nên dùng chung.

## 2. Quyết định đã chốt với người dùng

| Chủ đề        | Quyết định                                                      |
| ------------- | --------------------------------------------------------------- |
| Cách kiểm     | Mỗi kho trong lớp có mốc riêng, cô chọn chủ đề muốn kiểm        |
| Gắn kho       | Tích chọn, lọc theo trình độ A1–C2 (kho được để trống trình độ) |
| Cộng đồng     | Chỉ cô / trợ giảng công khai kho. Học sinh không tự đăng        |
| Học sinh thấy | Tất cả kho đang gắn với lớp                                     |

## 3. Dữ liệu (migration 00022)

- `vocab_sets.level`: `''` hoặc `A1`…`C2`.
- `class_vocab_sets (class_id, vocab_set_id, position, progress)`: thay cho `classes.vocab_set_id` và
  `classes.progress`. Kho đang gắn với lớp thì không xóa được.
- `class_sessions.vocab_set_id`: buổi đó kiểm kho nào. Xóa kho thì dòng lịch sử vẫn còn, cột này thành trống.
- Lớp đang có được chuyển sang, giữ kho, mốc và lịch sử. Lùi migration chỉ giữ được kho đầu tiên của mỗi lớp.

## 4. Quy tắc (server quyết định)

- **Kho đang học** của lớp: kho của buổi thường gần nhất nếu còn gắn và chưa học hết; không thì kho chưa hết đầu tiên;
  học hết cả thì không có.
- Sửa lớp mà không gửi `vocab_set_ids` thì giữ nguyên các kho. Có gửi thì chỉ thêm và bớt phần khác, kho ở lại giữ mốc.
- Gỡ kho khỏi lớp thì mất mốc của kho đó trong lớp, lịch sử buổi vẫn còn. Web hỏi lại khi mốc lớn hơn 0.
- Kết thúc buổi, bỏ cách từ và chống bấm trùng trong 30 giây đều tính theo từng kho.
- Xóa từ trong một kho chỉ dịch mốc và lịch sử của kho đó.
- Học sinh chỉ tải được từ của kho đang gắn với lớp mình; còn lại nhận 404.
- Bộ từ mẫu (`is_sample`) không hiện trong thư viện của cô và không sửa được.

## 5. API

| Route                                            | Việc                                                         |
| ------------------------------------------------ | ------------------------------------------------------------ |
| `PUT /v1/manage/vocab-sets/{id}`                 | Mới: đổi tên, trình độ, công khai                            |
| `POST /v1/manage/vocab-sets`                     | Nhận thêm `level`                                            |
| `POST` / `PUT /v1/manage/classes…`               | `vocab_set_ids` thay cho `vocab_set_id`; `PUT` bỏ `progress` |
| `PUT /v1/manage/classes/{id}/vocab-sets/{setId}` | Mới: sửa mốc của một kho trong lớp                           |
| `POST /v1/manage/classes/{id}/sessions`          | Nhận thêm `vocab_set_id`                                     |
| `GET /v1/classes/{id}`                           | Trả danh sách kho, không kèm từ                              |
| `GET /v1/classes/{id}/vocab-sets/{setId}`        | Mới: từ của một kho trong lớp                                |

Mọi câu trả về lớp có `vocab_sets` (id, tên, trình độ, số từ, mốc) và `current_set_id`.

## 6. Không làm

Học sinh tự đăng kho, trộn nhiều kho trong một buổi, kéo thả thứ tự kho (thứ tự theo lúc cô tích), app điện thoại.

## 7. Các bước

1. Migration, SQL, Go (kho, lớp), test tích hợp, OpenAPI, client.
2. Web quản trị: thông tin kho, chọn nhiều kho, trang lớp, màn hình kiểm tra.
3. Web học sinh: `/lop-cua-toi`, `/tu-vung`.
4. Kiểm: `make test`, `make lint`, build, Chrome ở 390px và 1440px với API và Postgres thật.
