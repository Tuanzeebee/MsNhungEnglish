# ocr-worker: nhập sách đề ETS

`apps/ocr-worker` là một service Python chạy nền. Ở trang **Quản trị → Nhập đề ETS** (`/quan-tri/nhap-de`), giáo viên
chọn một trong ba loại (cột `import_books.kind`):

| Loại      | File cần có                            | Bản nháp                                            |
| --------- | -------------------------------------- | --------------------------------------------------- |
| Reading   | File đề; đáp án nếu có                 | Câu 101–200, 75 phút                                |
| Listening | File đề và 1 file audio; đáp án nếu có | Câu 1–100, 45 phút                                  |
| Cả sách   | Thư mục, `.zip` hoặc PDF cả sách       | Mỗi Test 200 câu; không có audio thì chỉ có Reading |

Với Reading/Listening, file không cần nằm trong thư mục `Test N`: worker lấy số Test in nhiều nhất trên các trang đề (không
có thì theo bảng đáp án, không có nữa thì là Test 1) và gom đề, đáp án, audio về Test đó. File đề có nhiều trang mở đầu
"TEST 0N" thì vẫn tách từng Test, và audio bị liệt kê lại vì không biết của Test nào.

Worker gửi ảnh trang cho **OpenAI** đọc (vì sao: ADR
0003), nên bắt buộc có `OPENAI_API_KEY`; không có khóa thì API trả 409 và web khoá nút tải lên.

1. **Xếp file:** audio (`.mp3/.m4a/.wav`) phải nằm trong thư mục `Test N`. Mọi PDF/ảnh (`.pdf/.jpg/.jpeg/.png/.webp`)
   là "tài liệu": nằm trong `Test N` thì thuộc Test đó, nằm ngoài (vd. `ETS 2023 LC.pdf` cả sách) thì dùng chung.
   File trùng nội dung ở nhiều Test (bảng đáp án chung) chỉ giữ một bản. Tên file không quyết định gì nữa.
   File khác (docx, heic…) được liệt kê để cô xem.
2. **Bản đồ trang:** AI xem ảnh nhỏ của mọi trang (20 trang một lần gọi) và nói trang nào là đề, transcript,
   lời giải, bảng đáp án, trang mở đầu "TEST 0N" hay trang bỏ qua (giới thiệu, phiếu tô trống…). Trang thuộc Test nào:
   file trong thư mục `Test N` → Test N; file chung → theo trang mở đầu "TEST 0N" gần nhất phía trước; trước trang mở
   đầu đầu tiên → theo số Test in trên trang. Mỗi Test tìm được thành một bản nháp.
3. **Đọc từng trang của Test** (4 trang cùng lúc): trang đề → câu hỏi, lựa chọn theo đúng chữ A–D, khung ảnh/bài
   đọc; bảng đáp án → đọc riêng lưới của Test đó; transcript/lời giải → lời thoại và đáp án được đánh dấu. Part và
   nhóm câu suy ra từ số câu (1–6, 7–31, 32–70 theo bộ 3, 71–100 theo bộ 3, 101–130, 131–146 theo bộ 4, 147–200 theo
   bài đọc). Một câu đọc được ở cả file trong thư mục Test và file cả sách thì lấy bản trong thư mục Test.
4. **Tạo bản nháp:** mỗi Test thành một bản nháp đề 200 câu. Chữ AI đánh dấu chưa chắc → cờ "Câu N: chữ chưa rõ,
   cô xem lại với ảnh gốc."; thiếu lựa chọn, đáp án lệch giữa hai nguồn, thiếu ảnh Part 1… cũng được gắn cờ. Bản nháp
   không còn chỗ cần xem có thể đăng một lần bằng nút "Đăng tất cả đề đã sạch".
5. **Mốc audio** bằng whisper (xem dưới).

Mọi câu trả lời của AI được lưu ở S3 (`imports/cache/<sha256>.json`, khoá theo model + loại lời gọi + ảnh), nên
chạy lại một Test chỉ tốn lượt gọi cho trang mới.

**Khung ảnh/bài đọc:** AI trả khung theo pixel của ảnh trang gốc (trang quá 4000 px được thu nhỏ trước khi gửi). Mép
trái/phải của khung câu hỏi được chỉnh theo nét mực trên ảnh, rồi mọi khung nới thêm 1,5%. Hai điểm đã biết: đôi khi hai
bài đọc Part 7 nằm chung một ảnh (không mất chữ), và khung câu hỏi Part 6 rộng hơn cần thiết (chỉ cô thấy ở màn hình
duyệt).

