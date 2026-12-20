# Thiết kế: Từ vựng theo lớp (kho từ, lớp học, kiểm tra trên lớp, tự học)

Ngày: 2026-12-20 · Trạng thái: chờ duyệt · Chỉ làm web (app điện thoại để sau)

## 1. Mục tiêu

Cô Nhung dạy theo sách, và mỗi lớp học thuộc dần một kho từ vựng (ví dụ 1200 từ trong `từ vựng.pdf`).

- Cô nhập kho từ một lần, tạo lớp, thêm học sinh vào lớp.
- Trên lớp, cô mở màn hình kiểm tra. Mỗi buổi kiểm 20 từ tiếp theo, cô đổi số được. Học sinh đọc theo thứ tự.
  Bấm "Kết thúc buổi" thì lần sau lớp tự bắt đầu từ đoạn kế tiếp.
- Học sinh đăng nhập là thấy lớp của mình và học flashcard theo đoạn 1–20, 21–40… hoặc xem hết.
- Làm sau cùng: học sinh xin học ghép một buổi hoặc chuyển hẳn sang lớp khác, kèm lời nhắn, cô duyệt. Việc này thay cho
  nhắn Zalo.

## 2. Hiện trạng

- Đã có bảng `vocab_sets` / `vocab_words` (cột `position`, `word`, `ipa`, `part_of_speech`, `meaning`, `example`)
  và `user_known_words`. Trang `/tu-vung` (component `VocabTrainer`) và app điện thoại đọc `GET /v1/vocab-sets`.
  Route này **công khai** và trả mọi bộ từ kèm toàn bộ từ.
- Học sinh tự đăng ký tài khoản (`role = 'student'`). Chưa có khái niệm lớp và chưa có màn hình xem danh sách học sinh.
- `từ vựng.pdf`: 62 trang, 1200 từ. Mỗi từ có các cột STT, Từ, Nghĩa tiếng Việt, Họ của từ, Từ loại – phiên âm, Ví dụ.
  **Lớp chữ của PDF hỏng**: mất dấu tiếng Việt ("chính phủ" → "ch�nh ph"), mất ký tự phiên âm, và từ trang 2 cột
  nghĩa lệch khỏi số thứ tự. Muốn lấy đúng thì phải đọc ảnh trang.
- Repo chưa có thư viện đọc `.xlsx`.

## 3. Quyết định đã chốt

| Chủ đề                | Quyết định                                                                                                                                                                                                                      |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Kho từ                | Dùng lại `vocab_sets` / `vocab_words`. Kho của lớp có `public = false` nên không hiện ở `/tu-vung` hay trong app. Các lớp dùng chung kho, sửa một lần là mọi lớp đều thấy.                                                      |
| Nhập kho              | Cô **dán bảng copy từ Excel hoặc Google Sheets**, hoặc tải file `.csv` (UTF-8). Server đọc bằng `encoding/csv` của Go. Cô xem trước rồi mới lưu. Nhận `.xlsx` trực tiếp để sau, vì phải thêm thư viện.                          |
| PDF 1200 từ           | Chuyển **một lần**: worker chụp ảnh trang, `gpt-5.6-luna` đọc ra CSV, cô soát trong Excel rồi nhập qua màn hình nhập kho. Phải báo chi phí và chờ người dùng đồng ý trước khi chạy. Không commit file từ vựng hay PDF vào repo. |
| Vào lớp               | Cô tìm học sinh theo tên hoặc email trong số tài khoản đã đăng ký, rồi thêm vào lớp. Một học sinh có thể ở nhiều lớp.                                                                                                           |
| Giờ học               | Không làm thời khoá biểu. Giờ học ghi trong tên lớp, ví dụ "T2-T4-T6 18h".                                                                                                                                                      |
| Cách kiểm             | Cô gọi tên, học sinh đọc **theo thứ tự**. Có Reset (về thẻ đầu), Đọc ngược, Lật thẻ, Đổi chiều Anh↔Việt. **Không** bốc ngẫu nhiên, **không** lưu kết quả từng học sinh.                                                         |
| Lưu gì                | Chỉ lưu mốc "lớp đã học tới từ số N" và lịch sử các buổi (đoạn từ, buổi thường hay học bù, thời điểm).                                                                                                                          |
| Phạm vi tự học        | Học sinh xem được **toàn bộ** kho từ của lớp. Đoạn sắp kiểm có nhãn "Sắp kiểm tra".                                                                                                                                             |
| Ghép lớp / chuyển lớp | Có **cả hai loại**: học ghép 1 buổi (kèm ngày) và chuyển hẳn. Làm **sau cùng** (phần L5).                                                                                                                                       |

