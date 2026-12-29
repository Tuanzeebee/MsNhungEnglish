# Quản lý đề, trộn câu và nhập đề tự soạn — Design

Ngày: 2026-12-20 · Trạng thái: chờ duyệt

## 1. Mục tiêu

Cô Nhung nói trang quản trị "hơi khó xài": form tạo đề và danh sách đề nằm chung một trang, danh sách bị ép vào cột hẹp
bên phải. Cô cũng muốn tạo đề từ những gì đã nhập, và nhập được file đề không phải sách ETS.

Ba phần, làm theo thứ tự, mỗi phần một nhóm commit:

| Phần | Việc                                                                                      | Đổi API/DB             |
| ---- | ----------------------------------------------------------------------------------------- | ---------------------- |
| A    | Trang **Quản lý đề** riêng; nút **Tạo đề mới** mở trang tạo/sửa đề riêng                  | Không                  |
| B    | **Lấy câu từ đề có sẵn**: chọn nhóm câu từ nhiều đề (VD Test 3, Test 6) ghép thành đề mới | Không                  |
| C    | **Nhập đề từ file**: sách TOEIC của NXB khác (C1) và đề cô tự soạn (C2)                   | C2: migration + worker |

Thành công khi:

- Cô vào Quản trị thấy ngay danh sách đề đủ rộng, tìm được đề theo tên (gõ không dấu cũng ra), bấm một nút để tạo đề mới.
- Cô ghép được một đề luyện 30 câu từ Part 5 của Test 3 và Part 7 của Test 6 mà không phải gõ lại câu nào; học viên làm được
  đề đó, kể cả nhóm câu nghe.
- Cô tải lên một file PDF đề ngữ pháp tự soạn, AI tách ra bản nháp, cô duyệt và đăng như đề ETS.

## 2. Phần A — Trang Quản lý đề

### 2.1 Đường dẫn

| Đường dẫn              | Trang                                                          |
| ---------------------- | -------------------------------------------------------------- |
| `/quan-tri`            | Danh sách đề (Quản lý đề)                                      |
| `/quan-tri/de/moi`     | Tạo đề mới (form trống)                                        |
| `/quan-tri/de/{id}`    | Sửa đề `{id}` (form nạp từ `GET /v1/manage/exams/{id}`)        |
| `/quan-tri/nhap-de...` | Giữ nguyên đường dẫn, đổi tên mục thành "Nhập đề từ file" (C1) |

Thanh bên: "Quản lý đề" sáng khi ở `/quan-tri` và `/quan-tri/de/*`.

### 2.2 Trang danh sách

- Đầu trang: tiêu đề "Quản lý đề", nút chính **Tạo đề mới** (→ `/quan-tri/de/moi`), nút phụ **Nhập đề từ file**
  (→ `/quan-tri/nhap-de`).
- Ô tìm theo tên đề, không phân biệt hoa thường và dấu ("de so 1" tìm ra "Đề số 1").
- Lọc theo kỹ năng (Tất cả + các kỹ năng đang có đề) và trạng thái (Tất cả / Đã đăng / Nháp).
- Từ `md`: bảng với cột Tên đề · Kỹ năng · Số câu · Thời gian · Trạng thái · thao tác. Dưới `md`: mỗi đề một thẻ.
- Trạng thái: "Đã đăng" hoặc "Nháp"; thêm nhãn "Đề mẫu" (`is_sample`) như hiện nay.
- Thao tác: **Sửa** (→ `/quan-tri/de/{id}`), **Xem thử**, **Kết quả**, **Xóa** (bấm hai lần, như hiện nay).
- Thứ tự: như API trả (mới nhất trước).
- Rỗng: "Chưa có đề nào. Bấm Tạo đề mới để bắt đầu." Lọc ra rỗng: "Không có đề nào khớp."
- Dữ liệu: `GET /v1/exams` như hiện nay (giáo viên nhận cả đề nháp).

### 2.3 Trang tạo/sửa đề

- Form hiện có (thông tin đề, nhóm câu, câu hỏi, "Nhập nhanh nhiều câu (dán từ Word)") chuyển sang nguyên vẹn, rộng hết
  khung 1140px vì không còn cột danh sách.
- Đầu trang: link "← Quản lý đề", tiêu đề "Tạo đề mới" hoặc "Sửa đề". Bỏ nút "Làm mới form" (đề mới là trang mới).
- Lưu đề mới thành công: chuyển sang `/quan-tri/de/{id}` (dùng `router.replace`), báo "Đã lưu…" như hiện nay.
- Mở `/quan-tri/de/{id}` không tồn tại: "Không tìm thấy đề." và link về danh sách.
- Sửa đề có học viên đã làm: giữ cảnh báo hiện có (sửa đề đã đăng vẫn hoãn, xem spec 2026-12-18 mục 6).

