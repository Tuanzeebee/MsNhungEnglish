# Thiết kế: Nhập đề ETS (TOEIC) từ PDF scan + audio

Ngày: 2026-12-15 · Trạng thái: chờ duyệt · Phần A trong lộ trình A → C → B (xem cuối file)

## 1. Mục tiêu

Cô Nhung tải nguyên một cuốn sách đề (thư mục "Đề ETS 2023": PDF scan + MP3) lên trang quản trị. Hệ thống tự làm
hết: tách câu, đáp án, ảnh, bài đọc, mốc audio, rồi tạo sẵn đề nháp. Cô chỉ **duyệt các chỗ bị đánh dấu** rồi đăng.

- OCR miễn phí (Tesseract) làm 100% việc tách chữ để tiết kiệm chi phí.
- Gemini là lớp tùy chọn, chỉ dùng để sửa chỗ nghi ngờ và dịch lời giải sang tiếng Việt.
- "Đúng 100%" có được là nhờ bước cô duyệt, không phải nhờ OCR.

## 2. Hiện trạng tài liệu (đã khảo sát)

- Mọi PDF trong "Đề ETS 2023" là **ảnh scan, không có lớp chữ**. Có trang mang cờ `/Rotate` 90° hoặc 180°.
  PyMuPDF đã xoay trang đúng chiều khi chuyển thành ảnh.
- Transcript và Lời giải trộn tiếng Hàn với tiếng Anh. **Đáp án đúng được in chữ đỏ.**
- Bộ file không đều giữa các test:
  - Test 1 và Test 2 không có file ĐỀ;
  - Test 9 không có audio;
  - đáp án Reading chỉ có ở Test 2 (dạng .jpg), Test 9 và Test 10.
- File "ĐÁP ÁN LISTENING" giống hệt nhau (cùng md5) ở 8 thư mục, và đều là **một bảng đáp án chung cho nhiều test**
  (tiêu đề "실전 TEST 1", "TEST 2"…). Hai file "ĐÁP ÁN READING" cũng trùng nhau.
- `ETS 2023 LC.pdf` là cả cuốn sách LC (324 trang).
- Part 1 là ảnh, có 4 lựa chọn chỉ ghi chữ cái. Part 2 chỉ có audio, 3 lựa chọn. Câu chữ thật của các lựa chọn
  này chỉ có trong Transcript.
- Chạy thử Tesseract 5.5 (eng):
  - câu hỏi và lựa chọn đúng khoảng 99%, lỗi kiểu "ate/are", "Ina store";
  - bảng đáp án sai khoảng 5–10% ("2(0)", "460 (B)", "7%");
  - kết luận: đáp án bắt buộc phải đối chiếu từ hai nguồn.

## 3. Quyết định đã chốt

| Chủ đề         | Quyết định                                                                                                                                                                            |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hình thức      | Tính năng trên web: cô tự tải lên, server xử lý. Không phải công cụ chạy một lần.                                                                                                     |
| Cách tải lên   | Chọn **cả thư mục** (hoặc file .zip). Hệ thống tự phân loại file và tự tạo đề nháp cho mọi test.                                                                                      |
| Tiếng Hàn      | Bỏ. Chỉ giữ tiếng Anh: transcript và đáp án. Có nút **"Dịch lời giải sang tiếng Việt"** dùng Gemini, cô duyệt trước khi đăng.                                                         |
| Audio          | Hai chế độ: **Thi thật** (phát liên tục, không tua) và **Ôn luyện** (nghe lại từng nhóm câu)                                                                                          |
| Chia đề        | Mỗi test là **một đề 200 câu**, mỗi nhóm câu gắn số Part. Ôn luyện thì chọn Part, Thi thật thì làm đủ 200 câu trong 120 phút.                                                         |
| Ảnh và bài đọc | Câu hỏi và lựa chọn OCR ra chữ. Ảnh Part 1 và biểu đồ cắt từ trang scan, cô kéo chỉnh được. Bài đọc Part 6–7 **lưu cả chữ OCR lẫn ảnh gốc**: mặc định hiện chữ, có nút "Xem bản gốc". |
| Ai được xem    | Mọi đề có thêm ô `visibility`: Công khai / Đã đăng nhập. Đề ETS mặc định là Đã đăng nhập (vì bản quyền). Khi có phần C sẽ thêm "Theo lớp".                                            |
| AI             | **Chỉ Gemini.** Khóa đặt trong biến môi trường `GEMINI_API_KEY`. Không có khóa thì mọi nút AI tự ẩn.                                                                                  |
| Kiến trúc      | Thêm dịch vụ `ocr-worker` viết bằng Python. Hàng đợi là bảng Postgres (`FOR UPDATE SKIP LOCKED`), **không dùng RabbitMQ**: chỉ vài chục đề mỗi năm, không đáng chạy thêm một dịch vụ. |
| OCR            | Tesseract (eng + kor, kor chỉ dùng để nhận ra rồi bỏ các dòng tiếng Hàn). Chưa cần PaddleOCR.                                                                                         |

