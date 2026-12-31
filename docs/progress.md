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
- [ ] A4 — Dây chuyền đọc đề + đáp án 2 nguồn + script accuracy. Bản Tesseract không đạt ngưỡng ≥95% câu không cờ / ≥98% đáp án khớp (Test 3 91,0%; Test 4 91,5% / 92,4%; Test 5 87,0% / 94,3%; Test 6 86,5% / 95,3%). Bản OpenAI đạt ngưỡng trên Test 3 và Test 6, nhưng đó cũng là hai Test dùng để tìm lỗi (xem O4); cần đo một Test chưa đụng tới (vd. Test 4 hoặc 5) rồi mới coi là xong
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
- [x] O4 — Review toàn nhánh (0 Critical, 3 Important, đã sửa) và đo Test 3, Test 6 bằng khóa thật (18/12/2026, `gpt-5.6-luna`). Chi phí đo 0,40 USD, cộng phần thử ở O1 0,21 USD

  | Lượt đo                                             | Test 3: câu không cờ | Test 6: câu không cờ | Test 6: hai nguồn đáp án khớp |
  | --------------------------------------------------- | -------------------- | -------------------- | ----------------------------- |
  | 1. Trước khi sửa                                    | 0%                   | 0%                   | không có nguồn thứ hai        |
  | 2. Sửa phiếu tô trống và cách nhận trang transcript | 98,5%                | 92,5%                | 100/100                       |
  | 3. Sửa hai lỗi ghép câu                             | 100%                 | 100%                 | 100/100                       |

  Cả hai Test tách đủ 200/200 câu và có đủ 200 đáp án. Test 3 chỉ có một nguồn đáp án nên không đo được tỉ lệ khớp. Lỗi được tìm ra từ chính hai Test này (Test 6 không còn là đề giữ lại), nên số của Test khác có thể thấp hơn. "Không cờ" không có nghĩa là đúng hết: xem 71 ảnh cắt bằng mắt thấy 1 ảnh mất mép mà không có cờ (sơ đồ câu 95–97 của Test 6, mất chữ "Door 2")

- [x] O5 — Trang nhập đề chọn Reading / Listening / Cả sách (migration 00010); đề thiếu đáp án thì AI tự giải, cô duyệt. Đo trên Test 3 và 6: AI giải đúng 388/400 câu, 5 câu sai không được báo

## Học viên làm đề (plan: docs/superpowers/plans/2026-12-18-student-exam-experience.md)

- [x] H1 — Số câu theo sách từ bản nháp đến trang kết quả (migration 00011)
- [x] H2 — Trang "Kết quả" của từng đề cho cô; trang kết quả lọc câu sai và theo Part
- [x] H3 — Làm bài theo nhóm câu, Part 6–7 có bài đọc bên cạnh; đề chỉ có Reading không nhắc tới audio
- [x] H4 — Tự lưu bài làm trong trình duyệt, tải lại trang thì làm tiếp được