### 2.4 Tách code

`ExamAdmin.tsx` (700 dòng) tách thành trang danh sách và trang form; các component con (`SectionEditor`,
`QuestionEditor`, `BulkImport`) chuyển theo form, không đổi hành vi. Hàm lọc danh sách là hàm thuần có test.

## 3. Phần B — Lấy câu từ đề có sẵn

### 3.1 Cách dùng

- Trang tạo/sửa đề có nút **Lấy câu từ đề có sẵn** cạnh "Thêm nhóm câu".
- Bấm mở một hộp thoại (`<dialog>`, toàn màn hình trên điện thoại):
  1. Chọn đề nguồn trong danh sách (mọi đề trừ đề đang sửa).
  2. Danh sách nhóm câu của đề đó, mỗi dòng một ô chọn: "Part 5 · Câu 101", "Part 7 · Câu 147–149" (đề không có Part:
     "Nhóm 1 · Câu 1"), kèm 80 ký tự đầu của bài đọc hoặc câu hỏi đầu. Có nút "Chọn cả Part n" cho mỗi Part.
  3. Nút **Thêm {k} nhóm vào đề**: chép các nhóm đã chọn vào cuối form, đóng hộp thoại, báo "Đã thêm k nhóm (m câu) từ
     {tên đề nguồn}."
- Lặp lại với đề nguồn khác để trộn. Sau đó cô sửa, xoá, lưu như mọi nhóm câu khác.

### 3.2 Quy tắc chép

- Đọc đề nguồn bằng `GET /v1/manage/exams/{id}` (có đáp án, lời giải).
- Mỗi nhóm chép: `part`, `passage`, `image_urls`, `transcript`, các câu (đề bài, lời giải, lựa chọn và đáp án đúng).
  Là bản chép: sửa đề mới không ảnh hưởng đề nguồn. File ảnh/audio trên S3 dùng chung (không bao giờ bị xoá).
- Audio: nhóm nguồn có `audio_start_ms`/`audio_end_ms` và đề nguồn có `audio_url` thì nhóm chép có
  `audio_url` = audio của đề nguồn, giữ hai mốc. Nhóm nguồn có `audio_url` riêng thì giữ nguyên.
- Số câu: khi thêm nhóm chép, bỏ `number` của **mọi** câu trong form (đề trộn đánh số lại từ 1 theo vị trí; hai Test
  đều có câu 147 nên giữ số sẽ trùng). Báo thêm: "Đề trộn được đánh số lại từ câu 1."
- Không đổi API: lưu bằng `POST /v1/exams` / `PUT /v1/exams/{id}` như hiện nay, server kiểm tra như mọi đề.

### 3.3 Học viên làm đề trộn

- Nhóm có `audio_url` riêng **và** hai mốc: phát bằng `ClipPlayer` (chỉ đoạn của nhóm, nút "Nghe lại"), ở cả Thi thật và
  Ôn luyện, thay cho thẻ `<audio>` phát cả file. Trang kết quả cũng vậy.
- Đề không có `audio_url` chung thì không có "audio phát một lần theo nhóm": học viên tự bấm nghe từng nhóm. Chấp nhận vì
  là đề luyện. Chữ ở thẻ Thi thật: chỉ nói "Audio phát một lần…" khi đề có `audio_url` chung và có Part 1–4; còn lại
  ghi "{total} câu · {minutes} phút, có đồng hồ đếm giờ."
- Đề hiện có không đổi hành vi: nhóm không có `audio_url` riêng vẫn dùng audio chung như trước.

## 4. Phần C — Nhập đề từ file

### 4.1 C1: Sách TOEIC của NXB khác

- Đổi tên mục "Nhập đề ETS" thành **"Nhập đề từ file"** (thanh bên, tiêu đề trang, link quay lại).
- Ba loại hiện có đổi nhãn thành "TOEIC – Reading", "TOEIC – Listening", "TOEIC – Cả sách"; ghi chú: "Dùng được cho
  sách TOEIC của NXB khác nếu đánh số câu 1–200 như đề thật."
- Không đổi worker. Cô thử một cuốn thật (tốn lượt AI) để biết có cần sửa gì không; sửa (nếu có) là việc sau.

### 4.2 C2: Đề cô tự soạn

