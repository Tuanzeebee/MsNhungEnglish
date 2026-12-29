# Đưa file lên Cloudflare R2 (CDN)

Audio, ảnh và PDF nằm trên R2, không nằm trên VPS. Trình duyệt của cô tải file **thẳng** lên R2; học sinh nghe audio qua CDN của Cloudflare (riêng file của đề bán mở thẳng từ R2 bằng link đã ký).

| Kho (bucket)      | Chứa gì                                              | Công khai?                                |
| ----------------- | ---------------------------------------------------- | ----------------------------------------- |
| `msnhung`         | Audio, ảnh của đề miễn phí; ảnh trang chủ; sách nhập | Có, qua `https://media.<tên-miền>`        |
| `private-msnhung` | File của đề bán                                      | **Không bao giờ.** Chỉ mở bằng link đã ký |

## Cài đặt trên Cloudflare (làm một lần)

1. Thêm tên miền vào Cloudflare (gói Free), rồi đổi nameserver ở nơi mua tên miền theo hướng dẫn trên màn hình.
   Bản ghi của **web** bật **đám mây cam**: Caddy chỉ nhận kết nối từ Cloudflare ([deploy.md](deploy.md)).
2. Mở **R2**, bật dịch vụ (Cloudflare yêu cầu thêm thẻ thanh toán), tạo hai bucket `msnhung` và `private-msnhung`.
3. Bucket `msnhung` → **Settings → Custom Domains → Add** → `media.<tên-miền>`. Không dùng địa chỉ `r2.dev` khi chạy thật: Cloudflare giới hạn tốc độ địa chỉ này.
4. Bucket `private-msnhung`: **không** thêm Custom Domain, **không** bật `r2.dev`.
5. Ở **cả hai** bucket → **Settings → CORS Policy**, dán (đổi thành địa chỉ web thật, không có dấu `/` ở cuối):

   ```json
   [
     {
       "AllowedOrigins": ["https://<tên-miền>"],
       "AllowedMethods": ["PUT"],
       "AllowedHeaders": ["Content-Type"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```

6. **R2 → Manage API Tokens** → tạo token quyền **Object Read & Write**, chỉ cho hai bucket trên. Lưu lại Access Key ID và Secret Access Key.

## Biến môi trường trên VPS

Điền vào `/opt/msnhung/.env` (xem [deploy.md](deploy.md)):

```
# không có https://
S3_ENDPOINT=<account-id>.r2.cloudflarestorage.com
S3_ACCESS_KEY=<Access Key ID>
S3_SECRET_KEY=<Secret Access Key>
S3_BUCKET=msnhung
S3_PRIVATE_BUCKET=private-msnhung
# không kèm tên bucket
S3_PUBLIC_URL=https://media.<tên-miền>
```

Chốt `S3_PUBLIC_URL` **trước khi nhập đề**: địa chỉ đầy đủ của từng file được lưu trong database, đổi sau thì file cũ mất link. Chuyển sang tên miền khác: [vps-ssh.md](vps-ssh.md), mục 8.

## Kiểm tra

```bash
docker compose -f docker-compose.prod.yml run --rm --no-deps api check-storage
```

Lệnh tải thử một file nhỏ, mở nó như học sinh, thử quyền tải lên của trình duyệt, kiểm tra file đề bán có bị lộ không, rồi xóa file thử. Mọi dòng phải là `ok`.

Lệnh chỉ thử tải lên từ trình duyệt với bucket `msnhung`, và **không** biết `private-msnhung` có đang bật `r2.dev` hay không. Hai việc này xem lại bằng mắt ở bước 4 và 5.

## Bộ nhớ đệm

Mặc định Cloudflare đã đệm mp3, jpg, png, webp và pdf theo đuôi file nên không cần cài thêm. Tên file là ngẫu nhiên và không bị ghi đè, nên nếu muốn đệm lâu hơn thì tạo Cache Rule cho `media.<tên-miền>`.