- [x] H5 — Nút "Xóa sách này" cho sách tải nhầm; chính sách bảo mật nói rõ giáo viên xem được kết quả
- [x] H6 — Đo độc lập Test 4: 200/200 câu, không cờ, đáp án phần nghe khớp 100/100; 1/37 ảnh cắt bị mất dòng (ADR 0003)
- [ ] H7 — Chạy thật ngày 20/12/2026 (dev stack, Chrome qua Playwright, không giả lập API). Còn chờ phần của cô
  - `make test`, `make lint`, `pnpm format:check`, `pnpm --filter web build`: đều qua. Test tích hợp `TestQuestionNumbers`,
    `TestTeacherSeesResults`, `TestPublishFillsNumbers` chạy thật trên Postgres (không bị bỏ qua)
  - **Đã chạy thật** với tài khoản `[Dữ liệu mẫu] Học viên thử` đăng ký qua trang web, đề "Đề ETS 2023 – Test 3":
    - Thi thật: audio phát ngay khi bấm "Bắt đầu thi". Tua audio tới Part 3 thì màn hình nhảy sang nhóm câu 32–34
    - Làm 3 câu rồi tải lại trang: thẻ "Bạn đang làm dở" hiện "Đã làm 3 câu · còn 119:47". Bấm "Làm tiếp" thì 3 câu
      còn nguyên, đồng hồ không nhảy lên (119:48 → 119:44), audio phát tiếp từ chỗ cũ
    - Bấm số 150 trên bảng số: thấy câu 150 cùng nhóm Part 7 với bài đọc ở cột bên. Không tràn ngang ở 390, 1280, 1440px
    - Nộp bài: bài lưu trong trình duyệt bị xoá, mở lại đề không còn thẻ làm dở. Trang kết quả lọc "Chỉ câu sai" và
      theo Part khớp bảng theo Part (Part 5: 29 câu, Part 7: 53 câu); bài Ôn luyện Part 5 đúng 1/29 thì lọc còn 28
    - Ôn luyện Part 3: không có đồng hồ, mỗi màn hình một nhóm 3 câu, "Nghe lại" phát đoạn audio của nhóm
    - Chặn `localStorage`: vẫn làm và nộp được, không có lỗi trên trang
    - Thẻ làm tiếp trên đề Ngữ pháp (sửa bài lưu ngay trong trình duyệt): bài của tài khoản khác thì không hiện thẻ, không
      xoá; bài của mình chưa nộp thì hiện thẻ; đã đăng xuất thì không hiện thẻ, không xoá, mời đăng nhập; quá hạn thì xoá
      và báo "đã quá giờ nộp"; đã nộp thì xoá; "Bỏ, làm lại từ đầu" xoá rồi hiện nút bắt đầu
  - **Chỉ kiểm bằng test:** số câu đúng sách. Test 3 có trước cột `number` nên hiện số theo vị trí (198 câu, Part 7 bắt
    đầu từ 146). Đề TOEIC chỉ có Reading: DB dev chưa có đề nào như vậy, tạo thì cần tài khoản giáo viên, nên dòng chữ
    "có đồng hồ đếm giờ" mới chỉ có test `hasListening`. Mất mạng khi mở lại đề: chưa thử
  - **Chờ người dùng** (cần đăng nhập giáo viên, mật khẩu nằm trong `.env`): mở "Kết quả" của Test 3, thấy các lượt
    của học viên thử (1 Thi thật đã nộp 0/198, 1 Ôn luyện Part 3 đang làm, 1 Ôn luyện Part 5 đã nộp 1/29) — từ đợt kiểm tra 2026-12-20 có thêm vài lượt Thi thật và Ôn luyện Part 3 đang làm dở, bấm vào
    một lượt để xem bài làm

## Quản lý đề và nguồn đề (plan: docs/superpowers/plans/2026-12-20-exam-admin-and-sources.md)

