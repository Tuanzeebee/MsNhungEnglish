# Thiết kế: Sinh viên làm đề sau khi cô duyệt

Ngày: 2026-12-18 · Trạng thái: đã duyệt 2026-12-20, trừ phần hoãn ở mục 6 · Phạm vi: web + API (app mobile làm sau)

## 1. Mục tiêu

Cô duyệt xong một đề nhập từ sách và bấm "Tạo đề". Từ lúc đó:

- sinh viên làm đề mà không mất bài, không lạc số câu, đọc được bài đọc cạnh câu hỏi;
- nộp bài xong, sinh viên thấy ngay câu nào đúng, câu nào sai theo file đáp án của cô;
- cô xem được ai đã làm và được mấy điểm.

Luồng hiện có (Phòng thi → chọn Thi thật / Ôn luyện → làm bài → kết quả theo Part) giữ nguyên. Đây là bản vá các chỗ
thiếu, không làm lại giao diện.

## 2. Các thay đổi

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

### 2.4 Sửa đề đã đăng: hoãn (mục 6)

### 2.5 Trang kết quả

- Có lọc **Tất cả / Chỉ câu sai** (câu bỏ trống là câu sai) và lọc theo Part.
- Mỗi câu ghi đáp án đúng và đáp án sinh viên đã chọn, như hiện tại. Lời giải từng câu: hoãn (mục 6).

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
| `QuestionInput`                          | thêm `number`, không bắt buộc                                                       |
| `PublicQuestion`, `ReviewQuestion`       | thêm `number`, luôn có (không lưu số thì lấy `position`)                            |
| `FullQuestion`                           | thêm `number`, có thể null                                                          |
| `GET /v1/manage/exams/{id}/attempts` mới | `{exam_title, attempts: [...]}`, chỉ giáo viên                                      |
| `GET /v1/attempts/{id}`                  | giáo viên xem được bài của học viên; thêm `student_name` (null khi là bài của mình) |

## 4. Kiểm thử

- **Go (DB thật):** số câu; phân quyền và nội dung bảng điểm.
- **Python:** bản nháp có `number`, và `number` còn nguyên sau khi AI sửa câu.
- **Web:** phần logic thuần (chia màn hình, lưu và khôi phục bài) test bằng node; trình duyệt thật ở 390, 1280 và
  1440px.
- Không cần gọi OpenAI.

## 5. Không làm trong đợt này

- Đề TOEIC trên app mobile, quy đổi điểm 5–990.
- Lưu bài lên server để đổi máy làm tiếp.
- Lớp học, giao đề theo lớp, thống kê câu nào nhiều người sai, xuất Excel.

## 6. Hoãn theo quyết định ngày 2026-12-20

Cô đã có sẵn file đáp án, nên hai phần này để sau:

- **Sửa đề đã đăng tại chỗ và chấm lại.** Cho tới khi làm: lưu lại một đề đã đăng vẫn xoá rồi tạo lại câu hỏi. Người
  đang làm không nộp được (`exam_changed`), bài đã nộp giữ điểm nhưng mất phần xem lại từng câu. Cần sửa đáp án thì sửa
  **trước khi** tạo đề.
- **AI viết lời giải** tự động và phần nhắc khi đề chưa có lời giải. Nút "Dịch lời giải" giữ như cũ.