## 4. Luồng tổng thể

```
Cô (web /quan-tri)               API Go                         ocr-worker (Python)
1. Chọn thư mục sách,       ──►  presign từng file → S3
   đặt tên, bật/tắt              tạo import_book (queued)
   "Tự nhờ Gemini sửa"
                                                          ◄──  lấy import_book (SKIP LOCKED)
                                                               phân loại file, gom file trùng (sha256)
                                                               tạo import_draft cho mỗi test
                                                          ◄──  lấy từng import_draft
                                                               trang → ảnh → OCR → tách câu
                                                               cắt ảnh, đáp án 2 nguồn, mốc audio
                                                               (tuỳ chọn) Gemini sửa chỗ nghi ngờ
                                                               ghi draft jsonb + flags jsonb
2. Màn hình tổng quan    ◄──   trạng thái và % từng test
   cuốn sách
3. Duyệt chỗ nghi ngờ    ──►   lưu sửa đổi vào draft
   [Gemini kiểm tra] [Dịch]    xếp việc Gemini vào hàng đợi
4. "Tạo đề" / "Đăng tất  ──►   draft → exam.Input → kiểm tra như hiện tại
   cả đề sạch"                 → tạo exam (skill TOEIC, visibility members)
```

Bản nháp nằm trong `import_drafts.draft`. Chỉ khi cô bấm "Tạo đề" mới ghi vào `exams`/`questions`, qua đúng bước
kiểm tra `exam.Input` đang có. Chỉ có một chỗ kiểm tra dữ liệu và không có parser thứ hai cho định dạng đề.

Màn hình tổng quan một cuốn sách:

```
ETS 2023                                   [Đăng tất cả đề đã sạch]
Test 1   200 câu  ✔ sạch                  [Xem] [Đăng]
Test 2   200 câu  ⚠ 3 chỗ cần xem          [Duyệt]
Test 9   200 câu  ⛔ thiếu audio            [Tải audio]
```

## 5. Database

Mở rộng các bảng đang có. Có 1 migration cho đề và lượt làm bài, 1 migration cho bảng nhập.

| Bảng                    | Thêm                                                                                                                      | Ghi chú                                                                       |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `exams`                 | `visibility text NOT NULL DEFAULT 'public' CHECK (visibility IN ('public','members'))`                                    | Danh sách đề và `GET /v1/exams/{id}` lọc theo người xem                       |
|                         | `audio_url text`                                                                                                          | MP3 nguyên bài, dùng cho chế độ Thi thật                                      |
|                         | `skill` thêm `'TOEIC'`                                                                                                    | Giao diện hiện 2 chế độ khi skill = TOEIC                                     |
| `exam_sections`         | `part smallint CHECK (part BETWEEN 1 AND 7)`                                                                              | Một section là một nhóm câu dùng chung bài nghe hoặc bài đọc                  |
|                         | `image_urls text[] NOT NULL DEFAULT '{}'`                                                                                 | Ảnh Part 1, biểu đồ, ảnh gốc bài đọc (bài đôi, bài ba)                        |
|                         | `audio_start_ms int`, `audio_end_ms int`                                                                                  | Mốc để nghe lại ở chế độ Ôn luyện, phát trên file MP3 gốc, **không cắt file** |
|                         | `transcript text NOT NULL DEFAULT ''`                                                                                     | **Chỉ trả về trong kết quả sau khi nộp**, giống `explanation`                 |
| `attempts`              | `mode text NOT NULL DEFAULT 'exam' CHECK (mode IN ('exam','practice'))`, `parts smallint[]`                               | Ôn luyện thì chỉ chấm các câu thuộc `parts`                                   |
| `import_books` _(mới)_  | `id, title, status, auto_gemini bool, files jsonb, error text, created_by, created_at`                                    | `files` gồm đường dẫn S3, sha256, loại file, số test                          |
| `import_drafts` _(mới)_ | `id, book_id, test_no, status, progress, draft jsonb, flags jsonb, notes jsonb, heartbeat_at, error, exam_id, updated_at` | Mỗi dòng vừa là bản nháp vừa là một việc trong hàng đợi                       |