- [x] Q1 — Trang "Quản lý đề" (tìm theo tên, lọc kỹ năng và trạng thái) và trang riêng để tạo đề / sửa đề
- [x] Q2 — Mỗi nhóm nghe phát đoạn audio của chính nó, nên đề trộn từ nhiều Test vẫn nghe được
- [x] Q3 — "Lấy câu từ đề có sẵn": chọn nhóm câu (hoặc cả một Part) từ các đề đã đăng để ghép thành đề mới, đánh số lại từ câu 1
- [x] Q4 — API nhận loại nhập `custom` (migration 00012)
- [x] Q5 — Worker ghép nhóm và tạo bản nháp cho đề tự soạn (không chia Part, mặc định Grammar, Cơ bản)
- [x] Q6 — Worker đọc đề tự soạn từ đầu đến cuối: mọi trang thuộc một đề, prompt không nhắc TOEIC, không chạy phần audio
- [x] Q7 — Trang "Nhập đề từ file" có loại "Đề tự soạn"; duyệt bản nháp sửa được Kỹ năng, Trình độ, Thời gian
  - `make test`, `make lint`, `pnpm format:check`, `pnpm --filter web build`: đều qua; worker 168 test qua
  - Rà soát cả nhánh (agent code-reviewer) rồi sửa 5 lỗi, mỗi lỗi có test hỏng trước: đề tự soạn có trang lời thoại không
    còn làm worker lỗi; đề quá 200 câu giờ báo "Đề quá 200 câu…" và bỏ phần quá; số câu in hai lần được báo; Thi thật
    không nhảy sang nhóm chép từ Test khác có audio riêng; trang sửa đề báo lỗi khi không tải được đề
  - Sửa thêm 5 lỗi nhỏ từ lần rà soát: AI giải riêng câu có ảnh của đề tự soạn; lời báo thiếu trang đề hay đáp án
    của đề tự soạn không ghi "Test 1"; đổi đề nguồn nhanh không còn hiện nhóm của đề chọn trước; chép nhóm nghe không
    có audio thì báo cô; kiểm tra `partLabel` chạy trước dòng "ok"
  - **Chạy thật** (tài khoản `[Dữ liệu mẫu] Học viên thử`, đề "Đề ETS 2023 – Test 3"): Thi thật phát audio chung từ
    đầu, không có nút "Nghe lại"; Ôn luyện Part 3 có "Nghe lại", bấm thì audio nhảy tới đoạn của nhóm. Không tràn ngang
    ở 390 và 1440px. Migration 00012 chạy lên, xuống, lên lại trên DB dev
  - **Giả lập API** (trang giáo viên, vì mật khẩu giáo viên nằm trong `.env`), ở 390 và 1440px: danh sách đề lọc và xoá;
    tạo đề rồi sửa tiếp; ghép nhóm từ hai Test (audio và mốc giờ đi theo nhóm); tải lên "Đề tự soạn" gửi `kind: custom`;
    trang sách ghi "Đề"; bản nháp đổi Kỹ năng thành Vocabulary, Thời gian 25 rồi lưu đúng; nhóm không có Part hiện
    "Nhóm câu 1"
  - **Chỉ kiểm bằng test:** worker đọc đề tự soạn (client AI giả); chưa gọi AI thật cho đề tự soạn
  - **Chờ người dùng** (đăng nhập giáo viên): (1) mở Quản lý đề, tìm, tạo đề mới; (2) ghép một đề từ Part 5 của Test 3
    và Part 3 của một Test khác, đăng, mở bằng tài khoản học viên thử và nghe được nhóm Part 3; (3) nếu đồng ý tốn lượt
    AI: tải một PDF đề tự soạn, duyệt, đăng; (4) nếu có: tải một sách TOEIC NXB khác

## Từ vựng theo lớp (spec: docs/superpowers/specs/2026-12-20-class-vocab-design.md)

- [x] L1 — Kho từ: migration, dán bảng/CSV để nhập, kho lớp không hiện ở /tu-vung, script chuyển `từ vựng.pdf`
  - Xong và đã chạy thật (Chrome qua Playwright, 390 và 1440px, tài khoản `[Dữ liệu mẫu] Cô thử`): dán bảng có dòng lỗi → xem trước báo
    "Dòng 4: Thiếu nghĩa", phải tick "Bỏ qua các dòng lỗi" mới lưu được; kho mới không có trong `/v1/vocab-sets` công khai
  - Script `scripts/vocab_pdf.py`: chạy thử 2 trang (3–4) bằng khóa thật: 2 lượt gọi, ~0,0033 USD, 17 từ đúng dấu và phiên âm.
    Chạy đủ 59 trang (4–62, đã đồng ý): 59 lượt gọi, 290 221 token vào / 78 551 token ra, ~0,15 USD, ra đủ 1200/1200 từ,
    STT liền từ 1 đến 1200. Cần cô xem lại: từ số 361 "huge" có nghĩa nằm ở cột "Họ của từ" (PDF bày như vậy); cột ví dụ chỉ
    có tới từ số 660. File CSV không commit, cô dán vào trang "Kho từ vựng" để nhập
- [x] L2 — Lớp và học sinh trong lớp. Đã chạy thật (390 và 1440px): tạo lớp `[Dữ liệu mẫu] T2-T4-T6 18h`, tìm
      `hs-thu` thấy đúng 1 học sinh, thêm / bỏ / thêm lại; sửa mốc vượt kho từ thì báo "Mốc phải nằm trong kho từ của lớp."
