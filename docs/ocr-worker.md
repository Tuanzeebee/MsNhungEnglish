# ocr-worker: nhập sách đề ETS

`apps/ocr-worker` là một service Python chạy nền. Giáo viên tải cả thư mục sách, một file PDF cả sách hoặc một file
`.zip` ở trang **Quản trị → Nhập đề ETS** (`/quan-tri/nhap-de`). Worker dùng **Gemini** để đọc ảnh trang (không còn
Tesseract), nên bắt buộc có `GEMINI_API_KEY`; không có khóa thì API trả 409 và web khoá nút tải lên.

1. **Xếp file:** audio (`.mp3/.m4a/.wav`) phải nằm trong thư mục `Test N`. Mọi PDF/ảnh (`.pdf/.jpg/.jpeg/.png/.webp`)
   là "tài liệu": nằm trong `Test N` thì thuộc Test đó, nằm ngoài (vd. `ETS 2023 LC.pdf` cả sách) thì dùng chung.
   File trùng nội dung ở nhiều Test (bảng đáp án chung) chỉ giữ một bản. Tên file không quyết định gì nữa.
   File khác (docx, heic…) được liệt kê để cô xem.
2. **Bản đồ trang:** Gemini xem ảnh nhỏ của mọi trang (20 trang một lần gọi) và nói trang nào là đề, transcript,
   lời giải, bảng đáp án, trang mở đầu "TEST 0N" hay trang bỏ qua (giới thiệu, phiếu tô trống…). Trang thuộc Test nào:
   file trong thư mục `Test N` → Test N; file chung → theo trang mở đầu "TEST 0N" gần nhất phía trước; trước trang mở
   đầu đầu tiên → theo số Test in trên trang. Mỗi Test tìm được thành một bản nháp.
3. **Đọc từng trang của Test** (3 trang cùng lúc): trang đề → câu hỏi, lựa chọn theo đúng chữ A–D, khung ảnh/bài
   đọc; bảng đáp án → đọc riêng lưới của Test đó; transcript/lời giải → lời thoại và đáp án được đánh dấu. Part và
   nhóm câu suy ra từ số câu (1–6, 7–31, 32–70 theo bộ 3, 71–100 theo bộ 3, 101–130, 131–146 theo bộ 4, 147–200 theo
   bài đọc). Một câu đọc được ở cả file trong thư mục Test và file cả sách thì lấy bản trong thư mục Test.
4. **Tạo bản nháp:** mỗi Test thành một bản nháp đề 200 câu. Chữ Gemini đánh dấu chưa chắc → cờ "Câu N: chữ chưa rõ,
   cô xem lại với ảnh gốc."; thiếu lựa chọn, đáp án lệch giữa hai nguồn, thiếu ảnh Part 1… cũng được gắn cờ. Bản nháp
   không còn chỗ cần xem có thể đăng một lần bằng nút "Đăng tất cả đề đã sạch".
5. **Mốc audio** bằng whisper (xem dưới).

Mọi câu trả lời của Gemini được lưu ở S3 (`imports/cache/<sha256>.json`, khoá theo model + loại lời gọi + ảnh), nên
chạy lại một Test chỉ tốn lượt gọi cho trang mới.