**Khi OpenAI chưa trả lời được**, việc quay về hàng đợi, phần đã đọc được giữ lại:

| Tình huống                                                        | Worker làm gì                                                                                                           | Thông báo cô thấy                                         |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| 429 giới hạn tốc độ                                               | Chờ theo `retry-after` rồi gọi lại, tối đa 5 lần; sau đó hoãn 15 phút. `retry-after` quá 10 phút thì hoãn đúng chừng đó | "AI đang bị giới hạn lượt; máy sẽ tự đọc tiếp lúc HH:MM…" |
| 429 hết tiền (`insufficient_quota`, `billing_hard_limit_reached`) | Hoãn 1 giờ rồi thử lại; cần nạp thêm tiền                                                                               | "Tài khoản AI hết tiền, nhờ kỹ thuật nạp thêm; …"         |
| Khóa sai/thiếu, sai tên model                                     | Hoãn 1 giờ rồi thử lại; log ghi mã lỗi                                                                                  | "Khóa hoặc model AI chưa đúng, nhờ kỹ thuật kiểm tra; …"  |
| Lỗi mạng, 5xx                                                     | Thử lại sau 2, 8, 30 giây; vẫn lỗi thì hoãn 15 phút                                                                     | "AI đang quá tải; …"                                      |

Hàng đợi nằm trong Postgres (bảng `vocab_imports`, `import_books`, `import_drafts`). Worker lấy việc bằng
`FOR UPDATE SKIP LOCKED`, nên chạy nhiều worker cùng lúc vẫn không trùng việc. Nếu worker chết giữa chừng, việc đang
chạy mà quá **10 phút** không có nhịp (`heartbeat_at`) sẽ được worker khác lấy lại. Không cần RabbitMQ hay Redis.

**Xóa sách tải nhầm:** nút "Xóa sách này" ở trang của sách xóa sách và các bản nháp chưa đăng; đề đã đăng vẫn còn. Worker
đang đọc sách đó sẽ dừng ở nhịp kế tiếp, nên không gọi AI thêm. File đã tải lên vẫn nằm trong S3 vì đề đã đăng dùng chung.

## Đọc từ vựng từ PDF / Word

Ở **Kho từ vựng** (`/quan-tri/tu-vung`), nút "PDF / Word bằng AI" tải file lên và tạo một dòng trong bảng `vocab_imports`.
Worker đọc file, cô xem và sửa kết quả rồi mới lưu thành kho. Code: `worker/vocab_import.py`.

- **PDF:** mỗi trang là một lượt gọi AI, gửi dạng ảnh. **Word (`.docx`):** gửi chữ, mỗi lượt tối đa 80 dòng hoặc 6000 ký
  tự; ảnh trong file Word không được đọc.
- **Giới hạn:** 20 MB; PDF 100 trang, không có mật khẩu; `.doc` cũ phải lưu lại thành `.docx` hoặc PDF.
- **Ô thiếu:** AI tự viết nghĩa, từ loại, phiên âm, ví dụ và ghi tên ô trong `ai` để web tô cam. "Họ của từ" thiếu thì để trống.
- **Lỗi chính tả rõ ràng** ở Nghĩa và Ví dụ (mất chữ, mất dấu) thì AI sửa và cũng tô cam. Cột Từ, Họ của từ, Phiên âm chép nguyên như file.
- **Thứ tự:** file từ vựng được lấy trước sách và đề, nhưng không cắt ngang việc đang chạy. Một cuốn sách đang đọc thì file phải
  chờ sách đó xong; cần nhanh hơn thì chạy thêm một worker.
- **Phần không đọc được:** trang PDF gọi lại một lần; phần chữ Word dài thì chia đôi rồi đọc từng nửa (tối đa hai lần chia), vì có
  thể quá nhiều từ cho một câu trả lời. Vẫn lỗi thì bỏ qua và ghi chú để cô nhập tay. Trang đọc được mà không có từ nào, hoặc PDF
  bị hỏng một phần, cũng có ghi chú. Hết tiền, sai khóa hay mất mạng thì hoãn như bảng ở trên.
- **Lưu:** kho cô đang mở lúc chọn file nằm ở `set_id`. Lúc lưu, web gửi `import_id`; API lưu từ và bỏ file trong cùng một
  transaction, nên bấm lưu lại sau khi rớt mạng không nhân đôi từ.