- [x] L3 — Màn hình kiểm tra trên lớp: mốc tiến độ, học bù, sửa mốc. Đã chạy thật (kho 45 từ, 390 và 1440px):
      kiểm 1–20 → ← → / Space lật / Đổi chiều / Reset / Đọc ngược (bắt đầu từ 20) / R → "Kết thúc buổi" thì trang lớp
      hiện "21 → 40"; "Mở lại (học bù)" 1–20 không đổi mốc; gõ 30 từ thì đoạn bị cắt ở 21–45; sửa mốc 40 → đoạn cuối
      41–45 → "Lớp đã học hết kho từ"; sửa mốc về 20. Test `TestClassSessions` kiểm bấm "Kết thúc" hai lần không nhảy hai đoạn
- [x] L4 — Trang học sinh "Lớp của tôi". Đã chạy thật (390 và 1440px, tài khoản `[Dữ liệu mẫu] Học sinh thử`): thẻ lớp
      "Lớp đã học tới từ 20 / 45"; mở lớp thì đoạn 21–40 "Sắp kiểm tra" được chọn sẵn, 20 thẻ bắt đầu từ word21; đoạn cuối
      41–45 có 5 từ; "Xem hết" 45 từ; tài khoản ngoài lớp mở link lớp thấy "Không tìm thấy lớp", chưa đăng nhập thì được mời
      đăng nhập; `/tu-vung` vẫn như cũ, không có kho của lớp. Console trình duyệt không có lỗi
- [x] L5 — Xin học ghép 1 buổi / chuyển lớp, cô duyệt. Đã chạy thật (390 và 1440px, học sinh mẫu mới
      `[Dữ liệu mẫu] Học sinh ghép lớp …` được thêm vào lớp 45 từ): xin học ghép hôm nay → "Đang chờ", menu quản trị hiện số
      yêu cầu chờ; cô trả lời "Ok em…" và Duyệt → yêu cầu sang tab "Đã xử lý"; học sinh thấy lớp kia gắn "Học ghép hôm nay",
      thấy lời cô và mở được lớp; xin chuyển hẳn → cô duyệt ở 390px → học sinh chỉ còn lớp mới. `TestClassRequests` kiểm
      thêm: ngày hôm qua / thiếu ngày → 422, gửi trùng → 409, giáo viên gửi → 403, sang ngày mai thì lớp học ghép trả 404,
      duyệt lại yêu cầu đã xử lý → 409, học sinh gọi route quản trị → 403