## 4. Dữ liệu (migration `00013_class_vocab.sql`)

```sql
ALTER TABLE vocab_sets  ADD COLUMN public boolean NOT NULL DEFAULT true;   -- false = class deck
ALTER TABLE vocab_words ADD COLUMN family text    NOT NULL DEFAULT '';     -- "Họ của từ"

CREATE TABLE classes (
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name         text    NOT NULL,
    vocab_set_id bigint  NOT NULL REFERENCES vocab_sets (id) ON DELETE RESTRICT,
    batch_size   integer NOT NULL DEFAULT 20 CHECK (batch_size BETWEEN 1 AND 200),
    progress     integer NOT NULL DEFAULT 0  CHECK (progress >= 0),  -- last word position checked
    created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE class_members (
    class_id bigint NOT NULL REFERENCES classes (id) ON DELETE CASCADE,
    user_id  bigint NOT NULL REFERENCES users (id)   ON DELETE CASCADE,
    added_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (class_id, user_id)
);

CREATE TABLE class_sessions (
    id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    class_id   bigint  NOT NULL REFERENCES classes (id) ON DELETE CASCADE,
    from_pos   integer NOT NULL,
    to_pos     integer NOT NULL CHECK (to_pos >= from_pos),
    kind       text    NOT NULL CHECK (kind IN ('normal', 'makeup')),
    ended_at   timestamptz NOT NULL DEFAULT now(),
    created_by bigint REFERENCES users (id) ON DELETE SET NULL
);
CREATE INDEX class_sessions_class_idx ON class_sessions (class_id, ended_at DESC);
```

- `position` của từ là thứ tự dòng khi nhập (1, 2, 3…). Đoạn từ đều tính theo `position`.
- Không xoá được kho từ khi còn lớp dùng kho đó (`RESTRICT`, API trả 409).
- Phần L5 thêm migration `00014_class_requests.sql`:

```sql
CREATE TABLE class_requests (
    id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id       bigint NOT NULL REFERENCES users (id)   ON DELETE CASCADE,
    from_class_id bigint REFERENCES classes (id)          ON DELETE SET NULL,
    to_class_id   bigint NOT NULL REFERENCES classes (id) ON DELETE CASCADE,
    kind          text   NOT NULL CHECK (kind IN ('visit', 'transfer')),
    visit_date    date,                                    -- required when kind = 'visit'
    message       text   NOT NULL DEFAULT '',
    status        text   NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    reply         text   NOT NULL DEFAULT '',
    created_at    timestamptz NOT NULL DEFAULT now(),
    decided_at    timestamptz,
    CHECK (kind <> 'visit' OR visit_date IS NOT NULL)
);
```

## 5. Quy tắc mốc tiến độ (server quyết định)

- Đoạn thường của buổi tới là `progress + 1 → min(progress + batch_size, số từ)`. Cô sửa được số từ ngay trên màn hình
  kiểm tra (chỉ cho buổi đó). Muốn đổi số mặc định thì sửa `batch_size` của lớp.
- `POST …/sessions` nhận `{from, to, kind}`. Server kiểm tra `1 ≤ from ≤ to ≤ số từ`.
  - `kind = normal`: ghi lịch sử và đặt `progress = GREATEST(progress, to)`, trong cùng một transaction.
  - `kind = makeup` (mở lại cho bạn vắng): chỉ ghi lịch sử, mốc giữ nguyên.