- **Hủy đọc:** worker dừng ở nhịp kế tiếp. Các trang đang gọi dở (tối đa 4) vẫn chạy xong và vẫn tính tiền.

Đo ngày 2026-12-31 với `gpt-5.6-luna` (0,20 / 1,20 USD cho 1 triệu token vào / ra):

| File                              | Lượt gọi | Đọc được  | Token vào / ra | Chi phí   |
| --------------------------------- | -------- | --------- | -------------- | --------- |
| 3 trang sách, 54 từ, đủ cột       | 3        | 54/54 từ  | 15.246 / 4.029 | 0,008 USD |
| PDF tự soạn 2 trang, có ô trống   | 2        | 16/16 từ  | 10.164 / 1.495 | 0,004 USD |
| Word tự soạn, bảng 7 từ           | 1        | 7/7 từ    | 739 / 354      | 0,001 USD |
| Word của cô, 43 mục gạch đầu dòng | 1        | 43/43 mục | 1.072 / 3.216  | 0,004 USD |

Vậy một trang PDF tốn khoảng 0,002–0,003 USD, file 100 trang khoảng 0,3 USD.

Điểm đã biết: từ, nghĩa và ví dụ chép đúng, nhưng **phiên âm chép từ PDF đôi khi sai một ký hiệu mà không được tô cam**, nhất là khi
bị xuống dòng trong cột hẹp. Vì vậy trang kết quả nhắc cô đọc lại cả bảng.

## Chạy ở máy dev

`make dev` đã khởi động service `ocr-worker` cùng các service khác. Xem log: `make logs s=ocr-worker`.

Test: `make test-worker`. Test hàng đợi dùng database `msnhung_test`, bảng do `make test-api` tạo ra, nên `make test`
chạy `test-api` trước.

## Biến môi trường