- Kiểm chứng (21/12/2026, nhánh `feat/class-vocab`):
  - **Chạy thật** trên Chrome (Playwright, 390 và 1440px, dev stack Docker): toàn bộ L1–L5 như ghi ở trên; sau review chạy
    thêm: form "Sửa lớp" để mở trong lúc kiểm tra rồi bấm Lưu vẫn giữ mốc 20 (trước khi sửa bị về 0); Back sau "Kết thúc
    buổi" không mở lại buổi đã xong; mốc 35 (lệch lưới 20) thì trang học sinh có thẻ đoạn "36–45 · Sắp kiểm tra" chọn sẵn. Buổi
    thường bắt đầu vượt mốc (mốc 40, kiểm 43–45) bị từ chối với lời nhắn dùng "Sửa mốc" (cả 390 và 1440px).
  - Bước "Chạy thật" của plan ↔ ảnh chụp trong `screenshots/` (thư mục không commit), mỗi luồng có cả `-390` và `-1440`:

    | Task | Luồng                                                               | Ảnh                                                                                                                                            |
    | ---- | ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
    | 3    | Dán bảng, xem trước, lưu kho; `/tu-vung` không có kho lớp           | `quan-tri_tu-vung`, `quan-tri_tu-vung-import`, `tu-vung`                                                                                       |
    | 6    | Tạo lớp, thêm / bỏ học sinh mẫu                                     | `quan-tri_lop`, `quan-tri_lop_id`                                                                                                              |
    | 9    | Kiểm 1–20, kết thúc, trang lớp hiện "21 → 40"                       | `quan-tri_lop_kiem-tra`, `quan-tri_lop_id-sessions`, `review-i1-class`                                                                         |
    | 10   | Học sinh thấy lớp, đoạn "Sắp kiểm tra", lật thẻ, đánh dấu đã thuộc  | `lop-cua-toi`, `lop-cua-toi_id`, `lop-cua-toi_id-known`, `review-i3-offgrid`                                                                   |
    | 12   | Xin học ghép → cô duyệt → thấy lớp; xin chuyển → cô duyệt → đổi lớp | `l5-student-request`, `l5-teacher-pending`, `l5-teacher-done`, `l5-student-visit-approved`, `l5-student-transfer`, `l5-student-after-transfer` |
    | Sửa  | Bỏ sót từ khi buổi thường vượt mốc (I-4)                            | `review-i4-skip`                                                                                                                               |

    Task 1 (đọc bảng), 2, 5, 7, 8, 11 là API, kiểm bằng test Go; Task 4 là script PDF, chạy thật bằng khóa AI (59 trang).

  - Lỗi nhỏ từ review cũng đã sửa. Chạy thật ở 390 và 1440px (ảnh `minor-*`):
    - khách chưa đăng nhập mở link lớp thì được mời đăng nhập rồi quay lại đúng lớp;
    - giáo viên không thấy form xin học ghép / chuyển lớp;
    - ô "Số từ" xoá trống được, gõ 5 thì ra 5 thẻ;
    - mất mạng khi tải lớp thì báo lỗi, không quay mãi;
    - tab "Đã xử lý" lọc ngay trên server.

    Chỉ kiểm bằng test Go:
    - bảng dùng dấu `;`, hoặc có dòng trống ở đầu;
    - dán 5000 dòng (~2 MB);
    - bấm lại "Kết thúc buổi" trong 30 giây thì không ghi trùng lịch sử;
    - `kind` sai có lời báo riêng;
    - ngày học ghép quá 1 năm bị từ chối, học ghép đã qua ngày chỉ còn từ chối được.

  - **Chỉ kiểm bằng test** (chưa bấm tay): bấm "Kết thúc buổi" hai lần không nhảy hai đoạn (`TestClassSessions`); đổi kho
    ngắn hơn mốc → 422 (`TestClasses`); học sinh bị bỏ khỏi lớp → 404 (`TestClassAccess`; trang "Không tìm thấy lớp" thì đã
    chạy thật với tài khoản ngoài lớp); kho 1195 từ, đoạn cuối 1181–1195 (`ranges.check.ts`, `deck.check.ts`; trình duyệt
    mới chạy với kho 45 từ); lớp học ghép sang ngày hôm sau → 404 (`TestClassRequests` truyền ngày mai); các kiểu bảng dán
    (ô nhiều dòng, BOM, ô bắt đầu bằng dấu ngoặc kép, `TestParseTable`).
  - **Chưa kiểm** (chỉ đọc code): hai giáo viên cùng duyệt một yêu cầu (khoá `FOR UPDATE`), hai lần gửi yêu cầu cùng lúc
    (unique index); dán đủ 1200 từ của file CSV qua giao diện (cô sẽ dán).
  - Integration test chạy thật trên Postgres (`TEST_DATABASE_URL`, không bị bỏ qua): `TestVocabDecks`, `TestClasses`,
    `TestClassSessions`, `TestClassAccess`, `TestClassRequests`.
  - Dữ liệu mẫu để lại trong DB dev (đều gắn `[Dữ liệu mẫu]`): cô `co-thu@example.com`, học sinh `hs-thu@example.com`,
    các học sinh `ghep-lop-…` / `ngoai-lop-…@example.com`, kho "Kho thử", "Kho 45 từ", các lớp "T2-T4-T6 18h", "Lớp kiểm
    tra 45 từ", "Lớp thử màn kiểm tra …", cùng lịch sử buổi và yêu cầu do các lần chạy thử tạo ra

## Thời khóa biểu lớp học (2026-12-22)

