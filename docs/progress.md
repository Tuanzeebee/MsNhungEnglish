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
- [ ] A4 — Dây chuyền OCR + đáp án 2 nguồn + script accuracy (code xong; chưa đạt ngưỡng ≥95% câu không cờ / ≥98% đáp án khớp. Đo lần cuối: Test 3 91,0%; Test 4 91,5% / khớp 92,4%; Test 5 87,0% / 94,3%; Test 6 (đề giữ lại, không dùng để sửa) 86,5% / 95,3% — chờ quyết định)
- [x] A5 — Mốc audio (whisper): Test 3 thật tìm được 53/54 mốc; nhóm thiếu mốc bị gắn cờ
- [x] A6 — Màn hình duyệt + Tạo đề + Đăng tất cả đề sạch (nút Đăng từng đề bị khoá khi còn cờ)
- [x] A7 — Gemini: sửa chỗ nghi ngờ + dịch lời giải (test bằng HTTP giả; chưa chạy với khóa thật)

## Backlog — rà lại và làm sau

- [ ] Quy đổi điểm TOEIC (5–990) theo bảng trong sách; tạm thời chỉ hiện số câu đúng (không bịa số liệu)
- [ ] App mobile: giao diện đề TOEIC (2 chế độ, audio, ảnh) — làm sau khi web ổn
- [ ] Chặn tua audio chế độ Thi thật: hiện chỉ chặn ở giao diện, chấp nhận vì là luyện thi
- [ ] Phần C — Lớp học + kiểm tra từ vựng theo buổi (spec riêng)
- [ ] Phần B — Từ vựng từ PDF + kiểm tra cuối buổi + bảng xếp hạng tuần (spec riêng)