`status` của draft gồm `queued → running → ready → published`, cộng thêm `failed` và `gemini_queued`.

Part 1/2 có lựa chọn chỉ gồm chữ cái (`content` = "A", "B"…). Câu chữ thật của lựa chọn nằm trong `transcript`.

## 6. Trải nghiệm học viên (web)

- **Trang đề TOEIC:** có 2 thẻ chọn chế độ.
  - Thi thật: 200 câu, 120 phút, audio phát một lần.
  - Ôn luyện: chọn Part bằng checkbox, không giới hạn giờ (hạn chót phía server đặt rộng), nghe lại được từng nhóm.
- **Thi thật:**
  - Phần Listening phát `exams.audio_url` liên tục, câu hỏi tự chuyển theo mốc audio, học viên vẫn chọn câu khác được.
  - Đồng hồ do server quyết định, như hiện tại.
- **Ôn luyện:** mỗi nhóm câu có nút ▶ Nghe lại, phát từ `audio_start_ms` đến `audio_end_ms`. Bài đọc hiện chữ, có nút
  "Xem bản gốc".
- **Kết quả:**
  - Listening x/100 và Reading y/100, chi tiết theo từng Part.
  - Mỗi câu xem được transcript, lời giải, ảnh gốc, và nghe lại đoạn audio.

## 7. ocr-worker

Container Python 3.12 gồm: `tesseract-ocr` (eng, kor), PyMuPDF, opencv-python-headless, faster-whisper (`base.en`,
CPU int8).

- Worker chỉ đọc và ghi `import_books` / `import_drafts`. File đọc và ghi qua S3.
- Ảnh trang (JPEG 200 dpi) được lưu lên S3 cạnh ảnh đã cắt. Màn hình duyệt cần chúng để hiện ảnh gốc cạnh chữ OCR và để cô cắt lại ảnh.

Các bước:

1. **Phân loại file:**
   - nhận diện theo thư mục `Test N` và tên file (ĐỀ, ĐÁP ÁN … LISTENING/READING, Transcript, Lời giải LC/RC, AUDIO);
   - tên file phải chuẩn hoá Unicode NFC, vì tên tạo trên macOS ở dạng NFD;
   - file trùng (cùng sha256) chỉ xử lý một lần;
   - file đáp án chung được tách theo tiêu đề `TEST N`.
2. **Chuyển trang thành ảnh** ở 200 dpi. Dùng cờ `/Rotate`, Tesseract OSD làm dự phòng. Trang ngang chứa 2 trang sách
   thì cắt đôi.
3. **OCR dạng TSV** (có tọa độ và độ tin cậy từng chữ):
   - sắp lại 2 cột theo tọa độ x;
   - bỏ dòng có chữ Hàn;
   - tách theo các dấu hiệu `PART n`, `Questions X-Y refer to…`, số câu, và `(A)`–`(D)` (Part 2 là `(A)`–`(C)`).
4. **Cắt ảnh:**
   - ảnh Part 1 và biểu đồ là vùng lớn không có chữ (contour OpenCV);
   - ảnh gốc bài đọc là vùng từ dòng `Questions X-Y refer to` đến câu hỏi đầu tiên.