- [x] `/quan-tri/lop` là bảng thứ Hai – Chủ nhật, có sẵn ba khung giờ 07:00–10:00, 13:00–16:00, 18:00–21:00 cho cả bảy ngày (lớp học giờ khác nằm cùng buổi, giờ ghi trên thẻ). Đầu trang là lớp hôm nay kèm nút kiểm tra; tạo và sửa lớp trong hộp thoại; điện thoại xem từng ngày. Bấm ô trống để tạo lớp với thứ và giờ điền sẵn; lớp chưa có lịch nằm ở mục "Lớp chưa xếp lịch"
- [x] `/lop-cua-toi`: học sinh xem lịch tuần của các lớp mình học (chỉ xem); lớp học ghép chỉ hiện ở ngày hôm nay
- [x] "Ôn lại / kiểm tra lại" (trước là "Học bù"): Buổi trước, Từ đầu tới giờ, hoặc tự chọn đoạn; có ở trang lớp và trên thẻ lớp hôm nay. Không đổi mốc
- [x] Bảng `class_slots` (migration 00015), trường `slots` trong API lớp. Một lớp không được tự trùng giờ; hai lớp khác nhau thì được
  - Kiểm: `TestClassSlots`, `TestCheckSlots`, `schedule.check.ts`; chạy thật trên trình duyệt (tạo từ ô trống, sửa lịch, báo trùng giờ) ở 1440px, xem lịch và mở form ở 390px
  - Chưa làm: nghỉ lễ hoặc đổi giờ riêng một buổi

## Mã lớp, danh sách học sinh, nội dung trang chủ (2026-12-22)

- [x] Mã lớp: cô tạo / đổi / khoá mã ở trang lớp, gửi link hoặc cho quét mã QR (phóng to để chiếu, tải ảnh PNG); học sinh tự vào ở `/vao-lop/[code]` hoặc nhập mã ở `/lop-cua-toi` (migration 00016)
- [x] `/quan-tri/hoc-sinh`: tìm, lọc "Chưa có lớp", thêm nhiều bạn vào lớp một lần (tích chọn hoặc dán email)
- [x] `/quan-tri/chuong-trinh`, `/quan-tri/giao-vien`, `/quan-tri/thanh-tich`: thêm, sửa, xoá, đổi thứ tự, ảnh (bảng `showcase_items`, migration 00017). Ảnh được thu nhỏ trên máy cô và chỉ tải lên khi bấm Lưu; ảnh bị thay hoặc xoá thì xoá khỏi kho file
- [x] Trang chủ: giáo viên lướt ngang, tự chạy vòng tròn mỗi 10 giây; thành tích hiện lưới 3 × 3 (điện thoại 3 thẻ); `/thanh-tich` hiện tất cả. Chưa có dữ liệu thật thì hiện thẻ mẫu `[...]`
  - Kiểm: `TestJoinCode`, `TestBulkMembers`, `TestLoginLimitPerAccount`, `TestShowcase`; chạy thật trên trình duyệt ở 1440px và 390px

## Giao diện trang quản trị (2026-12-23)

- [x] Một bộ nút chung (`apps/web/app/quan-tri/ui.tsx`), cao từ 40px, có biểu tượng: Sửa / Xem / Kết quả nằm cạnh nhau, nút Xóa viền đỏ đứng tách riêng
- [x] Hộp thoại xác nhận (`useConfirm`) thay kiểu "bấm lần nữa": xóa đề, phần, câu, đáp án, sách tải lên, kho từ, thẻ trang chủ; bỏ học sinh khỏi lớp; đổi / khóa mã lớp; từ chối yêu cầu; đọc lại bản nháp. Nút Hủy được chọn sẵn, lỗi hiện ngay trong hộp thoại. Câu hoặc đáp án còn trống thì xóa luôn
- [x] Soạn đề và duyệt đề: bấm vào chữ cái A B C D để chọn đáp án đúng; thanh Lưu luôn nằm cuối màn hình; danh sách sách tải lên có nút Xem và Xóa
- [x] Menu chia ba nhóm: Đề thi, Lớp học, Nội dung trang web
  - Kiểm: chạy trên Chrome ở 390px và 1440px với API giả lập (Docker tắt), chưa chạy với API thật

## Cài web lên điện thoại như app (2026-12-25)