- Sửa mốc bằng tay (`PATCH` lớp, trường `progress`) dùng khi cô bấm nhầm "Kết thúc". Giá trị phải nằm trong
  `0 ≤ progress ≤ số từ`.
- `progress = số từ` nghĩa là lớp đã học hết. Màn hình báo "Lớp đã học hết kho từ" và chỉ còn cho mở học bù.

## 6. API (cập nhật `docs/openapi.yaml` rồi chạy `make api-client`)

Nhóm `staff` (admin và giáo viên):

| Route                                                  | Việc                                                                                                                                                                    |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /v1/manage/vocab-sets`                            | Mọi kho từ (cả công khai lẫn kho lớp), kèm số từ và số lớp đang dùng                                                                                                    |
| `POST /v1/manage/vocab-sets/parse`                     | `{text}` (bảng dán hoặc nội dung CSV) → `{words, errors}`, **không lưu**. Tự nhận dấu tab hay dấu phẩy, bỏ dòng tiêu đề, báo dòng thiếu Từ hoặc Nghĩa. Tối đa 5000 dòng |
| `POST /v1/manage/vocab-sets`                           | `{title, words}` → tạo kho `public = false`                                                                                                                             |
| `POST /v1/manage/vocab-sets/{id}/words`                | Nhập thêm từ vào **cuối** kho có sẵn                                                                                                                                    |
| `DELETE /v1/manage/vocab-sets/{id}`                    | Xoá kho. Trả 409 nếu còn lớp dùng                                                                                                                                       |
| `GET /v1/manage/students?q=`                           | Tìm học sinh theo tên hoặc email, tối đa 20 kết quả                                                                                                                     |
| `GET /v1/manage/classes` · `POST /v1/manage/classes`   | Danh sách lớp (tên, kho, mốc, sĩ số) · tạo lớp `{name, vocab_set_id, batch_size}`                                                                                       |
| `GET /v1/manage/classes/{id}`                          | Lớp, thành viên, 30 buổi gần nhất                                                                                                                                       |
| `PATCH /v1/manage/classes/{id}`                        | Sửa `name`, `vocab_set_id`, `batch_size`, `progress`                                                                                                                    |
| `DELETE /v1/manage/classes/{id}`                       | Xoá lớp                                                                                                                                                                 |
| `PUT` / `DELETE /v1/manage/classes/{id}/members/{uid}` | Thêm / bỏ học sinh. Chỉ nhận user có `role = 'student'`                                                                                                                 |
| `POST /v1/manage/classes/{id}/sessions`                | Kết thúc buổi (mục 5)                                                                                                                                                   |

Nhóm `signedIn`:

| Route                  | Việc                                                                                                                 |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `GET /v1/me/classes`   | Các lớp của tôi: tên, mốc, `batch_size`, số từ. Từ L5 có thêm lớp học ghép đã được duyệt cho **hôm nay**             |
| `GET /v1/classes/{id}` | Lớp kèm toàn bộ từ của kho (khoảng 1200 từ, dưới 200 KB). **404** nếu không phải thành viên, khách hôm nay hay staff |

- `GET /v1/vocab-sets` (công khai) chỉ trả kho có `public = true`. `ListVocabWords` lọc theo các kho đó, nên trang
  `/tu-vung` và app điện thoại không thay đổi.

Phần L5:

| Route                                                      | Việc                                                                                                                                                                             |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /v1/class-directory`                                  | (signedIn) Danh sách tên lớp để học sinh chọn lớp muốn vào                                                                                                                       |
| `GET` / `POST /v1/me/class-requests`                       | Yêu cầu của tôi · gửi yêu cầu `{to_class_id, kind, visit_date?, message}`. Mỗi cặp (học sinh, lớp đích) chỉ có một yêu cầu đang chờ; `visit_date` không được ở quá khứ           |
| `GET /v1/manage/class-requests?status=`                    | (staff) Danh sách yêu cầu                                                                                                                                                        |
| `POST /v1/manage/class-requests/{id}/approve` · `…/reject` | `{reply}`. Duyệt `transfer` thì trong một transaction: thêm vào lớp đích, bỏ khỏi `from_class_id`. Duyệt `visit` thì học sinh thấy lớp đích vào đúng `visit_date` (giờ Việt Nam) |

