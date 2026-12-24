# Thiết kế: Bán đề chọn lọc (VietQR + SePay)

Ngày: 2026-12-24 · Trạng thái: đã duyệt · Chỉ làm web (app điện thoại để sau)

## 1. Mục tiêu

- Cô chọn những đề hay nhất để bán trên web. Học sinh trả tiền bằng VietQR, tiền vào thì đề tự mở.
- Người mua làm đề trên web (chấm điểm, lời giải) **và** tải PDF về in. Đề nghe tải kèm được MP3.
- Có giỏ hàng, combo, mã giảm giá. Hoàn tiền xử lý qua một email riêng.
- Phần tiền và quyền xem đề làm kỹ. Đề thường, từ vựng và lớp học vẫn miễn phí để thu hút học sinh.

**Đạt khi:** không ai lấy được nội dung đề bán qua web/API nếu chưa mua; không khoản tiền nào hệ thống nhận được thông báo mà bị
mất dấu; người đã mua không mất đề khi cô ngừng bán.

## 2. Hiện trạng cần sửa

1. `GET /v1/exams` trả `audio_url` của mọi đề cho cả khách.
2. Bucket S3 cho đọc công khai. Ai có link ảnh/audio đều mở được, mãi mãi.
3. `attempt.Start` chỉ kiểm tra `published`, không kiểm tra `visibility`.
4. `attempt.Result` trả đáp án theo nội dung đề hiện tại. Đề đổi từ miễn phí sang bán thì người từng làm vẫn xem được.
5. Bảng `orders` cũ bắt buộc `course_id` và chỉ nhận vnpay/momo, nên không dùng lại. Không sửa migration cũ.

## 3. Quyết định

| Chủ đề          | Quyết định                                                                                           |
| --------------- | ---------------------------------------------------------------------------------------------------- |
| Cổng thanh toán | SePay, bắt đầu với gói miễn phí 50 giao dịch/tháng (có webhook; vượt thì tính phí).                  |
| Quyền dùng      | Mua một lần, dùng mãi. Phải đăng nhập. Học sinh trong lớp cũng phải mua.                             |
| PDF             | Cô tự tải lên. Mỗi lượt tải được đóng dấu email và mã đơn trên từng trang.                           |
| Giỏ hàng        | Lưu id trên trình duyệt (`localStorage`). Giá luôn do server tính, giỏ không giữ giá.                |
| Combo           | Nhóm từ 2 đề bán trở lên, có giá riêng. Người mua nhận các đề có trong combo **lúc tạo đơn**.        |
| Mã giảm giá     | Giảm % hoặc số tiền, có hạn dùng và tổng số lượt. Mỗi tài khoản dùng một mã một lần, mỗi đơn một mã. |
| Hoàn tiền       | Học sinh gửi email, cô tự chuyển khoản lại rồi bấm "Đã hoàn tiền". Web không tự chuyển tiền.         |
| Ngừng bán       | Chỉ ẩn khỏi cửa hàng. Đề đã có người mua thì không xóa được.                                         |

## 4. Dữ liệu (migration `00018_paid_exams.sql`)

- `exams`: thêm `price_vnd` (0 = miễn phí), `sale_blurb`, `pdf_url`.
- `bundles` (tên, mô tả, giá, đang bán) và `bundle_exams`.
- `coupons`: `code` UNIQUE (chữ hoa), `percent` hoặc `amount_vnd` (đúng một trong hai), `expires_at`, `max_uses`, `active`.
- `exam_orders`: `code` UNIQUE, `user_id`, `subtotal_vnd`, `discount_vnd`, `total_vnd`, `coupon_id`,
  `status` (`pending` / `paid` / `refunded`), `expires_at`, `paid_at`, `refunded_at`, `confirmed_by`, `note`.
- `exam_order_lines`: tên và giá từng món, chụp lại lúc tạo đơn (để hiển thị).
- `exam_order_exams` (`order_id`, `exam_id`): đơn này mở những đề nào. **Sở hữu đề = có dòng ở đây thuộc đơn `paid`.**
- `bank_transactions`: `sepay_id` UNIQUE, số tiền, nội dung, tài khoản, mã tham chiếu, `order_id`,
  `status` (`matched` / `review` / `resolved`), lý do, `resolved_by`, `note`.

Tiền là số nguyên VND. Các bảng đơn và giao dịch không bao giờ bị xóa từ web.

## 5. Quyền xem đề

Một hàm duy nhất quyết định: giáo viên/admin, **hoặc** đã mua, **hoặc** đề miễn phí đang đăng (và đã đăng nhập nếu `members`).

- Dùng ở: xem đề, bắt đầu làm, xem lời giải, tải PDF, tải MP3. Không có quyền thì trả 404.
- Xem lại bài cũ mà không còn quyền: vẫn thấy điểm, không thấy câu hỏi và đáp án.
- `GET /v1/exams` bỏ đề bán với người không phải giáo viên, và không trả `audio_url` cho họ.
- Cửa hàng có API riêng, chỉ trả tên, mô tả, kỹ năng, trình độ, số phút, số câu, giá.