5. **Đáp án:**
   - nguồn 1: bảng đáp án, Tesseract với whitelist `ABCD()0-9`, kiểm tra đủ câu 1–100 cho mỗi test;
   - nguồn 2: chữ đỏ trong transcript và lời giải (lọc màu HSV, OCR vùng đỏ, lấy chữ cái lựa chọn);
   - hai nguồn khớp thì nhận, lệch thì đánh dấu.
6. **Thiếu file ĐỀ** (Test 1, Test 2): câu hỏi Listening lấy từ Transcript. Phần Reading thiếu thì đánh dấu đỏ
   "Thiếu file đề Reading".
7. **Audio:**
   - faster-whisper ghi lời kèm mốc thời gian từng từ;
   - tìm "Number N" (Part 1–2) và "Questions N through M" (Part 3–4);
   - mốc kết thúc của một nhóm bằng mốc bắt đầu của nhóm sau.
8. **Đánh dấu nghi ngờ** (`flags`) khi:
   - chữ có độ tin cậy dưới 70 trong câu hỏi hoặc lựa chọn;
   - đáp án lệch giữa hai nguồn hoặc bị thiếu;
   - thiếu số câu;
   - số lựa chọn sai;
   - Part 1 không có ảnh;
   - thiếu mốc audio;
   - thiếu file.

**Gemini** (chỉ chạy trong worker, chỉ khi có `GEMINI_API_KEY`):

- **Sửa chỗ nghi ngờ:**
  - Gửi ảnh cắt của câu cùng bản OCR, yêu cầu trả về JSON đã sửa theo schema cố định.
  - Gemini sửa gì thì ghi vào `notes`, ví dụ "Gemini đã sửa: ate → are".
  - Gemini xác nhận ổn thì gỡ dấu nghi ngờ.
  - Chạy tự động sau OCR nếu cô bật `auto_gemini`, hoặc khi cô bấm nút trên màn hình duyệt.
- **Dịch lời giải:** gửi transcript và lời giải tiếng Anh theo từng nhóm câu. Bản dịch tiếng Việt vào `explanation`
  và cô duyệt trước khi đăng.

**Xử lý lỗi:**

- Việc đang chạy mà `heartbeat_at` cũ hơn 10 phút thì tự trả về `queued`.
- Một test lỗi thì chuyển `failed`, kèm thông báo tiếng Việt và nút Chạy lại. Các test khác không bị ảnh hưởng.
- Gemini lỗi hoặc hết hạn mức: giữ kết quả OCR, dấu nghi ngờ vẫn còn, ghi chú "Gemini chưa kiểm tra được".
- "Tạo đề" mà dữ liệu sai thì lỗi chỉ thẳng vào câu bị sai, như bước kiểm tra hiện tại.

## 8. Màn hình duyệt (/quan-tri)

- **Tổng quan cuốn sách:** trạng thái từng test và nút **Đăng tất cả đề đã sạch**.
- **Duyệt một test:**
  - mặc định chỉ hiện câu bị đánh dấu, có nút xem toàn bộ;
  - mỗi câu hiện ảnh cắt gốc bên cạnh chữ OCR;
  - cô sửa được chữ, chọn đáp án, kéo khung cắt ảnh, chỉnh mốc audio (nút nghe thử);
  - nút [Gemini kiểm tra] và [Dịch lời giải] chỉ hiện khi có khóa.
- **Tạo đề:** `skill = TOEIC`, `visibility = members`, 120 phút.

## 9. Kiểm thử

- **Go:**
  - đề `members` bị ẩn với khách ở cả danh sách lẫn khi mở trực tiếp;
  - `transcript`, đáp án và lời giải không lọt ra trước khi nộp (mở rộng `TestPublicHidesAnswers`);
  - Ôn luyện chỉ chấm các `parts` đã chọn;
  - test router khớp openapi.
- **Python:**
  - các hàm tách câu, đáp án, lựa chọn và phân loại file là hàm thuần, test bằng chữ mẫu tự viết;
  - **không commit trang ETS** (có bản quyền).
