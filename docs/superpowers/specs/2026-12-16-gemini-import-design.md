# Nhập đề ETS bằng Gemini (thay OCR) — thiết kế

Ngày: 2026-12-16 · Thay phần đọc đề của spec `2026-12-15-ets-import-design.md` (A4). Các phần còn lại của spec cũ giữ
nguyên: hàng đợi, bản nháp, màn hình duyệt, mốc audio (whisper), nút Gemini kiểm tra / Dịch lời giải, Đăng đề.

## 1. Vì sao đổi

Đề ETS chỉ nhập một lần. Dây chuyền OCR (Tesseract + luật tách câu) vừa chậm vừa sai: đo lần cuối chỉ 86–91% câu
không cờ, và cuốn `ETS 2023 LC.pdf` (cả 10 đề Listening trong một file) bị bỏ qua vì không nằm trong thư mục Test.
Gemini đọc ảnh trang đề tốt hơn nhiều (đọc thử: 9/9 câu một trang Part 3 đúng chữ, đúng chữ cái lựa chọn; 100/100 ô
một lưới đáp án).

Quyết định của cô/chủ dự án (đã chốt):

- Chỉ dùng Gemini. **Bỏ hẳn Tesseract**; không có `GEMINI_API_KEY` thì không nhập được đề (báo rõ trên trang).
- Nhận cả thư mục, file zip, **một PDF cả cuốn** (AI tự tách theo Test) hoặc **một PDF một đề**. File đáp án/lời giải
  tải riêng để ghép vào đề đã có: để phần 2 (nhập từ nguồn khác).
- Cách đọc: **lập bản đồ trước, rồi đọc từng trang** (gọi dần từng lượt).
- Mốc audio vẫn dùng whisper trên máy. Dịch lời giải vẫn là nút bấm tay.
- Khóa Gemini đang ở **gói free**: phải chịu được giới hạn mỗi phút và mỗi ngày.

Ngoài phạm vi (phần 2, 3 sau): nhập đề từ nguồn khác, kho câu hỏi dùng chung, bài ôn ghép từ kho.

## 2. Luồng xử lý

```
Tải lên (web) ──► việc của sách (worker) ──────────────► việc của từng đề (worker) ──► bản nháp (như cũ)
                  1. xếp file                              1. đọc trang câu hỏi
                  2. lập bản đồ trang mỗi PDF/ảnh          2. đọc đáp án (lưới, chữ đánh dấu)
                  3. tạo bản nháp cho mỗi Test             3. đọc transcript
                                                           4. cắt ảnh theo khung Gemini trả
                                                           5. mốc audio (whisper)
```

### 2.1 Xếp file (thuần, không gọi Gemini)

- Âm thanh (`.mp3 .m4a .wav`) trong thư mục `Test N` → audio của Test N. Âm thanh ngoài thư mục Test → không nhận ra.
- PDF và ảnh (`.pdf .jpg .jpeg .png .webp`) → loại `doc`, `test_no` = số thư mục Test, hoặc 0 nếu nằm ngoài thư mục
  Test (tài liệu cả cuốn). Tên file không còn quyết định loại (tên file ETS không đáng tin).
- File trùng nội dung (sha256) ở nhiều thư mục → giữ một bản, `test_no` 0 (như cũ). Rác macOS bị bỏ (như cũ).
- Còn lại → danh sách "không nhận ra".

### 2.2 Bản đồ trang (mỗi file `doc`)

Trang được render như cũ (200 dpi, bản quét ngang hai trang sách được cắt đôi), gửi bản thu nhỏ (cạnh dài 640 px)
theo lô **20 trang mỗi lượt**. Gemini trả mỗi trang:

- `role`: `skip` (bìa, giới thiệu, mục lục, phiếu tô, trang trống) · `divider` (trang ngăn "TEST 0N") · `questions` ·
  `transcript` · `solution` (lời giải có đánh dấu đáp án) · `answer_key` (lưới đáp án).
- `test_no` của số in trên trang (nếu có), `tests`: các Test có lưới đáp án trên trang (với `answer_key`).
- `rotation`: số độ cần xoay theo chiều kim đồng hồ để trang đứng thẳng (0/90/180/270), thay cho Tesseract OSD.

Gán Test cho trang (luật, có test):

1. File nằm trong thư mục `Test N` → mọi trang thuộc Test N.
2. Ngược lại, trang `divider` đặt "Test hiện tại"; các trang sau thuộc Test đó tới trang ngăn kế tiếp.
3. Trước trang ngăn đầu tiên: dùng `test_no` Gemini đọc trên trang; không có thì trang bị bỏ.
   (Đọc thử: Gemini gán nhầm trang hướng dẫn thành Test 15, nên số của trang ngăn được tin hơn số trên trang.)

