# Tiến độ dựng repo

Hook SessionStart đọc file này để nhắc "đang ở Phase nào" (dòng `- [ ] Phase` đầu tiên).

- [x] Phase 0 — Khảo sát & cài môi trường
- [x] Phase 1 — Khung monorepo
- [x] Phase 2 — Cấu hình Claude Code (CLAUDE.md, settings, hooks, skills, subagents)
- [x] Phase 3 — Backend Go (apps/api)
- [x] Phase 4 — Docker (dev stack + image production; MinIO → SeaweedFS, xem ADR 0002)
- [x] Phase 5 — Web Next.js (apps/web)
- [x] Phase 6 — Mobile Expo (apps/mobile) — typecheck, expo-doctor, bundle Android OK; chưa chạy trên máy thật/emulator
- [x] Phase 7 — Chất lượng & CI (lefthook, GitHub Actions, README, review)

## Tính năng mới — Nhập đề ETS (spec: docs/superpowers/specs/2026-12-15-ets-import-design.md)

- [x] A1 — Migration + API: visibility, trường TOEIC, chế độ làm bài (exam/practice)
- [x] A2 — Web học viên: giao diện TOEIC 2 chế độ + kết quả theo Part
- [x] A3 — ocr-worker + hàng đợi + tải cả thư mục + phân loại file
- [ ] A4 — Dây chuyền OCR + đáp án 2 nguồn + script accuracy (code xong; chưa đạt ngưỡng ≥95% câu không cờ / ≥98% đáp án khớp. Đo lần cuối: Test 3 91,0%; Test 4 91,5% / khớp 92,4%; Test 5 87,0% / 94,3%; Test 6 (đề giữ lại, không dùng để sửa) 86,5% / 95,3% — chờ quyết định). Đã thay Tesseract bằng Gemini, xem mục dưới
- [x] A5 — Mốc audio (whisper): Test 3 thật tìm được 53/54 mốc; nhóm thiếu mốc bị gắn cờ
- [x] A6 — Màn hình duyệt + Tạo đề + Đăng tất cả đề sạch (nút Đăng từng đề bị khoá khi còn cờ)
- [x] A7 — Gemini: sửa chỗ nghi ngờ + dịch lời giải (test bằng HTTP giả; chưa chạy với khóa thật)

## Đọc sách ETS bằng Gemini (spec: docs/superpowers/specs/2026-12-16-gemini-import-design.md)

Phần 1 của 3. Phần 2 (nguồn đề khác, file đáp án riêng) và phần 3 (ngân hàng câu hỏi chung) làm sau.

- [x] G1 — Client Gemini: giãn nhịp gọi, chờ khi 429, hết lượt ngày thì hoãn việc, cache, giới hạn số lượt
- [x] G2 — Xếp file theo loại (audio/tài liệu), bản đồ trang bằng Gemini (cả sách hoặc từng Test)
- [x] G3 — Đọc trang đề, bảng đáp án (từng Test một), transcript/lời giải
- [x] G4 — Ghép nhóm câu theo số câu, bản nháp mới, bỏ Tesseract/parse/ocr
- [x] G5 — Dây chuyền mới trong worker, cache S3, hoãn khi hết lượt, script accuracy `--cache --max-calls`
- [x] G6 — API trả 409 khi chưa có khóa Gemini; web đổi chữ, khoá nút tải lên, nhận PDF cả sách
- [x] G7 — Review toàn nhánh xong (6 lỗi quan trọng đã sửa). Phần đo thật thay bằng O4: gói Gemini miễn phí chỉ ~25–30 lượt/ngày nên không đo xong

## Đổi sang OpenAI (plan: docs/superpowers/plans/2026-12-18-openai-import.md, ADR 0003)

- [x] O1 — Thử 2 model trên trang thật, chọn `gpt-5.6-luna`; worker đọc sách bằng OpenAI, khung cắt theo pixel
- [x] O2 — Đổi tên gemini → ai ở DB (migration 00009), API, web, worker
- [x] O3 — `ocr-worker` trong `docker-compose.prod.yml`, CI build image worker, tài liệu
- [ ] O4 — Review toàn nhánh + đo Test 3 và Test 6 bằng khóa thật

## Backlog — rà lại và làm sau

- [ ] Quy đổi điểm TOEIC (5–990) theo bảng trong sách; tạm thời chỉ hiện số câu đúng (không bịa số liệu)
- [ ] App mobile: giao diện đề TOEIC (2 chế độ, audio, ảnh) — làm sau khi web ổn
- [ ] Chặn tua audio chế độ Thi thật: hiện chỉ chặn ở giao diện, chấp nhận vì là luyện thi
- [ ] Phần C — Lớp học + kiểm tra từ vựng theo buổi (spec riêng)
- [ ] Phần B — Từ vựng từ PDF + kiểm tra cuối buổi + bảng xếp hạng tuần (spec riêng)