- [x] Web cài được lên màn hình chính iPhone / Android (manifest, icon PNG), thay cho việc đưa app lên App Store lúc này
- [x] `/cai-app`: hướng dẫn cho iPhone và Android, nút "Cài app ngay" khi trình duyệt hỗ trợ; link ở menu điện thoại và chân trang
  - Kiểm: chạy bản build trên Chrome máy tính ở 390px và 1440px (Chrome báo đủ điều kiện cài, nút mở đúng hộp thoại cài)
  - Chưa kiểm: iPhone và Android thật (cần HTTPS), nghe audio đề thi trong app đã cài
  - Không có service worker: app cần mạng, chưa có thông báo đẩy

## Chuẩn bị Cloudflare R2 (2026-12-26)

- [x] Rà code tải file: dùng được với R2, không phải viết lại. Hướng dẫn ở `docs/cloudflare-r2.md`
- [x] Lệnh `api check-storage`: thử tải lên, link công khai, CORS và kho riêng của đề bán
  - Kiểm: `TestCheck`, `TestPrivateBucketIsClosed` và chạy lệnh thật trên SeaweedFS
  - Chưa kiểm: R2 thật (chưa có tài khoản và tên miền), gồm cả phần tải lên của `ocr-worker`

## Tự động deploy lên VPS (2026-12-28)

- [x] CI xanh trên `main` → image lên GHCR → SSH vào VPS → backup, migrate, chạy bản mới, lỗi thì quay về image cũ. Chưa đặt `VPS_HOST` thì bỏ qua deploy
- [x] Caddy sau Cloudflare, script dựng VPS, backup hằng đêm lên R2, script khôi phục. Hướng dẫn: `docs/deploy.md`
- [x] Dùng được VPS cũ mà không phá dự án cũ; `restore.sh` thay địa chỉ file khi chuyển tên miền; sổ tay lệnh: `docs/vps-ssh.md`
- [x] Gửi email qua SMTP có đăng nhập (STARTTLS); `seed` trên production chỉ tạo tài khoản cô; tên miền `msnhungenglish.com`
  - Kiểm: test Go cho email, chạy Caddy thật với web giả (IP khách, `www`, chặn đi vòng Cloudflare), build web với tên miền thật, actionlint
  - `deploy.sh` mới thử với `docker` giả (thành công, quay về bản cũ, migrate lỗi, backup lỗi)
  - Chưa kiểm: chạy cả stack bằng Docker, backup và khôi phục, `setup-vps.sh` trên VPS thật, SSH từ GitHub Actions

## Giao diện mới sau đăng nhập (2026-12-29)

Kế hoạch và báo cáo: `docs/superpowers/plans/2026-12-28-web-app-ui.md`. Quyết định: ADR 0004.

- [x] Ba giao diện Atlas (mặc định), Orbit, Tide và 10 lựa chọn nền; lưu vào tài khoản (migration 00019). Logo và font mới
- [x] `/hoc` là trang đầu của học sinh: nhiệm vụ hôm nay, XP, cấp, chuỗi ngày; `/huy-hieu`. Mọi trang học sinh dùng khung mới
- [x] Từ vựng: Cần ôn / Đã nhớ, vuốt, phím tắt, học lại nhóm cần ôn
- [x] Quản trị theo Tide, nút "Xem như học sinh", sửa các chỗ chật và khó bấm trên điện thoại
  - Kiểm: unit test Go, lint, build; trình duyệt ở 390px và 1440px với API giả (Docker tắt)
  - Chưa kiểm: migration 00019, SQL mới và integration test trên Postgres; API thật; iPhone và Android thật

## Bảng nhập và sửa kho từ (2026-12-31)

Đặc tả: `docs/superpowers/specs/2026-12-31-vocab-editor-ai-design.md` (phần 1). Kế hoạch: `docs/superpowers/plans/2026-12-31-vocab-editor.md`.