| Biến                                                                       | Ý nghĩa                                                                                         |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                                                             | Cùng database với API.                                                                          |
| `S3_ENDPOINT`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_BUCKET`, `S3_USE_SSL` | Cùng kho S3 với API. Worker đọc file đã tải lên và ghi ảnh trang, ảnh cắt.                      |
| `S3_PUBLIC_URL`                                                            | Địa chỉ công khai của bucket, dùng để ghép link ảnh trong đề.                                   |
| `OPENAI_API_KEY`                                                           | Bắt buộc để nhập sách. Cũng đặt cho **API**: để trống thì API khoá nhập sách và ẩn mọi nút AI.  |
| `OPENAI_MODEL`                                                             | Mặc định `gpt-5.6-luna`. Model phải nhận ảnh `detail: "original"`, nếu không khung cắt sẽ lệch. |
| `OPENAI_REASONING`                                                         | Mức suy luận, mặc định `low`.                                                                   |
| `OPENAI_CONCURRENCY`, `OPENAI_MIN_INTERVAL`                                | Số lời gọi cùng lúc (4) và số giây giữa hai lần bắt đầu gọi (0,5).                              |

API còn có thêm `S3_INTERNAL_ENDPOINT`: địa chỉ để chính API đọc/ghi S3 (khi cắt lại ảnh), nếu khác `S3_ENDPOINT`.
Ở dev là `s3:8333`. Ở production dùng S3/R2 thật thì để trống.

## Production

`docker-compose.prod.yml` đã có service `ocr-worker`, giới hạn 1 CPU và 2 GB RAM (máy chủ 2 vCPU / 4 GB). Mỗi lần deploy:

1. `make build` (gồm cả image `msnhung-ocr-worker:local`).
2. Đặt `OPENAI_API_KEY` trong môi trường của máy chủ. Thiếu khóa thì compose báo lỗi "set OPENAI_API_KEY" và dừng.
3. Chạy migration (lệnh ở đầu `docker-compose.prod.yml`) rồi `up -d`. Từ bản dùng Gemini lên, dừng `ocr-worker` cũ trước
   khi migrate: 00009 đổi tên cột và trạng thái mà bản cũ đang dùng. Migration 00020 và 00021 (`vocab_imports`) phải chạy trước khi
   khởi động worker mới, nếu không worker báo thiếu bảng và không đọc được cả sách.

Máy chủ chỉ vẽ ảnh trang và chạy whisper; phần đọc trang chạy ở OpenAI và tính tiền theo token. Đặt hạn mức chi tiêu
trong trang quản lý OpenAI để không vượt ngân sách. Chi phí đo được: xem ADR 0003.

## Đo độ chính xác trên máy dev

```bash
make worker-accuracy d="D:/đường/dẫn/Đề ETS 2023" t="3 6"
```

Script đọc thư mục sách ở máy bằng OpenAI (không cần DB/S3), chỉ lập bản đồ trang cho thư mục các Test được chọn và
các file chung, rồi in cho từng Test: số câu tách được, tỉ lệ câu không bị gắn cờ, số đáp án từ bảng đáp án / từ
transcript-lời giải và tỉ lệ khớp, các loại cờ. Chạy tay `python -m scripts.accuracy` để thêm:

- `--cache <thư mục>`: lưu mọi câu trả lời của AI; chạy lại không tốn tiền.
- `--max-calls N`: dừng sau N lượt gọi thật để chặn chi phí. Cuối lần chạy script in số lượt gọi và số token tính tiền. Chạy lại với cùng `--cache` để đọc tiếp.
- `--out <thư mục>`: lưu ảnh cắt và draft.json để xem bằng mắt.
- `--audio`: chạy cả bước tìm mốc audio (whisper, vài phút mỗi Test).

Không commit kết quả: đó là nội dung có bản quyền.

## Mốc audio (whisper)

Worker nghe file audio của Test bằng faster-whisper `base.en` (chạy CPU, model tải sẵn khi build image) và tìm câu người đọc nói trước mỗi câu: "Number 7." (Part 1–2) và "Questions 32 through 34" (Part 3–4). Mốc của một nhóm kéo tới mốc tìm được tiếp theo. Nhóm không tìm được mốc bị gắn cờ "chưa tìm được mốc audio"; cô điền mốc ở màn hình duyệt (phút:giây, có nút nghe thử). Nếu file audio không giải mã được, bản nháp vẫn được tạo, chỉ có các nhóm câu nghe bị gắn cờ.

Một Test audio ~45 phút mất khoảng 5–15 phút CPU tuỳ máy.

## Nút AI ở màn hình duyệt

Ngoài việc đọc sách, hai nút ở màn hình duyệt cũng dùng AI:

- **AI kiểm tra**: với mỗi câu có cờ chữ chưa rõ, số lựa chọn hoặc đáp án lệch (trừ Part 1–2, đề không in chữ), worker gửi ảnh vùng câu hỏi và chữ đang có. Chữ AI sửa được áp vào câu, kèm ghi chú "AI đã sửa: …", nhưng cờ vẫn giữ để cô xem lại. AI không bao giờ đổi đáp án (ảnh không có audio/đoạn văn); nếu AI nghĩ khác thì ghi chú "AI nghĩ đáp án là X". Chỉ khi AI không sửa gì và đồng ý đáp án thì cờ "chữ chưa rõ"/số lựa chọn mới được gỡ; cờ về đáp án luôn giữ. AI trả sai số lựa chọn hoặc lỗi mạng thì giữ nguyên câu và ghi "AI chưa kiểm tra được".
- **Dịch lời giải**: với từng nhóm câu, AI viết lời giải tiếng Việt (dựa trên transcript hoặc đoạn văn và đáp án đúng) vào ô lời giải, ghi chú "Đã dịch bằng AI — cần duyệt".
- **Tự giải câu thiếu đáp án:** chạy ngay sau bước trên. AI giải từ đoạn văn, transcript (không có thì lời thoại whisper nghe được) và ảnh, rồi điền đáp án. Cô thấy một cờ chung "AI đã tự giải N câu…" và một cờ riêng cho mỗi câu AI không chắc, nên đề vẫn phải có cô duyệt mới nằm trong nhóm "đã sạch". Đáp án đọc được từ bảng đáp án không bao giờ bị thay. Câu nghe không có lời thoại thì giữ cờ "Không tìm thấy đáp án".
- Cả hai bước luôn tự chạy ngay sau khi đọc xong (thanh tiến độ đứng ở 99%).

Đo ngày 2026-12-18, xoá đáp án của Test 3 và Test 6 rồi cho AI giải lại (Listening chỉ dùng lời thoại whisper):

| Test | Reading đúng | Listening đúng | Câu sai mà AI không báo "không chắc" |
| ---- | ------------ | -------------- | ------------------------------------ |
| 3    | 96/100       | 99/100         | 164, 29                              |
| 6    | 99/100       | 94/100         | 184, 3, 97                           |
