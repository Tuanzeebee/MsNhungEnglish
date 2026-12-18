# Thiết kế: Sinh viên làm đề sau khi cô duyệt

Ngày: 2026-12-18 · Trạng thái: chờ duyệt · Phạm vi: web + API (app mobile làm sau)

## 1. Mục tiêu

Cô duyệt xong một đề nhập từ sách và bấm "Tạo đề". Từ lúc đó:

- sinh viên làm đề mà không mất bài, không lạc số câu, đọc được bài đọc cạnh câu hỏi;
- cô sửa được đáp án sai sau khi đăng mà không làm hỏng bài của sinh viên;
- cô xem được ai đã làm và được mấy điểm.

Luồng hiện có (Phòng thi → chọn Thi thật / Ôn luyện → làm bài → kết quả theo Part) giữ nguyên. Đây là bản vá các chỗ
thiếu, không làm lại giao diện.

## 2. Bảy thay đổi

### 2.1 Không mất bài khi tải lại trang

- Trình duyệt tự lưu sau mỗi lần chọn đáp án, đánh dấu hoặc chuyển câu. Riêng vị trí audio lưu mỗi 5 giây.
- Mở lại đề thì thấy thẻ **"Bạn đang làm dở"**: đã làm mấy câu, còn bao nhiêu phút, với nút **Làm tiếp** và **Bỏ, làm
  lại từ đầu**.
- Đồng hồ vẫn chạy khi trang đã đóng. Hạn nộp do server giữ, đóng trang không được thêm giờ.
- Audio Thi thật phát tiếp từ chỗ đã lưu.
- Bài quá hạn thì bỏ và báo rõ, không cho làm tiếp.
- **Giới hạn:** chỉ lưu trên máy và trình duyệt đang dùng. Đổi máy thì không làm tiếp được.

### 2.2 Đúng số câu trong sách

- Mỗi câu lưu thêm `number` (số in trong sách). Đề chỉ có Reading là 101–200, đề thiếu câu 33 vẫn ghi 32 rồi 34.
- Đề tự soạn không có `number` thì đánh số 1, 2, 3… như hiện tại.
- Một đề thì **mọi câu đều có số hoặc không câu nào có số**. Số từ 1 đến 200 và không trùng.
- Bản nháp đã có: số câu nào worker đã ghi trong `sources` thì được lấy khi tạo đề, cô không phải đọc lại. Bản nháp cũ
  hơn không có số, và đề đã đăng, giữ cách đánh số theo vị trí.

### 2.3 Hiện cả nhóm câu

| Part      | Một màn hình gồm                                                                                                              |
| --------- | ----------------------------------------------------------------------------------------------------------------------------- |
| 1, 2, 5   | 1 câu, như hiện tại                                                                                                           |
| 3, 4      | Cả nhóm câu chung đoạn nghe, kèm biểu đồ nếu có                                                                               |
| 6, 7      | Bài đọc và mọi câu của bài. Từ 1280px: bài đọc bên trái cuộn riêng, câu hỏi bên phải. Dưới đó: bài đọc ở trên, câu hỏi ở dưới |
| Đề thường | 1 câu, như hiện tại                                                                                                           |

- Nút Trước / Tiếp chuyển cả nhóm. Bảng số câu chia theo Part, bấm số nào thì cuộn tới câu đó.

### 2.4 Sửa đề đã đăng

- Lưu đề thì **cập nhật tại chỗ**: câu và lựa chọn cũ giữ mã, chỉ thêm hoặc xoá phần cô thêm hoặc xoá.
- Cô đổi đáp án đúng thì **mọi bài đã nộp được chấm lại ngay**, điểm đổi theo.
- Xoá một câu thì câu đó không còn tính trong bài đã nộp (200 câu thành 199).
- Thêm một câu thì bài đã nộp giữ nguyên tổng cũ, câu mới không bị tính là bỏ trống.
- Người đang làm dở nộp được bình thường, chấm theo đáp án mới nhất. Câu đã bị xoá thì bỏ qua.
- Chỉ khi **không câu trả lời nào** còn thuộc đề mới báo "Đề vừa được giáo viên cập nhật".
- Bài nộp trước thay đổi này mà đã mất phần từng câu thì giữ điểm, kèm dòng "Đề đã được thay nên không còn phần xem
  lại từng câu".