**Tải lên.** Loại thứ tư **"Đề tự soạn"** trên trang nhập: chọn file PDF hoặc ảnh (đề, thêm trang đáp án nếu có) và tên
đề. Ghi chú: "File Word: trong Word chọn Lưu thành PDF rồi tải lên." Không nhận `.docx` trực tiếp (worker đọc trang bằng
PyMuPDF, không mở được Word).

**DB/API.** Migration `00012_import_custom.sql`: thêm `custom` vào CHECK của `import_books.kind`. API nhận
`kind = custom`; `docs/openapi.yaml` thêm giá trị vào enum.

**Worker.** Một đề tự soạn là một "Test" số 1:

1. Mọi trang của mọi file thuộc Test 1 (không tìm "Test N"). Vai trò trang (câu hỏi, đáp án) vẫn do bản đồ trang hiện có
   quyết định.
2. Đọc trang câu hỏi bằng reader hiện có, đổi câu mở đầu prompt thành "one page of an English test or exercise"
   (TOEIC giữ nguyên prompt cũ).
3. Ghép nhóm: mỗi câu một nhóm; các câu cùng một bài đọc (khối `passage` phủ từ 2 câu) thành một nhóm, có chữ bài đọc và
   ảnh cắt; ảnh (`picture`) gắn vào nhóm chứa câu đầu của nó. Không có Part. Giữ số in trên trang.
4. Đáp án: đọc trang đáp án bằng reader hiện có (Test 1); câu thiếu đáp án để AI giải và gắn cờ như đề TOEIC hiện nay.
5. Bản nháp: `skill = "Grammar"`, `level = "Cơ bản"`, `minutes` = số câu (tối thiểu 10, tối đa 300),
   `visibility = "members"`, không audio, tên = tên cô nhập. Báo thiếu câu theo khoảng 1…số lớn nhất đã đọc.
   Không có cờ riêng của TOEIC (ảnh Part 1, đủ 4 lựa chọn vẫn kiểm).
6. Đề tự soạn có hơn 200 câu: các câu sau câu 200 không có `number` hợp lệ; báo "Đề quá 200 câu, cô tách thành hai đề."

**Duyệt bản nháp.** `DraftReview` thêm hàng sửa **Kỹ năng · Trình độ · Thời gian (phút)** cho mọi bản nháp (đề ETS cũng
dùng được). Nhóm không có Part hiện "Nhóm câu {first}" thay cho "Chưa rõ Part" khi kỹ năng không phải TOEIC. Trang sách
của đề tự soạn ghi "Đề" thay cho "Test 1".

**Đăng.** Như hiện nay (`Publish` kiểm tra bằng `Validate`; đề không phải TOEIC không cần Part).

## 5. Kiểm thử

- A: test hàm lọc (bỏ dấu, kỹ năng, trạng thái) trong `make test-web`; trình duyệt 390/1440px: danh sách, tạo đề mới →
  lưu → URL đổi sang `/quan-tri/de/{id}`, sửa, xoá.
- B: test hàm chép nhóm (audio, bỏ số câu, giữ đáp án/lời giải, không đụng đề nguồn); test chọn nguồn audio cho nhóm
  (`clipOf`); trình duyệt: ghép Part 5 của Test 3 + Part 3 của một đề khác, lưu, học viên làm (nghe được nhóm Part 3),
  nộp, xem kết quả.
- C1: chỉ đổi chữ; kiểm bằng trình duyệt.
- C2: test Go (`kind = custom` được nhận; migration up → down → up qua test setup); test worker (gắn Test 1, ghép nhóm có
  bài đọc, bản nháp tự soạn, prompt); trình duyệt với worker thật **chỉ khi người dùng cho phép tốn lượt AI**, nếu không
  thì bằng bản nháp giả lập.

## 6. Không làm trong đợt này

- Ngân hàng câu hỏi riêng (bảng mới, gắn thẻ chủ đề), kéo thả sắp xếp nhóm câu.
- Nhận file Word trực tiếp; đề tự soạn dạng điền từ, tự luận.
- "Audio phát một lần" cho đề trộn.
- Sửa đề đã đăng mà giữ kết quả cũ (vẫn hoãn).

## 7. Giả định chờ xác nhận

1. Đề tự soạn mặc định kỹ năng Grammar, chỉ thành viên xem được; cô đổi lúc duyệt.
2. Đề trộn luôn đánh số lại từ 1.
3. Đề trộn có phần nghe cho học viên nghe lại từng nhóm, kể cả Thi thật.
4. File Word phải lưu thành PDF trước khi tải lên.
