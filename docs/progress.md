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