### 2.5 Trang kết quả

- Có lọc **Tất cả / Chỉ câu sai** (câu bỏ trống là câu sai) và lọc theo Part.
- Đề mới nhập chưa có lời giải. Khi cô bấm "Tạo đề" mà còn câu chưa có lời giải, trang báo số câu thiếu và hỏi có đăng
  luôn không. Nút "Dịch lời giải" đổi tên thành **"AI viết lời giải"** cho đúng việc nó làm.
- Trang tổng quan sách có dòng nhắc tương tự cạnh nút "Đăng tất cả đề đã sạch".
- Không tự chạy AI viết lời giải, vì tốn tiền OpenAI và cô cần duyệt.

### 2.6 Ghi đúng loại đề

- Đề chỉ có Reading: bỏ câu "Audio phát một lần" và "nghe lại từng câu".
- Khách chưa đăng nhập mở link đề dành cho học viên: vẫn báo không tìm thấy (không lộ là đề có thật), thêm gợi ý đăng
  nhập. Đăng nhập xong quay lại đúng đề.

### 2.7 Bảng điểm cho cô

- Trong "Đề đã tạo", mỗi đề có thêm link **Kết quả**, mở `/quan-tri/ket-qua/{id}`.
- Bảng gồm: học viên (tên, email), chế độ (Thi thật / Ôn luyện Part …), điểm, thời gian làm, ngày nộp, trạng thái
  (Đã nộp / Đang làm / Không nộp). Mới nhất ở trên, tối đa 500 lượt.
- Chỉ liệt kê tài khoản học viên, không tính lượt cô tự làm thử.
- Học viên bấm "Bỏ, làm lại từ đầu" thì lượt cũ vẫn nằm trong bảng và thành "Không nộp" khi hết giờ.
- Bấm vào một lượt đã nộp thì xem đúng trang kết quả của sinh viên đó, có tiêu đề "Bài làm của …".
- Chỉ giáo viên và admin xem được. Sinh viên vẫn không xem được bài của nhau.
- Trang Chính sách bảo mật hiện chỉ ghi "hiển thị kết quả học tập của chính bạn", nên cần thêm ý giáo viên xem được kết
  quả để hướng dẫn.

## 3. Thay đổi API và DB

| Chỗ                                      | Thay đổi                                                                            |
| ---------------------------------------- | ----------------------------------------------------------------------------------- |
| Migration `00011_question_number.sql`    | `questions.number integer NULL CHECK (number BETWEEN 1 AND 200)`                    |
| `QuestionInput`                          | thêm `id` (chỉ dùng khi sửa) và `number`, đều không bắt buộc                        |
| `SectionInput`, `OptionInput`            | thêm `id`, không bắt buộc                                                           |
| `PublicQuestion`, `ReviewQuestion`       | thêm `number`, luôn có (không lưu số thì lấy `position`)                            |
| `FullQuestion`                           | thêm `number`, có thể null                                                          |
| `PUT /v1/exams/{id}`                     | cập nhật theo `id`; `id` không thuộc đề → 409 `exam_changed`                        |
| `GET /v1/manage/exams/{id}/attempts` mới | `{exam_title, attempts: [...]}`, chỉ giáo viên                                      |
| `GET /v1/attempts/{id}`                  | giáo viên xem được bài của học viên; thêm `student_name` (null khi là bài của mình) |

Không gửi `id` nào khi `PUT` thì kết quả như hiện tại: thay toàn bộ nội dung.

## 4. Kiểm thử

- **Go (DB thật):** số câu; sửa tại chỗ giữ mã; chấm lại khi đổi đáp án, xoá câu, thêm câu; người đang làm nộp sau khi
  sửa; phân quyền bảng điểm.
- **Python:** bản nháp có `number`, và `number` còn nguyên sau khi AI sửa câu.
- **Web:** phần logic thuần (chia màn hình, lưu và khôi phục bài) test bằng node; trình duyệt thật ở 390, 1280 và
  1440px.
- Không cần gọi OpenAI.

## 5. Không làm trong đợt này

- Đề TOEIC trên app mobile, quy đổi điểm 5–990.
- Lưu bài lên server để đổi máy làm tiếp.
- Lớp học, giao đề theo lớp, thống kê câu nào nhiều người sai, xuất Excel.