## 6. File của đề bán

- Thêm **bucket riêng không công khai** (`S3_PRIVATE_BUCKET`). Dev sửa `infra/docker/s3/entrypoint.sh`.
- DB lưu URL gốc chưa ký. Khi đọc, server ký link có hạn 6 giờ (đủ cho đề dài nhất 300 phút). Khi lưu, server bỏ phần chữ ký,
  để trình soạn đề không ghi link hết hạn vào DB.
- Khi đặt giá cho đề, server chép ảnh và audio từ bucket công khai sang bucket riêng rồi đổi link. File gốc giữ lại vì bản nháp
  có thể còn dùng, và màn hình báo cho cô biết: ai đã có link cũ vẫn mở được. Đề từng công khai không nên đem bán.
- Đề bán không nhận link ảnh/audio từ trang ngoài.
- PDF: chỉ nhận PDF, tối đa 50 MB. API đóng dấu rồi trả file, không đưa link gốc. Mỗi lúc chỉ đóng dấu một file, giới hạn 10 lượt
  tải/giờ mỗi tài khoản. Không đóng dấu được thì báo lỗi, **không** trả bản chưa đóng dấu.
- Dự kiến dùng `pdfcpu`. Việc đầu tiên của phần này là thử với PDF scan thật; không đạt thì báo lại trước khi đổi thư viện.

## 7. Đặt mua

1. Client gửi danh sách id đề, id combo và mã giảm giá. **Không có trường giá.**
2. Server kiểm tra món đang bán, chưa sở hữu, không trùng nhau (đề lẻ nằm trong combo thì báo bỏ đề lẻ). Combo có đề đã sở hữu thì
   vẫn mua được với giá nguyên, và trang báo rõ trước khi trả tiền; đã sở hữu cả combo thì chặn.
3. Giá bán tối thiểu 10.000đ. Tiền giảm không vượt tổng tiền, và tổng được làm tròn xuống nghìn đồng.
4. Server khóa dòng mã giảm giá khi đếm lượt. Lượt đã dùng = đơn `paid` + đơn `pending` còn hạn.
5. Tổng bằng 0đ thì đơn hoàn tất ngay. Còn lại thì tạo đơn `pending`, hạn 24 giờ. Bấm mua lại cùng giỏ thì dùng lại đơn cũ.
6. Mã đơn: `MN` + 8 ký tự ngẫu nhiên bằng `crypto/rand` (chữ hoa và số, bỏ ký tự dễ nhầm).
7. Trang thanh toán hiện tóm tắt đơn, ảnh VietQR của SePay (tài khoản, số tiền, mã đơn) và thông tin chuyển khoản dạng chữ.
   Trang hỏi trạng thái mỗi 3 giây. Chỉ chủ đơn xem được; người khác nhận 404.
8. Giới hạn 10 lần tạo đơn/phút và 10 lần thử mã giảm giá/phút mỗi tài khoản.

## 8. Webhook SePay (`POST /v1/webhooks/sepay`)

1. Đọc body thô, tối đa 64 KB. Kiểm tra `X-SePay-Signature` = HMAC-SHA256 của `{timestamp}.{body}`, so sánh constant-time.
   Thiếu `SEPAY_WEBHOOK_SECRET` thì từ chối tất cả và nút mua bị tắt.
2. Chấp nhận timestamp lệch tối đa 1 giờ. SePay gửi lại trong khoảng 33 phút và tài liệu không nói có ký lại hay không. `sepay_id` UNIQUE
   đã chống phát lại.
3. Bỏ qua field lạ. Chỉ xử lý `transferType = "in"` vào đúng tài khoản cấu hình (`accountNumber` hoặc `subAccount`).
4. Trong **một** DB transaction: ghi giao dịch (trùng id thì dừng, trả thành công), khóa dòng đơn, so tiền, mở đơn.
5. Tìm đơn theo `code`; nếu trống thì tìm mã trong `content`, không phân biệt hoa thường.

| Tình huống                                                  | Xử lý                                |
| ----------------------------------------------------------- | ------------------------------------ |
| Đúng mã, đúng số tiền, đơn `pending` (kể cả quá hạn)        | Mở đề                                |
| Đúng tiền nhưng mọi đề trong đơn đã sở hữu qua đơn khác     | Lưu, đưa vào "Cần xử lý" để hoàn lại |
| Thiếu tiền, thừa tiền, không có mã, đơn đã trả hoặc đã hoàn | Lưu, đưa vào "Cần xử lý"             |
| Sai chữ ký                                                  | 401, không lưu                       |
| Lỗi DB                                                      | 5xx để SePay gửi lại                 |

Các trường hợp đã lưu đều trả 200 và `{"success": true}`. Email biên nhận gửi sau khi transaction xong; gửi lỗi thì chỉ ghi log, đề vẫn mở.

