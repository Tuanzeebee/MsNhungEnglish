# ADR 0003 — Đọc sách đề ETS bằng OpenAI thay cho Gemini

- **Trạng thái:** Đã chốt (2026-12-18)
- **Bối cảnh:** Worker nhập đề đọc ảnh trang bằng Gemini gói miễn phí. Gói này chỉ cho khoảng 25–30 lượt gọi mỗi ngày (đo ngày 16/12/2026), trong khi một Test cần vài chục lượt, nên một sách 10 Test mất hơn một tuần. Chủ dự án đã có sẵn khóa OpenAI trả phí.
- **Quyết định:** gọi OpenAI Responses API, model mặc định `gpt-5.6-luna`, trả JSON theo schema strict. Chỉ có một nhà cung cấp, không làm lớp trừu tượng. Audio vẫn chạy whisper trên máy chủ, không gửi đi. Tên trong DB/API/web đổi từ `gemini_*` sang `ai_*` để lần đổi model sau không phải đổi tên nữa.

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

## Hệ quả

- Mất tiền theo token. Giá lúc chọn (USD cho 1 triệu token vào / ra): luna 0,20 / 1,20; mini 0,75 / 4,50. Mỗi lời gọi bị chặn ở 16.000 token ra.
- `OPENAI_MODEL` phải là model nhận ảnh `detail: "original"`. Đổi model thì chạy lại `make worker-accuracy` và xem ảnh cắt.
- Trang sách được gửi cho OpenAI với `store: false`.
- Chấp nhận: đôi khi hai bài đọc Part 7 nằm chung một ảnh (không mất chữ); khung câu hỏi Part 6 rộng hơn cần thiết (chỉ cô thấy).
