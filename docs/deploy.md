# Đưa web lên VPS

```
push main → CI xanh → image lên GHCR → SSH vào VPS → backup → migrate → chạy bản mới → kiểm tra
Khách → Cloudflare (HTTPS, CDN) → Caddy → web → api → Postgres        Audio, ảnh, PDF: Cloudflare R2
```

Lệnh SSH để chép và dán, dùng VPS cũ, chuyển sang VPS và tên miền khác: [vps-ssh.md](vps-ssh.md).

Chưa đặt biến `VPS_HOST` trên GitHub thì CI vẫn chạy bình thường và bỏ qua bước deploy.

## Làm một lần

Cần có: VPS Ubuntu 24.04 (ít nhất 2 vCPU / 4 GB RAM, có IPv4; nên có 8 GB nếu dùng nhập sách AI), tên miền `msnhungenglish.com`, tài khoản Cloudflare.

### 1. Dựng VPS

Trên máy của bạn, tạo khóa riêng cho GitHub deploy (không đặt mật khẩu cho khóa), rồi chép thư mục script lên VPS:

```bash
ssh-keygen -t ed25519 -N "" -C github-deploy -f ~/.ssh/msnhung_deploy
scp -r infra/deploy root@<IP-VPS>:/root/deploy
ssh root@<IP-VPS> "bash /root/deploy/setup-vps.sh '$(cat ~/.ssh/msnhung_deploy.pub)'"
```

Script cài Docker, tạo user `deploy`, bật tường lửa và swap, đặt lịch backup, tạo `/opt/msnhung/.env` với mật khẩu ngẫu nhiên. Cuối cùng nó in ra giá trị `VPS_KNOWN_HOSTS` để dùng ở bước 4.

Nếu script báo "Password login is still ON": thêm khóa SSH của chính bạn vào `/root/.ssh/authorized_keys` rồi chạy lại. Giữ cửa sổ SSH đang mở, thử đăng nhập bằng cửa sổ khác rồi mới đóng.

### 2. Cloudflare

1. Thêm tên miền (gói Free), đổi nameserver theo hướng dẫn.
2. **DNS:** bản ghi `A` cho `@` và `www`, trỏ về IPv4 của VPS, bật **đám mây cam**. Không tạo bản ghi `AAAA`.
3. **SSL/TLS → Overview:** chọn **Full (strict)**. **Edge Certificates:** bật **Always Use HTTPS**.
4. **SSL/TLS → Origin Server → Create Certificate:** giữ mặc định (`msnhungenglish.com` và `*.msnhungenglish.com`, 15 năm). Lưu lên VPS: phần certificate vào `/opt/msnhung/certs/origin.pem`, phần private key vào `/opt/msnhung/certs/origin.key`.
5. **Không** tạo Cache Rule kiểu "Cache Everything" cho web: trang có đăng nhập, đệm lại là lộ dữ liệu người này cho người khác. Cloudflare tự đệm JS, CSS, ảnh, font.
6. Nếu bật Bot Fight Mode: gói Free không cho ngoại lệ, nên nó có thể chặn SePay gọi `/api/v1/webhooks/sepay` và bước kiểm tra của GitHub. Nên để tắt.

### 3. R2 và file `.env`

1. Làm theo [cloudflare-r2.md](cloudflare-r2.md), dùng `media.msnhungenglish.com`. Chốt địa chỉ này **trước khi nhập đề**.
2. Tạo thêm bucket riêng tư `msnhung-backup` (không Custom Domain, không `r2.dev`) và cho token R2 dùng cả bucket này.
3. Điền `/opt/msnhung/.env` trên VPS: `S3_ENDPOINT`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `BACKUP_BUCKET=msnhung-backup`. Email, SePay, OpenAI để trống thì tính năng đó tắt.

Lưu một bản `.env` ở nơi an toàn, ví dụ trình quản lý mật khẩu.

### 4. GitHub

**Settings → Secrets and variables → Actions:**