Bản đồ lưu vào `files[].pages` của sách: `[{index, role, test_no, tests, rotation}]`. Bản nháp được tạo cho mọi Test
có thư mục hoặc có trang câu hỏi/transcript/lời giải.

### 2.3 Đọc một đề

Mỗi trang là một lượt gọi (trang có trong bộ nhớ đệm thì không gọi lại, xem 3.2):

- **Trang câu hỏi** → `questions[{number, prompt, options[{letter, text}], unclear, box_2d}]` và
  `blocks[{first, last, kind: picture|passage, box_2d, text}]`. Lựa chọn được đặt đúng ô theo chữ cái in trên đề
  (thiếu "(A)" thì ô A rỗng và bị cờ, như bản sửa review). Part 2 không in chữ: câu 7–31 là câu giữ chỗ A/B/C như cũ.
- **Lưới đáp án**: mỗi lưới của Test này là **một lượt riêng** ("chỉ đọc lưới TEST N", trả 100 ô dạng `"1 B"`). Đọc
  cả trang một lượt bị cắt giữa chừng (đọc thử: 113/400 ô). Trang đáp án dùng chung nên mỗi lưới chỉ gọi một lần cho
  cả cuốn nhờ bộ nhớ đệm.
- **Transcript / lời giải** → `segments[{first, last, text}]` (chỉ transcript) và
  `marked[{number, letter}]`: đáp án được đánh dấu (đỏ, đậm, khoanh, hoặc ghi "정답/Answer").

Ghép đề (thuần, có test):

- Part theo số câu: 1–6 P1 · 7–31 P2 · 32–70 P3 · 71–100 P4 · 101–130 P5 · 131–146 P6 · 147–200 P7.
- Nhóm câu: P1, P2, P5 mỗi câu một nhóm; P3, P4 nhóm 3 câu (từ 32, từ 71); P6 nhóm 4 câu (từ 131); P7 theo
  `first–last` của đoạn văn (không có đoạn văn thì mỗi câu một nhóm).
- Một số câu đọc được ở hai nơi (đề trong thư mục Test và cuốn LC): ưu tiên file trong thư mục Test, rồi tới file cả
  cuốn; trong một file thì lấy lần đọc đầu.
- Ảnh: P1 khung ảnh có số câu; P3/P4 hình/bảng; P6/P7 đoạn văn (ảnh + chữ). Khung `box_2d` là
  `[ymin, xmin, ymax, xmax]` thang 0–1000 (đã kiểm tra), đổi ra pixel trên trang 200 dpi và chừa lề 1,5%.
- Transcript theo nhóm: đoạn `first–last` gắn vào nhóm có câu đầu nằm trong đoạn.
- Đáp án: lưới đáp án là nguồn 1, chữ đánh dấu trong transcript/lời giải là nguồn 2; `merge_answers` giữ nguyên
  (hai nguồn lệch → cờ; một nguồn → cờ trừ khi lưới đủ 200 ô; không có → cờ).
- Cờ: `unclear` → `low_conf` "Câu N: chữ chưa rõ, cô xem lại với ảnh gốc." (nút Gemini kiểm tra vẫn gỡ được cờ này);
  thiếu câu → `missing_question`; thiếu ảnh P1 / hình P3–4 → `missing_photo`; thiếu audio → `missing_file`; số lựa
  chọn ≠ 4 hoặc có ô rỗng → `option_count`.
- Định dạng bản nháp, `sources[]` (khung câu hỏi cho màn hình duyệt và Gemini kiểm tra), `pages` giữ nguyên.

## 3. Gọi Gemini

### 3.1 Model và cách gọi

- Model mặc định `gemini-3.5-flash` (`GEMINI_MODEL` đổi được). Đọc thử: `gemini-2.5-flash` trả 404 với khóa free,
  `gemini-flash-latest` treo, `gemini-3.5-flash` trả lời 3 giây với câu ngắn, 25–60 giây với một trang ảnh.
- `thinkingLevel: low` (mức `minimal` đọc lưới đáp án sai độ dài).
- Timeout 300 giây mỗi lượt (lô 36 trang quá 60 giây và cả 240 giây với model treo).
- Gọi song song tối đa `GEMINI_CONCURRENCY` lượt (mặc định 3), mỗi lượt bắt đầu cách nhau ít nhất
  `GEMINI_MIN_INTERVAL` giây (mặc định 4). Gói trả phí có thể tăng hai số này.

