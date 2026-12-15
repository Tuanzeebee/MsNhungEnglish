# ocr-worker: nhập sách đề ETS

`apps/ocr-worker` là một service Python chạy nền. Giáo viên tải cả thư mục sách (hoặc file `.zip`) ở trang
**Quản trị → Nhập đề ETS** (`/quan-tri/nhap-de`). Worker tự làm phần còn lại:

1. **Phân loại file:** đọc từng file, gom file trùng, xếp vào từng Test (đề, audio, đáp án, transcript, lời giải).
   File không nhận ra được liệt kê để cô xem.
2. **OCR từng Test:** dùng Tesseract (miễn phí, chạy ngay trong container) để tách câu hỏi, lựa chọn, đáp án, cắt
   ảnh Part 1 và bài đọc, đặt mốc audio cho từng nhóm câu.
3. **Tạo bản nháp:** mỗi Test thành một bản nháp đề 200 câu. Chỗ nào nghi ngờ thì được đánh dấu để cô duyệt. Bản nháp
   không còn chỗ cần xem có thể đăng một lần bằng nút "Đăng tất cả đề đã sạch".
4. **Gemini (tuỳ chọn):** chỉ chạy khi có `GEMINI_API_KEY` và khi cô bấm nút (sửa chỗ nghi ngờ, dịch lời giải).

Hàng đợi nằm trong Postgres (bảng `import_books`, `import_drafts`). Worker lấy việc bằng
`FOR UPDATE SKIP LOCKED`, nên chạy nhiều worker cùng lúc vẫn không trùng việc. Nếu worker chết giữa chừng, việc đang
chạy mà quá **10 phút** không có nhịp (`heartbeat_at`) sẽ được worker khác lấy lại. Không cần RabbitMQ hay Redis.

## Chạy ở máy dev

`make dev` đã khởi động service `ocr-worker` cùng các service khác. Xem log: `make logs s=ocr-worker`.

Test: `make test-worker`. Test hàng đợi dùng database `msnhung_test`, bảng do `make test-api` tạo ra, nên `make test`
chạy `test-api` trước.

## Biến môi trường

| Biến                                                                       | Ý nghĩa                                                                                            |
| -------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                                                             | Cùng database với API.                                                                             |
| `S3_ENDPOINT`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_BUCKET`, `S3_USE_SSL` | Cùng kho S3 với API. Worker đọc file đã tải lên và ghi ảnh trang, ảnh cắt.                         |
| `S3_PUBLIC_URL`                                                            | Địa chỉ công khai của bucket, dùng để ghép link ảnh trong đề.                                      |
| `GEMINI_API_KEY`                                                           | Không bắt buộc. Để trống thì web ẩn mọi nút AI. Cũng đặt biến này cho **API** để API biết bật nút. |
| `GEMINI_MODEL`                                                             | Mặc định `gemini-2.5-flash`.                                                                       |

API còn có thêm `S3_INTERNAL_ENDPOINT`: địa chỉ để chính API đọc/ghi S3 (khi cắt lại ảnh), nếu khác `S3_ENDPOINT`.
Ở dev là `s3:8333`. Ở production dùng S3/R2 thật thì để trống.

## Production

Repo không tự sửa `docker-compose.prod.yml`. Chủ repo tự làm 2 bước:

1. Build image: `docker build -f infra/docker/ocr-worker.Dockerfile -t msnhung-ocr-worker:local .`
2. Dán service sau vào `docker-compose.prod.yml`, trong mục `services:`. Nếu muốn dùng Gemini, thêm cả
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
    GEMINI_API_KEY: ${GEMINI_API_KEY:-}
    GEMINI_MODEL: ${GEMINI_MODEL:-gemini-2.5-flash}
  depends_on:
    postgres:
      condition: service_healthy
```

OCR một sách 10 test tốn nhiều CPU. Worker xử lý từng Test một, nên máy chủ 2 vCPU vẫn chạy được, chỉ chậm hơn.