| Loại     | Tên               | Giá trị                                                            |
| -------- | ----------------- | ------------------------------------------------------------------ |
| Secret   | `VPS_SSH_KEY`     | Toàn bộ nội dung `~/.ssh/msnhung_deploy` (khóa riêng)              |
| Variable | `VPS_KNOWN_HOSTS` | Dòng `vps ssh-ed25519 …` mà `setup-vps.sh` in ra                   |
| Variable | `VPS_PORT`        | Chỉ cần khi SSH không dùng cổng 22                                 |
| Variable | `SITE_HOST`       | Chỉ cần khi tên miền khác `msnhungenglish.com`                     |
| Variable | `VPS_ARCH`        | `arm64` khi VPS dùng CPU ARM (Oracle A1). Máy thường thì không đặt |
| Variable | `VPS_HOST`        | IP của VPS. **Đặt sau cùng**: có biến này là deploy bắt đầu chạy   |

Muốn tự duyệt từng lần deploy: **Settings → Environments → production → Required reviewers**.

### 5. Deploy lần đầu

Đưa code lên `main`, hoặc vào **Actions → CI → Run workflow** trên nhánh `main`. Khi xong, trên VPS (user `deploy`):

```bash
cd /opt/msnhung
docker compose -f docker-compose.prod.yml run --rm --no-deps api check-storage   # mọi dòng phải là ok

# Tài khoản của cô. Chạy lại lệnh này là đặt lại mật khẩu.
read -rsp "Mật khẩu: " SEED_TEACHER_PASSWORD
docker compose -f docker-compose.prod.yml run --rm -e SEED_TEACHER_PASSWORD="$SEED_TEACHER_PASSWORD" \
  -e SEED_TEACHER_EMAIL=<email của cô> -e SEED_TEACHER_NAME="Cô Nhung" api seed
```

Rồi thử: đăng nhập, làm một bài, tải một file audio, gửi form đăng ký kiểm tra. Trước khi công khai, xem "Trước khi đưa lên mạng" trong README.

## Việc hằng ngày

Các lệnh dưới đây chạy trong `/opt/msnhung` trên VPS, bằng user `deploy`.

| Việc                | Lệnh                                                                     |
| ------------------- | ------------------------------------------------------------------------ |
| Sửa `.env` xong     | `infra/deploy/deploy.sh`                                                 |
| Quay về bản cũ      | `infra/deploy/deploy.sh <mã commit đầy đủ>` (image trên máy giữ 7 ngày)  |
| Xem log             | `docker compose -f docker-compose.prod.yml logs -f api`                  |
| Backup ngay         | `infra/deploy/backup.sh`                                                 |
| Xem backup hằng đêm | `tail backups/backup.log`                                                |
| Thử một bản backup  | `infra/deploy/restore.sh --check backups/<file>.dump`                    |
| Khôi phục dữ liệu   | `infra/deploy/restore.sh backups/<file>.dump` (dữ liệu hiện tại giữ lại) |

- Bản mới không chạy lên được thì `deploy.sh` tự quay về **image** cũ. Database **không** quay lại: `migrate down` sẽ xóa bảng đơn hàng. Vì vậy mỗi migration phải chạy được với cả bản code trước đó (thêm cột trước, bản sau mới xóa cột cũ).
- Đổi tên miền: [vps-ssh.md](vps-ssh.md), mục 8. Địa chỉ web nằm sẵn trong image và địa chỉ file nằm trong database, nên không chỉ sửa `.env`.
- Backup: 2 giờ sáng, giữ 3 ngày trên VPS và 14 ngày trên R2. Mỗi lần deploy cũng tạo một bản trên VPS. File trên R2 (audio, ảnh) không nằm trong backup này.
- Lấy backup từ R2 về: `docker compose -f docker-compose.prod.yml run --rm rclone copy r2:msnhung-backup/<file>.dump /backups`.
- `deploy.sh` chỉ tải image chưa có trên máy. Báo `denied` nghĩa là image của bản đó đã bị dọn: đăng nhập `docker login ghcr.io` bằng token GitHub có quyền `read:packages`, hoặc chạy lại workflow.
- Cloudflare đổi dải IP (rất hiếm): sửa `CLOUDFLARE_IPS` trong `docker-compose.prod.yml` theo <https://www.cloudflare.com/ips-v4>.
- App mobile gọi API qua `https://msnhungenglish.com/api`, không cần mở thêm cổng.