### 3.2 Bộ nhớ đệm

Kết quả mỗi lượt lưu theo khóa `sha256(model + phiên bản prompt + loại lượt + tham số + byte ảnh)`: worker lưu trên
S3 (`imports/cache/<khóa>.json`), script đo lưu ở thư mục `--cache`. Chạy lại đề, đọc tiếp sau khi hết lượt, hay mười
đề dùng chung một trang đáp án đều không gọi lại trang đã đọc.

### 3.3 Hết lượt (429) và lỗi mạng

- 429 có `retryDelay` ngắn (giới hạn mỗi phút) → chờ đúng thời gian đó rồi gọi lại (tối đa 5 lần).
- 429 vì hết lượt trong ngày (quota theo ngày, hoặc `retryDelay` > 10 phút) → dừng việc đang làm **không coi là lỗi**:
  bản nháp (hoặc sách) trở về `queued` với dòng nhắc "Gemini đã hết lượt miễn phí hôm nay; máy sẽ tự đọc tiếp lúc
  HH:MM, phần đã đọc được giữ lại." và chỉ được nhận lại sau thời điểm đó (1 giờ sau, hoặc theo `retryDelay`).
- 5xx, timeout, lỗi kết nối → gọi lại sau 2 s, 8 s, 30 s; vẫn lỗi thì trang đó lỗi: bản nháp `failed`, "Bấm Đọc lại".
- Nút Gemini kiểm tra / Dịch lời giải dùng cùng cách gọi này.

### 3.4 Trần số lượt

Script đo có `--max-calls` (mặc định 200); lượt lấy từ bộ nhớ đệm không tính. Chạm trần thì dừng và in số đã đo.

## 4. Thay đổi ngoài worker

- **API**: `POST /v1/imports` trả 409 "Chưa cấu hình Gemini (GEMINI_API_KEY), chưa nhập đề được." khi không có khóa
  (server quyết, không chỉ ẩn nút). Mô tả `ImportFile.kind` cập nhật (`audio`, `doc`), thêm `ImportFile.pages`.
  Hàng đợi: bản nháp/sách `queued` có `heartbeat_at` trong tương lai thì chưa được nhận (dùng cho 3.3).
- **Web**: trang tải lên báo "Chưa cấu hình Gemini" và khóa nút khi không có khóa; chữ "OCR" đổi thành "Gemini đọc"
  ("Chạy lại OCR" → "Đọc lại"; "Đoạn văn (chữ OCR)" → "Đoạn văn (chữ máy đọc)").
- **Docker**: bỏ `tesseract-ocr`, `pytesseract`.

## 5. Bỏ đi

`worker/parse.py`, `worker/ocr.py`, `crops.photo_boxes/lines_boxes`, phần đọc lưới đáp án và chữ đỏ/đậm bằng OCR
trong `answers.py` (giữ `merge_answers`), `pages.upright` (Tesseract OSD), và các test tương ứng.

## 6. Kiểm thử

- Mọi phần thuần có test: xếp file, gán Test cho trang, ghép đề (part, nhóm, ưu tiên nguồn, ảnh, transcript, cờ),
  đổi khung 0–1000 → pixel, nhận diện 429 ngắn/dài, bộ nhớ đệm, trần số lượt.
- Gọi Gemini chỉ test bằng `httpx.MockTransport`/hàm giả; dữ liệu test là chữ tự viết, không dùng nội dung ETS.
- Hàng đợi: test DB cho "chưa tới giờ thì chưa nhận".
- Đo thật (đã được đồng ý, trần 200 lượt, gói free): lập bản đồ `ETS 2023 LC.pdf`, đọc Test 3 và Test 6 bằng
  `scripts/accuracy.py` với cùng thước đo cũ để so với OCR (Test 3 91,0%; Test 6 86,5% câu không cờ / 95,3% khớp).
  Kết quả đo không commit.

## 7. Rủi ro

- **Gói free**: Google có thể dùng nội dung gửi lên để cải thiện sản phẩm; giới hạn theo ngày làm một cuốn sách mất
  nhiều ngày (bộ nhớ đệm và tự đọc tiếp giảm thiệt hại). Khuyên bật thanh toán trước khi nhập cả sách.
- Gemini có thể bịa chữ khi trang mờ: cờ `unclear`, hai nguồn đáp án và màn hình duyệt vẫn là lớp chặn cuối.
- Model đổi tên/ngừng (đã gặp với 2.5): đổi bằng `GEMINI_MODEL`, không cần sửa code.