**Hết lượt Gemini:** lỗi 429 ngắn thì worker chờ rồi gọi lại. Hết lượt trong ngày (hoặc phải chờ quá 10 phút) thì
việc quay về hàng đợi tới lúc Google cấp lượt mới (nửa đêm giờ Thái Bình Dương, tức 15:00 giờ Việt Nam; 14:00 vào mùa
hè), kèm thông báo "Gemini đã hết lượt miễn phí hôm nay; máy sẽ tự đọc tiếp lúc HH:MM, phần đã đọc được giữ lại." Lỗi
mạng/5xx được thử lại sau 2, 8, 30 giây; model vẫn quá tải (503) thì việc chờ 15 phút rồi đọc tiếp ("Gemini đang quá
tải; …").

Hàng đợi nằm trong Postgres (bảng `import_books`, `import_drafts`). Worker lấy việc bằng
`FOR UPDATE SKIP LOCKED`, nên chạy nhiều worker cùng lúc vẫn không trùng việc. Nếu worker chết giữa chừng, việc đang
chạy mà quá **10 phút** không có nhịp (`heartbeat_at`) sẽ được worker khác lấy lại. Không cần RabbitMQ hay Redis.

## Chạy ở máy dev

`make dev` đã khởi động service `ocr-worker` cùng các service khác. Xem log: `make logs s=ocr-worker`.

Test: `make test-worker`. Test hàng đợi dùng database `msnhung_test`, bảng do `make test-api` tạo ra, nên `make test`
chạy `test-api` trước.

## Biến môi trường

| Biến                                                                       | Ý nghĩa                                                                                        |
| -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                                                             | Cùng database với API.                                                                         |
| `S3_ENDPOINT`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_BUCKET`, `S3_USE_SSL` | Cùng kho S3 với API. Worker đọc file đã tải lên và ghi ảnh trang, ảnh cắt.                     |
| `S3_PUBLIC_URL`                                                            | Địa chỉ công khai của bucket, dùng để ghép link ảnh trong đề.                                  |
| `GEMINI_API_KEY`                                                           | Bắt buộc để nhập sách. Cũng đặt cho **API**: để trống thì API khoá nhập sách và ẩn mọi nút AI. |
| `GEMINI_MODEL`                                                             | Mặc định `gemini-3.5-flash`.                                                                   |
| `GEMINI_CONCURRENCY`, `GEMINI_MIN_INTERVAL`                                | Số lời gọi cùng lúc (3) và số giây giữa hai lần bắt đầu gọi (4). Khóa trả phí có thể tăng.     |

API còn có thêm `S3_INTERNAL_ENDPOINT`: địa chỉ để chính API đọc/ghi S3 (khi cắt lại ảnh), nếu khác `S3_ENDPOINT`.
Ở dev là `s3:8333`. Ở production dùng S3/R2 thật thì để trống.

## Production

Repo không tự sửa `docker-compose.prod.yml`. Chủ repo tự làm 2 bước:

1. Build image: `docker build -f infra/docker/ocr-worker.Dockerfile -t msnhung-ocr-worker:local .`
2. Dán service sau vào `docker-compose.prod.yml`, trong mục `services:`, và thêm
   `GEMINI_API_KEY: ${GEMINI_API_KEY:-}` vào `environment` của service `api`.

```yaml
ocr-worker:
  image: msnhung-ocr-worker:local
  restart: unless-stopped
  environment:
    DATABASE_URL: postgres://${POSTGRES_USER}:${POSTGRES_PASSWORD}@postgres:5432/${POSTGRES_DB:-msnhung}?sslmode=disable
    S3_ENDPOINT: ${S3_ENDPOINT:?set S3_ENDPOINT}
    S3_ACCESS_KEY: ${S3_ACCESS_KEY:?set S3_ACCESS_KEY}
    S3_SECRET_KEY: ${S3_SECRET_KEY:?set S3_SECRET_KEY}
    S3_BUCKET: ${S3_BUCKET:-msnhung}
    S3_USE_SSL: 'true'
    S3_PUBLIC_URL: ${S3_PUBLIC_URL:?set S3_PUBLIC_URL}
    GEMINI_API_KEY: ${GEMINI_API_KEY:?set GEMINI_API_KEY}
    GEMINI_MODEL: ${GEMINI_MODEL:-gemini-3.5-flash}
  depends_on:
    postgres:
      condition: service_healthy
```

Phần nặng là Gemini (ở máy chủ Google); worker chỉ vẽ ảnh trang và chạy whisper, máy chủ 2 vCPU là đủ. Với gói Gemini
miễn phí, mỗi trang mất 25–110 giây và chỉ có khoảng 25–30 lượt gọi mỗi ngày (đo ngày 16/12/2026): một Test cần
khoảng 30 lượt, một sách 10 Test (~170 trang) mất hơn một tuần. Gói miễn phí cũng cho phép Google dùng dữ liệu gửi lên để cải thiện sản phẩm; nên bật thanh toán trước khi nhập
sách thật.

## Đo độ chính xác trên máy dev

```bash
make worker-accuracy d="D:/đường/dẫn/Đề ETS 2023" t="3 6"
```

Script đọc thư mục sách ở máy bằng Gemini (không cần DB/S3), chỉ lập bản đồ trang cho thư mục các Test được chọn và
các file chung, rồi in cho từng Test: số câu tách được, tỉ lệ câu không bị gắn cờ, số đáp án từ bảng đáp án / từ
transcript-lời giải và tỉ lệ khớp, các loại cờ. Chạy tay `python -m scripts.accuracy` để thêm:

- `--cache <thư mục>`: lưu mọi câu trả lời của Gemini; chạy lại không tốn lượt gọi.
- `--max-calls N`: dừng sau N lượt gọi thật (gói miễn phí ít lượt). Chạy lại với cùng `--cache` để đọc tiếp.
- `--out <thư mục>`: lưu ảnh cắt và draft.json để xem bằng mắt.
- `--audio`: chạy cả bước tìm mốc audio (whisper, vài phút mỗi Test).

Không commit kết quả: đó là nội dung có bản quyền.

## Mốc audio (whisper)

Worker nghe file audio của Test bằng faster-whisper `base.en` (chạy CPU, model tải sẵn khi build image) và tìm câu người đọc nói trước mỗi câu: "Number 7." (Part 1–2) và "Questions 32 through 34" (Part 3–4). Mốc của một nhóm kéo tới mốc tìm được tiếp theo. Nhóm không tìm được mốc bị gắn cờ "chưa tìm được mốc audio"; cô điền mốc ở màn hình duyệt (phút:giây, có nút nghe thử). Nếu file audio không giải mã được, bản nháp vẫn được tạo, chỉ có các nhóm câu nghe bị gắn cờ.

Một Test audio ~45 phút mất khoảng 5–15 phút CPU tuỳ máy.

## Nút Gemini ở màn hình duyệt

Ngoài việc đọc sách, hai nút ở màn hình duyệt cũng dùng Gemini:

- **Gemini kiểm tra**: với mỗi câu có cờ chữ chưa rõ/đáp án/số lựa chọn, worker gửi ảnh vùng câu hỏi và chữ đang có. Chữ Gemini sửa được áp vào câu, kèm ghi chú "Gemini đã sửa: …", nhưng cờ vẫn giữ để cô xem lại. Gemini không bao giờ đổi đáp án (ảnh không có audio/đoạn văn); nếu Gemini nghĩ khác thì ghi chú "Gemini nghĩ đáp án là X". Chỉ khi Gemini không sửa gì và đồng ý đáp án thì cờ "chữ chưa rõ"/số lựa chọn mới được gỡ; cờ về đáp án luôn giữ. Gemini trả sai số lựa chọn hoặc lỗi mạng thì giữ nguyên câu và ghi "Gemini chưa kiểm tra được".
- **Dịch lời giải**: với từng nhóm câu, Gemini viết lời giải tiếng Việt (dựa trên transcript hoặc đoạn văn và đáp án đúng) vào ô lời giải, ghi chú "Đã dịch bằng Gemini — cần duyệt".
- Tick "tự chạy Gemini" khi tải sách thì bước kiểm tra chạy ngay sau khi đọc xong.