- [x] `/quan-tri/tu-vung/moi`: bỏ ô dán chữ, thay bằng bảng chia cột sẵn. Gõ thẳng vào ô, dán từ Excel / Google Sheets, hoặc thêm từ file `.csv`
- [x] `/quan-tri/tu-vung/{id}`: xem lại, tìm, sửa, thêm, xóa từ của kho đã lưu rồi lưu một lần. Xóa từ có hộp thoại xác nhận; rời trang khi chưa lưu thì hỏi lại
- [x] Xóa từ thì các từ sau được đánh số lại, mốc và lịch sử buổi của lớp đang dùng kho lùi theo; dấu "Đã nhớ" của từ được sửa vẫn giữ
- [x] API: `GET /v1/manage/vocab-sets/{id}`, `PUT /v1/manage/vocab-sets/{id}/words`; bỏ `POST …/words` cũ
  - Kiểm: `make test`, `make lint`, build web; Chrome ở 390px và 1440px với API và Postgres thật (kho mẫu 45 và 1200 từ, hai tab cùng sửa một kho)
  - Chưa kiểm: iPhone và Android thật; chép dán trực tiếp từ Excel (mới giả lập nội dung dán)
- [x] Phần 2: AI đọc file PDF / Word thành bảng từ (`docs/superpowers/plans/2026-12-31-vocab-ai-import.md`). Ô AI tự viết được tô cam, cô xem và sửa trước khi lưu. Migration 00020 và 00021, API `/v1/manage/vocab-imports`, worker `vocab_import.py`
  - Kiểm: `make test`, `make lint`, `make build`; chạy thật với OpenAI trên API, Postgres và S3 thật: 5 file, tính cả file thử hủy giữa chừng. Số đo ở `docs/ocr-worker.md`
  - Chưa kiểm: file Word có bảng lồng nhau phức tạp từ máy cô; iPhone và Android thật; R2 thật

## Nhiều kho từ cho một lớp, kho từ cộng đồng (2026-12-31)

Đặc tả: `docs/superpowers/specs/2026-12-31-class-multi-vocab-design.md`.

- [x] Một lớp gắn nhiều kho, mỗi kho có mốc riêng (migration 00022). Gắn kho là học sinh lớp đó thấy ngay; cô tích chọn, lọc theo trình độ A1–C2, thêm được ngay ở trang lớp
- [x] Kiểm tra, ôn lại, sửa mốc và lịch sử buổi đều theo từng kho. Gỡ kho đang học thì hỏi lại
- [x] Kho từ có trình độ và nút Công khai; kho công khai hiện ở `/tu-vung` cho mọi người, lọc theo trình độ
- [x] `/lop-cua-toi/[id]`: học sinh chọn chủ đề rồi chọn đoạn; chỉ tải được từ của kho đang gắn với lớp
  - Kiểm: 47 integration test trên Postgres thật (mới: `TestClassDecks`, `TestPublicDeck`, `TestClassDecksMigration`); migration chạy xuôi và ngược trên bản sao database dev (10 lớp, 15 buổi, giữ đủ kho và mốc); chạy cả luồng cô, học sinh, khách trên Chrome ở 390px và 1440px với API thật; tương phản chữ ở ba giao diện
  - Kiểm thêm: trang lớp mở sẵn ở máy này, thêm kho và kiểm một buổi ở máy khác, rồi thêm / gỡ kho ở máy đầu: mốc vẫn còn
  - Chưa kiểm: iPhone và Android thật
  - Biết trước: lịch sử buổi hiện 30 buổi gần nhất của cả lớp, nên nút "Buổi trước" của kho lâu không học có thể không hiện; lưu kho mới từ file AI chưa có ô trình độ (đặt sau khi lưu)

## Backlog — rà lại và làm sau

- [ ] Sửa đề đã đăng mà giữ kết quả cũ và chấm lại (hiện lưu lại đề đã đăng thì các bài đã nộp mất phần xem lại từng câu, nên sửa xong hết rồi mới bấm "Tạo đề")
- [ ] Nhắc và tự chạy lời giải AI cho đề thiếu lời giải
- [ ] Quy đổi điểm TOEIC (5–990) theo bảng trong sách; tạm thời chỉ hiện số câu đúng (không bịa số liệu)
- [ ] App mobile: giao diện đề TOEIC (2 chế độ, audio, ảnh) — làm sau khi web ổn
- [ ] Chặn tua audio chế độ Thi thật: hiện chỉ chặn ở giao diện, chấp nhận vì là luyện thi
- [ ] Phần B — Từ vựng từ PDF + kiểm tra cuối buổi + bảng xếp hạng tuần (spec riêng)