## Đo độ chính xác OCR trên máy dev

```bash
make worker-accuracy d="D:/đường/dẫn/Đề ETS 2023" t="3 10"
```

Script chạy dây chuyền OCR trên thư mục sách ở máy (không cần DB/S3) và in cho từng Test: số câu tách được, tỉ lệ câu không bị gắn cờ, số đáp án từ bảng đáp án / từ chữ đỏ-đậm và tỉ lệ khớp, các loại cờ. Thêm `--out <thư mục>` (chạy tay `python -m scripts.accuracy`) để lưu ảnh cắt và draft.json xem bằng mắt. Không commit kết quả: đó là nội dung có bản quyền.

Thêm `--audio` để chạy cả bước tìm mốc audio (whisper, mất vài phút mỗi Test); script in số nhóm câu nghe tìm được mốc.

Bảng đáp án: ô nào OCR đọc sai (vd. "421A)" thay cho "42(A)", "984" thay cho "84") được sửa theo thứ tự ô trong lưới. Khi bảng của một Test đọc đủ 200 ô và không ô nào bị đọc hai lần ra hai chữ khác nhau, đáp án chỉ có trong bảng (không có lời giải đỏ/đậm để đối chiếu) không bị gắn cờ "1 nguồn".

Cách đọc đề: Part 1 không có chữ trong đề, nên 6 ảnh ở các trang giữa "PART 1" và "PART 2" (theo thứ tự đọc) là câu 1–6. Tên file lời giải trong sách hay ghi sai, nên worker quét mọi file transcript/lời giải để tìm đáp án in đỏ hoặc in đậm, không dựa vào tên file.

## Mốc audio (whisper)

Worker nghe file audio của Test bằng faster-whisper `base.en` (chạy CPU, model tải sẵn khi build image) và tìm câu người đọc nói trước mỗi câu: "Number 7." (Part 1–2) và "Questions 32 through 34" (Part 3–4). Mốc của một nhóm kéo tới mốc tìm được tiếp theo. Nhóm không tìm được mốc bị gắn cờ "chưa tìm được mốc audio"; cô điền mốc ở màn hình duyệt (phút:giây, có nút nghe thử). Nếu file audio không giải mã được, bản nháp vẫn được tạo, chỉ có các nhóm câu nghe bị gắn cờ.

Một Test audio ~45 phút mất khoảng 5–15 phút CPU tuỳ máy.

## Gemini (không bắt buộc)

Đặt `GEMINI_API_KEY` (và tuỳ chọn `GEMINI_MODEL`, mặc định `gemini-2.5-flash`) trong `.env` của API và worker. Không có khóa thì mọi nút AI bị ẩn.

- **Gemini kiểm tra**: với mỗi câu có cờ OCR/đáp án/số lựa chọn, worker gửi ảnh vùng câu hỏi và chữ OCR hiện tại. Chữ Gemini sửa được áp vào câu, kèm ghi chú "Gemini đã sửa: …", nhưng cờ vẫn giữ để cô xem lại. Gemini không bao giờ đổi đáp án (ảnh không có audio/đoạn văn); nếu Gemini nghĩ khác thì ghi chú "Gemini nghĩ đáp án là X". Chỉ khi Gemini không sửa gì và đồng ý đáp án thì cờ "chữ OCR chưa rõ"/số lựa chọn mới được gỡ; cờ về đáp án luôn giữ. Gemini trả sai số lựa chọn hoặc lỗi mạng thì giữ nguyên câu và ghi "Gemini chưa kiểm tra được".
- **Dịch lời giải**: với từng nhóm câu, Gemini viết lời giải tiếng Việt (dựa trên transcript hoặc đoạn văn và đáp án đúng) vào ô lời giải, ghi chú "Đã dịch bằng Gemini — cần duyệt".
- Tick "tự chạy Gemini" khi tải sách thì bước kiểm tra chạy ngay sau OCR.