## 7. Giao diện web

Quản trị (thêm mục "Lớp học" và "Kho từ vựng" vào `AdminShell`):

- **`/quan-tri/tu-vung`**: danh sách kho từ. Nút "Nhập kho mới" mở ô dán và nút chọn file `.csv`. Bấm "Xem trước"
  thì gọi `parse`, hiện bảng và các dòng lỗi. Bấm "Lưu" thì tạo kho. Có hướng dẫn thứ tự cột:
  **STT · Từ · Nghĩa · Họ của từ · Từ loại · Phiên âm · Ví dụ** (cột STT chỉ để cô dễ soát, thứ tự lấy theo dòng).
- **`/quan-tri/lop`**: danh sách lớp, nút "Tạo lớp" (tên, chọn kho, số từ mỗi buổi).
- **`/quan-tri/lop/[id]`**:
  - mốc "Đã học tới từ N / 1200" và nút "Sửa mốc";
  - nút lớn **"Kiểm tra buổi này (từ N+1 → N+20)"**;
  - học sinh: ô tìm theo tên hoặc email để thêm, nút bỏ khỏi lớp;
  - lịch sử buổi, mỗi dòng có nút **"Mở lại (học bù)"**, và ô gõ đoạn từ để học bù tuỳ ý.
- **`/quan-tri/lop/[id]/kiem-tra?from=&to=&kind=`**: màn hình toàn trang, chữ to để chiếu.
  - Thẻ hiện mặt trước theo chiều đang chọn: mặc định là từ tiếng Anh, bấm Đổi chiều thì hiện nghĩa tiếng Việt.
    Lật thẻ thì thấy mặt còn lại cùng phiên âm, từ loại, họ của từ và ví dụ.
  - Có nút ← →, Lật, Đổi chiều, **Reset** (về thẻ đầu của chiều đang đọc) và **Đọc ngược** (đảo hướng, bắt đầu từ
    thẻ cuối). Phím tắt: ← → để chuyển thẻ, Space để lật, R để Reset.
  - Dòng trạng thái ghi "Thẻ 5/20 · từ số 25 · Buổi thường" (hoặc "Học bù").
  - Ô số từ, khi đổi thì đoạn từ được tính lại. Ô này chỉ có ở buổi thường và chỉ sửa được trước khi bấm thẻ đầu tiên.
  - Nút **"Kết thúc buổi"** gọi `sessions` rồi quay về trang lớp. Không có hộp thoại xác nhận, vì bấm nhầm thì đã có
    nút Sửa mốc.
- **`/quan-tri/yeu-cau`** (L5): yêu cầu đang chờ, mỗi yêu cầu có nút Duyệt hoặc Từ chối kèm lời nhắn.

Học sinh:

- **`/lop-cua-toi`**: các thẻ lớp, mỗi thẻ ghi tên và "Lớp đã học tới từ N". Chưa có lớp thì báo "Cô chưa thêm bạn
  vào lớp nào".
- **`/lop-cua-toi/[id]`**:
  - các nút đoạn 1–20, 21–40… (chia theo `batch_size` của lớp) và "Xem hết";
  - đoạn đã kiểm thì mờ đi, đoạn sắp kiểm có nhãn "Sắp kiểm tra". Mặc định mở đoạn sắp kiểm;
  - học bằng **`VocabTrainer` có sẵn**, đưa vào một bộ từ dựng từ đoạn đã chọn. Phần đánh dấu từ đã thuộc dùng lại
    `user_known_words`.
- Thêm mục "Lớp của tôi" vào menu tài khoản khi đã đăng nhập. Từ L5 có nút "Xin học ghép / chuyển lớp" và danh sách
  yêu cầu của tôi cùng trạng thái.

Giao diện theo legacy-html và token trong `packages/tokens` (skill `ui-page`). Mọi chữ hiển thị viết bằng tiếng Việt.

## 8. Chuyển `từ vựng.pdf` (làm một lần)

