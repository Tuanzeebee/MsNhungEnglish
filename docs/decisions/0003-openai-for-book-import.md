# ADR 0003 — Đọc sách đề ETS bằng OpenAI thay cho Gemini

- **Trạng thái:** Đã chốt (2026-12-18)
- **Bối cảnh:** Worker nhập đề đọc ảnh trang bằng Gemini gói miễn phí. Gói này chỉ cho khoảng 25–30 lượt gọi mỗi ngày (đo ngày 16/12/2026), trong khi một Test cần vài chục lượt, nên một sách 10 Test mất hơn một tuần. Chủ dự án đã có sẵn khóa OpenAI trả phí.
- **Quyết định:** gọi OpenAI Responses API, model mặc định `gpt-5.6-luna`, trả JSON theo schema strict. Chỉ có một nhà cung cấp, không làm lớp trừu tượng. Audio vẫn chạy whisper trên máy chủ, không gửi đi. Tên trong DB/API/web đổi từ `gemini_*` sang `ai_*` để lần đổi model sau không phải đổi tên nữa.
- **Từ vựng (2026-12-31):** đọc file PDF / Word ở Kho từ vựng dùng cùng model và cùng khóa; số đo ở `docs/ocr-worker.md`.

## Kết quả thử trước khi đổi (4 trang đề và 1 bảng đáp án, 62 lượt gọi, 0,2071 USD)

Cả hai model đọc đúng 22/22 câu và 100/100 đáp án của bảng Test 3. Khác nhau ở khung cắt (số khung lệch không quá 2% so với khung đo tay):

| Cách hỏi                                         | Ảnh / bài đọc     | Câu hỏi            |
| ------------------------------------------------ | ----------------- | ------------------ |
| `gpt-5.4-mini`, khung 0–1000, ảnh `high`         | 0/5               | 0/11               |
| `gpt-5.6-luna`, khung 0–1000, ảnh `high`         | 1/5               | 4/11               |
| `gpt-5.4-mini`, khung theo pixel, ảnh `original` | 5/9               | 2/15               |
| `gpt-5.6-luna`, khung theo pixel, ảnh `original` | 9/9, chạy lại 7/9 | 7/15               |
| như trên + chỉnh mép theo nét mực (`crops.snap`) | (không áp dụng)   | 15/15 ở cả hai lần |

Vì vậy worker gửi ảnh `detail: "original"`, yêu cầu khung theo pixel và chỉnh mép trái/phải của khung câu hỏi theo nét mực.

## Đo trên sách thật (Test 3 và Test 6, 18/12/2026)

- Sau khi sửa lỗi: cả hai Test tách đủ 200/200 câu, 100% câu không bị cờ, đủ 200 đáp án. Test 6 có hai nguồn đáp án, khớp 100/100. Lượt đo đầu tiên là 0% vì các lỗi bên dưới; số từng lượt nằm ở `docs/progress.md` (O4). Các lỗi được tìm ra từ chính hai Test này, nên đây chưa phải số đo độc lập; cần đo thêm một Test chưa đụng tới.
- Chữ câu 32–100 của Test 6 đọc từ hai bản in khác nhau (đề và transcript) cho cùng nội dung ở cả 69 câu.
- Xem bằng mắt 71 ảnh cắt: 1 ảnh mất mép phải, không có cờ.
- Chi phí đo: 0,40 USD cho 241 lượt gọi (1,128 triệu token vào, 148 nghìn token ra, nhân giá ở phần Hệ quả). Đọc mới hoàn toàn hai Test, kể cả bản đồ của PDF cả sách, hết 0,24 USD, tức khoảng 0,12 USD mỗi Test; một sách 10 Test ước khoảng 1–1,5 USD.

## Đo độc lập (Test 4, 20/12/2026)

Test 4 chưa từng được dùng để sửa code.

- Tách đủ 200/200 câu, không câu nào bị cờ, đủ 200 đáp án. Câu 1–100 có hai nguồn đáp án (bảng đáp án và transcript), khớp 100/100. Đáp án câu 101–200 chỉ có một nguồn nên không đối chiếu được.
- Xem bằng mắt 37 ảnh cắt: 1 ảnh (bài đọc câu 176–180, hai cột) mất một phần dòng cuối cột trái, không có cờ. Phần chữ của bài đó vẫn đủ. Cô nên lướt qua ảnh khi duyệt, kể cả đề không có cờ.
- Không dùng `--audio`, nên chưa đo mốc audio của Test 4.
- Chi phí: 0,15 USD cho 88 lượt gọi (436 nghìn token vào, 52 nghìn token ra), kể cả bản đồ của PDF cả sách.

Hai điều học được về model này:

- Gặp phiếu tô trống, model **bịa** ra 100 đáp án. Hỏi thẳng "có trống không" vẫn sai 1/6 lần. Bắt chép lại những gì in cạnh câu 1 rồi mới phân loại kiểu bảng thì đúng 24/24 lần; code còn đối chiếu chữ chép lại với ô đầu tiên và bỏ cả bảng nếu không khớp. Sửa `KEY_PROMPT` thì phải thử lại với phiếu trống.
- Trang transcript in lại cả câu hỏi bị xếp thành trang đề, nên prompt bản đồ nói rõ trang đề là trang không để lộ đáp án.

## Hệ quả

- Mất tiền theo token. Giá lúc chọn (USD cho 1 triệu token vào / ra): luna 0,20 / 1,20; mini 0,75 / 4,50. Mỗi lời gọi bị chặn ở 16.000 token ra.
- `OPENAI_MODEL` phải là model nhận ảnh `detail: "original"`. Đổi model thì chạy lại `make worker-accuracy` và xem ảnh cắt.
- Trang sách được gửi cho OpenAI với `store: false`.
- Chấp nhận: đôi khi hai bài đọc Part 7 nằm chung một ảnh (không mất chữ); khung câu hỏi Part 6 rộng hơn cần thiết (chỉ cô thấy).