- **Script `accuracy`:** chạy trên thư mục ETS thật ở máy dev, không commit. Báo bao nhiêu câu tách đủ, bao nhiêu
  đáp án hai nguồn khớp, bao nhiêu chỗ bị đánh dấu.
  - **Nghiệm thu:** Test 3 và Test 10 có ít nhất 95% câu không bị đánh dấu, đáp án hai nguồn khớp ít nhất 98%.
- **Web:** typecheck. Chạy thật trên trình duyệt: tải thư mục, duyệt, đăng, rồi làm đề ở cả 2 chế độ.

## 10. Giai đoạn

Mỗi giai đoạn là một commit và một checkpoint.

| #   | Giai đoạn                                                                                    | Kết quả                           |
| --- | -------------------------------------------------------------------------------------------- | --------------------------------- |
| A1  | Migration + API: visibility, trường TOEIC, chế độ làm bài, openapi + api-client              | Cô tạo tay được đề TOEIC          |
| A2  | Web học viên: giao diện TOEIC 2 chế độ + kết quả theo Part                                   | Học viên làm được đề TOEIC        |
| A3  | `ocr-worker` + hàng đợi + tải cả thư mục + phân loại file + trang tiến độ                    | Tải sách lên là thấy các bản nháp |
| A4  | Dây chuyền OCR: chuyển trang, xoay, OCR, tách câu, cắt ảnh, đáp án 2 nguồn + script accuracy | Bản nháp có đủ nội dung           |
| A5  | Mốc audio bằng whisper                                                                       | Ôn luyện nghe lại được từng câu   |
| A6  | Màn hình duyệt + Tạo đề + Đăng tất cả đề sạch                                                | Cô tự đưa được 10 đề ETS lên      |
| A7  | Gemini: sửa chỗ nghi ngờ + dịch lời giải                                                     | Bớt việc cho cô                   |

**Triển khai production:** quy định repo không cho Claude sửa `docker-compose.prod.yml`. A3 thêm `ocr-worker` vào
compose dùng khi phát triển, và ghi hướng dẫn trong `docs/` để chủ repo tự thêm vào production.

## 11. Việc để sau (backlog), cần rà lại và làm sau

- [ ] **Quy đổi điểm TOEIC (5–990):** mỗi đề có bảng quy đổi riêng và không được bịa số liệu. Lúc đầu chỉ hiện số câu
      đúng. Khi cô nhập bảng quy đổi trong sách thì thêm.
- [ ] **App mobile cho đề TOEIC:** web làm trước. App hiện vẫn mở được đề nhưng chưa có giao diện TOEIC (2 chế độ,
      audio, ảnh). Làm khi web đã ổn.
- [ ] **Chặn tua audio ở chế độ Thi thật:** hiện chỉ chặn trên giao diện, người cố tình vẫn lách được. Chấp nhận được
      vì đây là luyện thi, không phải thi lấy chứng chỉ.

## 12. Lộ trình các phần còn lại (spec riêng sau khi A xong)

- **C. Lớp học + kiểm tra từ vựng:**
  - tạo lớp, xếp học viên vào lớp, giao bộ từ cho lớp;
  - mỗi buổi cô kiểm tra N từ (khoảng 20 từ, tùy cô), hệ thống nhớ lớp đã kiểm tra những từ nào để buổi sau
    lấy từ khác;
  - kiểm tra bù cho học viên vắng hoặc vào sau, chọn lại từ những từ lớp đã kiểm tra;
  - thêm `visibility` "Theo lớp" cho đề.
- **B. Từ vựng từ PDF + tạo động lực:**
  - tải `từ vựng.pdf` lên → flashcard (đã có) + nút phát âm + bấm để xem nghĩa;
  - bài kiểm tra cuối buổi;
  - bảng xếp hạng tuần theo lớp (thưởng trà sữa).
  - Ghi chú khảo sát: `từ vựng.pdf` có lớp chữ (64 trang), nhưng chữ lấy ra bị lỗi dấu tiếng Việt và ký hiệu IPA.
    Bảng 5 cột (STT + từ | nghĩa | từ cùng họ | từ loại + IPA | ví dụ) và các cột lệch dòng, nên cần cách xử lý
    riêng.