1. Script chạy trong container `ocr-worker` (đã có PyMuPDF và client OpenAI). Script chụp 62 trang, gửi từng trang
   cho `gpt-5.6-luna` và yêu cầu trả JSON theo các cột ở mục 7. Từ loại và phiên âm tách thành hai cột.
2. Ghép các trang, kiểm tra STT chạy liền từ 1 đến 1200, rồi báo số thiếu hoặc trùng. Xuất CSV UTF-8 có BOM để Excel
   mở không lỗi font. File xuất ra ngoài repo.
3. **Trước khi chạy:** báo số lượt gọi và chi phí ước tính, chờ người dùng đồng ý.
4. Cô soát file trong Excel rồi dán vào `/quan-tri/tu-vung`.

Script được commit, để sau này đọc sách từ vựng khác. File CSV và PDF thì không commit.

## 9. Lỗi và bảo mật

- Mốc tiến độ do server quyết định. Client chỉ giữ vị trí thẻ đang xem.
- `GET /v1/classes/{id}` kiểm tra quyền ở mỗi request. Không phải thành viên thì trả 404, không phải 403, để không lộ
  lớp nào tồn tại. Học sinh không xem được danh sách bạn cùng lớp.
- Bảng dán có tối đa 5000 dòng, mỗi ô tối đa 500 ký tự. Gặp lỗi thì báo theo số dòng.
- Thêm thành viên không phải học sinh, hoặc dùng `vocab_set_id` không tồn tại, thì trả lỗi 422.

## 10. Kiểm thử

- Go, unit: đọc bảng dán (dấu tab, dấu phẩy, ô có dấu ngoặc kép và xuống dòng, dòng tiêu đề, dòng thiếu nghĩa, quá
  5000 dòng).
- Go, tích hợp (cần `TEST_DATABASE_URL`):
  - buổi thường đẩy mốc, học bù không đẩy, đoạn vượt số từ bị từ chối, sửa mốc ngoài khoảng bị từ chối;
  - người ngoài lớp nhận 404, thành viên và staff xem được;
  - `/v1/vocab-sets` không trả kho lớp;
  - xoá kho đang được lớp dùng trả 409;
  - L5: duyệt `transfer` thì đổi lớp, duyệt `visit` thì lớp chỉ hiện đúng ngày `visit_date`.
- Test router khớp spec (`internal/app`) phải qua.
- Web: typecheck và build. Hàm chia đoạn (`1–20, 21–40…`, đoạn cuối lẻ) và hàm Reset/Đọc ngược của màn hình kiểm tra
  viết thành hàm thuần, mỗi hàm có một test nhỏ.
- Chạy thật trên dev stack:
  - tạo kho từ bảng dán, tạo lớp, thêm học sinh mẫu `[Dữ liệu mẫu]`;
  - kiểm 1–20 rồi kết thúc, mở lại lớp thì thấy 21–40, học bù 1–20 thì mốc không đổi;
  - đăng nhập học sinh, học đoạn "Sắp kiểm tra";
  - kiểm tra giao diện ở các bề rộng 390 và 1280px.

## 11. Các phần (ghi vào `docs/progress.md`)

- L1: migration, nhập kho từ (parse/tạo/nhập thêm/xoá), lọc `public` ở route công khai, trang `/quan-tri/tu-vung`,
  script chuyển PDF (chạy sau khi được đồng ý chi phí).
- L2: lớp và thành viên (API, `/quan-tri/lop`, `/quan-tri/lop/[id]`).
- L3: phiên kiểm tra (API `sessions`, sửa mốc, màn hình `kiem-tra`).
- L4: trang học sinh `/lop-cua-toi`.
- L5: yêu cầu học ghép / chuyển lớp.

## 12. Không làm

App điện thoại, thời khoá biểu, lưu kết quả từng học sinh, bốc thẻ ngẫu nhiên, nhận `.xlsx` trực tiếp, sửa từng từ
ngay trên web (sửa trong Excel rồi nhập lại), thông báo qua email hoặc Zalo khi có yêu cầu mới.