**Cô xử lý tay:** gắn giao dịch vào đơn và xác nhận, hoặc đánh dấu đã xử lý. Nếu webhook mất hẳn, cô đối chiếu sao kê rồi xác nhận đơn.
Cả hai bắt buộc nhập ghi chú, có hộp thoại xác nhận và lưu lại ai làm, lúc nào.

## 9. Hoàn tiền

- Trang đơn hàng có nút "Yêu cầu hoàn tiền", mở email tới `SITE.refundEmail` với mã đơn điền sẵn.
- Địa chỉ này là email riêng, để `[Email hoàn tiền]` trong `lib/site.ts` tới khi cô cung cấp. Chưa có thì ẩn nút và hiện hotline.
- Cô chuyển khoản lại, rồi bấm "Đã hoàn tiền" và nhập ghi chú. Cả đơn chuyển sang `refunded`, các đề của đơn khóa lại (trừ đề còn
  sở hữu qua đơn khác), học sinh nhận email. Không hoàn từng món trong đơn. PDF đã tải thì không thu hồi được.

## 10. Màn hình

- Header thêm **Đề chọn lọc** (`/de-chon-loc`) và biểu tượng giỏ hàng. Menu đã có 7 mục, nên phải kiểm tra tràn ở 768–1024px.
- `/de-chon-loc` (đề và combo), `/gio-hang`, `/don-hang/[code]`, `/de-da-mua`.
- Quản trị: mục bán trong trang soạn đề; `/quan-tri/don-hang`, `/quan-tri/combo`, `/quan-tri/ma-giam-gia`.
- Không có số "đã bán", đánh giá, hay lời hứa "trúng đề", "đảm bảo điểm".
- Trang chính sách thanh toán đang ghi phòng thi thử miễn phí, cần sửa. Nội dung pháp lý chưa có vẫn để `[...]`.

## 11. Cấu hình

`.env.example` thêm `SEPAY_WEBHOOK_SECRET`, `SEPAY_ACCOUNT`, `SEPAY_BANK`, `SEPAY_ACCOUNT_NAME`, `SEPAY_CONTENT_PREFIX`,
`S3_PRIVATE_BUCKET`. `SEPAY_CONTENT_PREFIX` là mã TKP, chỉ cần với tài khoản ảo loại đó.

Trong SePay: chọn HMAC-SHA256; bật gửi lại khi không nhận 2xx; mã thanh toán có tiền tố `MN`, hậu tố đúng 8 ký tự, kiểu số và chữ. Một số
ngân hàng (BIDV, KienLongBank, MSB, OCB…) có thể bắt buộc dùng tài khoản ảo. Thử trước bằng Test mode của SePay.

`docker-compose.prod.yml` cũng cần các biến này. Người dùng đã đồng ý cho sửa (2026-12-24): chỉ thêm tên biến, không ghi khóa thật.

## 12. Kiểm thử

Chạy trên Postgres thật:

- Người chưa mua bị chặn ở mọi đường: xem, làm, lời giải, PDF, MP3. Danh sách và cửa hàng không lộ link.
- Webhook: chữ ký sai, thiếu khóa, quá giờ, trùng id, hai request đồng thời, thiếu/thừa tiền, sai tài khoản, tiền ra, field lạ.
- Client gửi giá thì bị từ chối; đổi giá sau khi tạo đơn không đổi số tiền của đơn.
- Mã giảm giá: hết hạn, hết lượt, dùng lại, hai người giành lượt cuối, giảm về 0đ.
- Combo: đề trùng, đã sở hữu một phần, sửa combo sau khi mua.
- Ngừng bán vẫn vào được đề đã mua; hoàn tiền thì khóa; đề đã bán không xóa được.
- Lưu lại đề trong trình soạn không ghi link đã ký vào DB.

Chạy thật trên trình duyệt ở 390px, 768px, 1024px và 1440px, và một lượt mua bằng webhook ký giả lập ở dev.

## 13. Thứ tự làm

1. **P1:** quyền xem đề, bucket riêng, vá các lỗ hổng ở mục 2.
2. **P2:** đơn hàng, giỏ, VietQR, webhook, trang quản trị đơn, hoàn tiền.
3. **P3:** combo và mã giảm giá.
4. **P4:** PDF đóng dấu, tải MP3.
5. **P5:** rà soát bảo mật toàn bộ, kiểm tra giao diện, tài liệu cài đặt.

## 14. Giới hạn chấp nhận và việc cần trước khi mở bán

- Không chặn được chụp màn hình, photo, hay dùng chung tài khoản. Dấu trên PDF chỉ giúp truy người phát tán, và người rành kỹ thuật có thể xóa.
- Link audio/ảnh đã ký dùng được cho tới khi hết hạn, kể cả khi bị gửi cho người khác.
- Sửa nội dung đề đã có người làm vẫn làm mất phần xem lại từng câu của bài cũ (đã có trong backlog).
- Mở bán chỉ sau khi: đề do cô soạn hoặc có quyền bán (không phải đề sách ETS); đã điền MST, địa chỉ và chính sách hoàn tiền; đã thông báo
  website với Bộ Công Thương; SePay chạy đúng với một giao dịch thật.
