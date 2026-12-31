# Sổ tay VPS: cài đặt và lệnh SSH

Chép từng khối và dán. Lệnh ghi **Máy mình** chạy trong **Git Bash**, ở thư mục gốc của repo, nhánh có thư mục `infra/deploy`. Giải thích thêm: [deploy.md](deploy.md), [cloudflare-r2.md](cloudflare-r2.md).

Đang dùng tạm VPS và tên miền của dự án cũ. Khi cô mua VPS và tên miền riêng thì làm **mục 8**.

> Repo này **công khai**. Không ghi IP, mật khẩu, khóa hay nội dung `.env` vào file này. IP nằm trong `~/.ssh/config` trên máy mình, mật khẩu nằm trong trình quản lý mật khẩu.

## 0. Thông tin nằm ở đâu

| Thông tin                                | Nơi lưu                                                                                |
| ---------------------------------------- | -------------------------------------------------------------------------------------- |
| IP, cổng, user SSH                       | `~/.ssh/config` trên máy mình (mục 2)                                                  |
| Khóa của mình / khóa của GitHub          | `~/.ssh/msnhung_admin` / `~/.ssh/msnhung_deploy`                                       |
| Mật khẩu database, khóa R2, email, SePay | `/opt/msnhung/.env` trên VPS                                                           |
| Chứng chỉ HTTPS                          | `/opt/msnhung/certs/` trên VPS                                                         |
| Biến để CI deploy                        | GitHub: `VPS_SSH_KEY` (secret), `VPS_HOST`, `VPS_PORT`, `VPS_KNOWN_HOSTS`, `SITE_HOST` |

Trong các lệnh dưới, thay `IP_VPS` và `TEN_MIEN` bằng giá trị thật. `TEN_MIEN` không có `https://`.

- Dự án cũ **không còn dùng** tên miền: dùng thẳng, ví dụ `tencu.com`; địa chỉ file là `media.tencu.com`.
- Dự án cũ **vẫn dùng** tên miền: dùng tên miền con, ví dụ `nhung.tencu.com`; địa chỉ file là `nhung-media.tencu.com`. Không dùng `media.nhung.tencu.com`: chứng chỉ miễn phí của Cloudflare chỉ phủ một cấp.

## 1. Xem VPS cũ có dùng được không

**Máy mình:**

```bash
ssh root@IP_VPS '. /etc/os-release; echo "$PRETTY_NAME"; nproc; free -h; df -h /; echo "--- Web đang chạy"; ss -ltnp "( sport = :80 or sport = :443 )"; echo "--- Docker"; docker ps -a; docker volume ls; echo "--- Khóa SSH được vào root"; ssh-keygen -lf /root/.ssh/authorized_keys'
```

| Cần                                     | Nếu không đạt                                                                                                     |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Ubuntu 22.04 hoặc 24.04                 | Cài lại hệ điều hành ở trang của nhà cung cấp                                                                     |
| 2 CPU, 4 GB RAM, còn trống khoảng 15 GB | Dữ liệu cũ không cần nữa thì cài lại hệ điều hành                                                                 |
| Cổng 80 và 443 đang trống               | Dự án cũ còn chạy web. Bỏ rồi thì tắt như dưới. Còn dùng thì **dừng lại**: hai web chung một VPS cần cài đặt khác |

**Cách gọn nhất nếu dự án cũ đã bỏ:** chép dữ liệu cũ cần giữ ra ngoài, rồi vào trang nhà cung cấp cài lại Ubuntu 24.04. Việc này **xóa sạch VPS**, nhưng cũng bỏ luôn khóa SSH và phần mềm cũ. Cài lại xong mà SSH báo `REMOTE HOST IDENTIFICATION HAS CHANGED` thì chạy `ssh-keygen -R IP_VPS`.

**Không cài lại, chỉ tắt web cũ** (dữ liệu vẫn còn, bật lại được), chạy trên VPS:

```bash
systemctl disable --now nginx          # hoặc apache2, caddy, tùy cái nào hiện ở cổng 80/443
docker update --restart=no <tên container cũ> && docker stop <tên container cũ>
```

### VPS Oracle đang dùng tạm

Máy Oracle A1 chạy **ARM64** và đăng nhập bằng user `ubuntu` (có `sudo`), không phải `root`. Khác các mục dưới ở bốn chỗ:

- **Mục 2:** không cần tạo `msnhung_admin`; dùng khóa sẵn có của máy này. Trong `~/.ssh/config` đã có `Host oracle`, chỉ thêm `Host msnhung` với `User deploy` và cùng `IdentityFile`.
- **Mục 3:** thay `msnhung-root` bằng `oracle` và chạy script bằng `sudo` (lệnh ở dưới).
- **Mục 6:** đặt thêm biến `VPS_ARCH` = `arm64` **trước khi** CI build image. Sang VPS thường (x86) thì xóa biến này.
- Cổng 80, 443 phải mở trong **Security List** của Oracle Cloud (đã mở sẵn cho dự án cũ).

```bash
ssh-keygen -t ed25519 -N "" -C github-deploy -f ~/.ssh/msnhung_deploy
scp -r infra/deploy oracle:msnhung-setup
ssh oracle "sudo bash msnhung-setup/setup-vps.sh '$(cat ~/.ssh/msnhung_deploy.pub)' TEN_MIEN"
ssh oracle "sudo tee -a /home/deploy/.ssh/authorized_keys" < ~/.ssh/prova_oci.pub
```

**Tắt và bật lại dự án cũ (Prova).** Chỉ `stop`, dữ liệu còn nguyên. Đừng dùng `down -v`: lệnh đó xóa database.

```bash
ssh oracle sudo docker compose -p freelance-staging stop
ssh oracle sudo docker compose -p freelance-staging start     # phải tắt web Ms.Nhung trước: cùng cổng 80/443
```

CI của Prova sẽ **tự bật lại** khi có push lên `main`. Muốn nó đứng yên: `gh variable set STAGING_DEPLOY_ENABLED -R Tuanzeebee/Freelance-Digital --body false`; dùng lại thì đặt `true`.

## 2. Khóa SSH

**Máy mình.** Tạo hai khóa: một cho mình (nên đặt mật khẩu khi được hỏi), một cho GitHub (không mật khẩu).

```bash
ssh-keygen -t ed25519 -C msnhung-admin -f ~/.ssh/msnhung_admin
ssh-keygen -t ed25519 -N "" -C github-deploy -f ~/.ssh/msnhung_deploy
ssh-copy-id -i ~/.ssh/msnhung_admin.pub root@IP_VPS
```

Mở `~/.ssh/config` (trên Windows là `C:\Users\<tên>\.ssh\config`), thêm vào cuối:

```
Host msnhung-root
  HostName IP_VPS
  User root
  Port 22
  IdentityFile ~/.ssh/msnhung_admin
  IdentitiesOnly yes

Host msnhung
  HostName IP_VPS
  User deploy
  Port 22
  IdentityFile ~/.ssh/msnhung_admin
  IdentitiesOnly yes
```

Thử vào **bằng khóa**. Lệnh này phải in `root` thì mới làm tiếp, vì mục 3 sẽ tắt đăng nhập bằng mật khẩu:

```bash
ssh -o PasswordAuthentication=no msnhung-root whoami
```

Từ đây: `ssh msnhung-root` để cài đặt hệ thống, `ssh msnhung` cho việc hằng ngày.

## 3. Cài VPS

**Máy mình:**

```bash
scp -r infra/deploy msnhung-root:/root/msnhung-setup
ssh msnhung-root "bash /root/msnhung-setup/setup-vps.sh '$(cat ~/.ssh/msnhung_deploy.pub)' TEN_MIEN"
ssh msnhung-root "cat >> /home/deploy/.ssh/authorized_keys" < ~/.ssh/msnhung_admin.pub
ssh msnhung whoami        # phải in: deploy
```

Script cài Docker nếu chưa có, tạo user `deploy`, tắt đăng nhập bằng mật khẩu, bật tường lửa, đặt lịch backup và tạo `/opt/msnhung/.env`. Nó dừng trước khi thay đổi gì nếu cổng 80/443 đang bận. Nếu nó báo `Firewall left OFF`: VPS còn chương trình khác đang mở cổng, làm theo dòng hướng dẫn nó in ra.

VPS không cài lại thì khóa của người cũ vẫn vào được. Xem và xóa dòng lạ, **giữ lại** dòng `msnhung-admin`: `ssh -t msnhung-root nano /root/.ssh/authorized_keys`

## 4. Cloudflare

1. **DNS:** sửa bản ghi `A` của `TEN_MIEN` thành IP VPS, bật **đám mây cam**. Xóa bản ghi `AAAA` cùng tên. Dùng tên miền chính thì làm thêm `www` y như vậy; tên miền con thì không cần `www`.
2. **SSL/TLS → Origin Server → Create Certificate:** giữ mặc định (tên miền chính và `*`), bấm Create. Trang hiện hai ô, private key **chỉ hiện một lần**. Mở từng file dưới đây, dán vào, lưu (Ctrl+O, Enter, Ctrl+X):

   ```bash
   ssh -t msnhung nano /opt/msnhung/certs/origin.pem     # ô Origin Certificate
   ssh -t msnhung nano /opt/msnhung/certs/origin.key     # ô Private Key
   ssh msnhung chmod 600 /opt/msnhung/certs/origin.key
   ```

3. **SSL/TLS → Overview:** chọn **Full (strict)**. **Edge Certificates:** bật **Always Use HTTPS**.
   Hai mục này áp dụng cho **cả tên miền**. Nếu dự án cũ còn web khác trên cùng tên miền, kiểm tra web đó có HTTPS hợp lệ trước.

## 5. R2 và `.env`

1. Làm theo [cloudflare-r2.md](cloudflare-r2.md): bucket `msnhung` (gắn địa chỉ file ở mục 0) và `private-msnhung` (không công khai), CORS với `https://TEN_MIEN`. Tạo thêm bucket riêng tư `msnhung-backup`. Token cho cả ba bucket.
2. Mở `.env`:

   ```bash
   ssh -t msnhung nano /opt/msnhung/.env
   ```

   | Dòng                            | Điền gì                                                           |
   | ------------------------------- | ----------------------------------------------------------------- |
   | `SITE_HOST`                     | Script đã điền `TEN_MIEN`, chỉ xem lại                            |
   | `S3_ENDPOINT`                   | `<account-id>.r2.cloudflarestorage.com`, không có `https://`      |
   | `S3_ACCESS_KEY`/`S3_SECRET_KEY` | Token R2                                                          |
   | `S3_PUBLIC_URL`                 | `https://` + địa chỉ file ở mục 0 (tên miền con thì phải sửa lại) |
   | `BACKUP_BUCKET`                 | `msnhung-backup`                                                  |
   | Email, SePay, OpenAI            | Để trống là tắt. Có email thật mới điền `MAIL_FROM`               |

   Đừng sửa `POSTGRES_PASSWORD` sau khi web đã chạy.

## 6. GitHub

**Máy mình** (cần `gh`, đã đăng nhập). `VPS_HOST` đặt **sau cùng**: có biến này là CI bắt đầu deploy.

```bash
R=Tuanzeebee/MsNhungEnglish
gh secret set VPS_SSH_KEY -R $R < ~/.ssh/msnhung_deploy
gh variable set VPS_KNOWN_HOSTS -R $R --body "vps $(ssh msnhung-root 'cut -d" " -f1,2 /etc/ssh/ssh_host_ed25519_key.pub')"
gh variable set SITE_HOST -R $R --body TEN_MIEN
gh variable set VPS_PORT -R $R --body 22
# chỉ khi VPS là ARM (uname -m in ra aarch64): gh variable set VPS_ARCH -R $R --body arm64
gh variable set VPS_HOST -R $R --body IP_VPS
gh variable list -R $R
```

## 7. Deploy lần đầu

Merge code vào `main`, hoặc chạy lại CI: `gh workflow run CI -R Tuanzeebee/MsNhungEnglish --ref main`. Xem tiến độ: `gh run watch -R Tuanzeebee/MsNhungEnglish`.

CI xanh rồi thì vào VPS (`ssh msnhung`), kiểm tra kho file và tạo tài khoản của cô:

```bash
cd /opt/msnhung
docker compose -f docker-compose.prod.yml run --rm --no-deps api check-storage   # mọi dòng phải là ok

read -rsp "Mật khẩu cho cô: " P; echo
docker compose -f docker-compose.prod.yml run --rm -e SEED_TEACHER_PASSWORD="$P" \
  -e SEED_TEACHER_EMAIL=EMAIL_CUA_CO -e SEED_TEACHER_NAME="Cô Nhung" api seed
unset P
```

Mở `https://TEN_MIEN`, đăng nhập, tải thử một file audio, làm thử một bài.

Trước khi có dữ liệu thật, thử backup và khôi phục một lần (`--check` không đụng dữ liệu đang chạy):

```bash
infra/deploy/backup.sh
infra/deploy/restore.sh --check "$(ls -t backups/*.dump | head -1)"   # phải in: OK: this file can be restored.
```

## Lệnh hay dùng

Vào VPS bằng `ssh msnhung`, rồi `cd /opt/msnhung`. Gõ dòng đầu một lần cho mỗi phiên để các lệnh sau ngắn lại.

```bash
dc() { docker compose -f docker-compose.prod.yml "$@"; }

dc ps                                  # cái gì đang chạy, có khỏe không
dc logs --tail 100 -f api              # log: api, web, caddy, postgres, ocr-worker (Ctrl+C để thoát)
dc restart web                         # khởi động lại một phần
infra/deploy/deploy.sh                 # áp dụng .env vừa sửa
infra/deploy/deploy.sh MA_COMMIT       # quay về bản cũ (mã commit đầy đủ, trong 7 ngày)
grep IMAGE_TAG .env                    # đang chạy bản nào

infra/deploy/backup.sh                 # backup ngay, đẩy lên R2
ls -lh backups; tail backups/backup.log
infra/deploy/restore.sh --check backups/TEN_FILE.dump    # thử file backup, không đụng dữ liệu thật
infra/deploy/restore.sh backups/TEN_FILE.dump            # khôi phục thật (có hỏi lại)

df -h /; free -h; docker stats --no-stream               # ổ đĩa, RAM
```

Chép backup về máy mình: `scp msnhung:/opt/msnhung/backups/TEN_FILE.dump .`

| Thấy lỗi                            | Xem                                                                                     |
| ----------------------------------- | --------------------------------------------------------------------------------------- |
| Cloudflare 521 / 522                | VPS tắt, caddy không chạy (`dc ps`), hoặc tường lửa của nhà cung cấp chặn cổng 443      |
| Cloudflare 525 / 526                | Chứng chỉ sai: dán lại `origin.pem`, `origin.key`, rồi `dc restart caddy`               |
| 502                                 | `dc logs --tail 100 web api`                                                            |
| Gõ thẳng IP thì không vào được      | Đúng thiết kế: chỉ nhận khách đi qua Cloudflare                                         |
| CI: `Permission denied (publickey)` | `VPS_SSH_KEY` không khớp dòng `github-deploy` trong `/home/deploy/.ssh/authorized_keys` |
| CI: `Host key verification failed`  | VPS đã cài lại: đặt lại `VPS_KNOWN_HOSTS` (mục 6)                                       |
| Không tải được file lên             | CORS của R2 chưa đúng `https://TEN_MIEN`                                                |

## 8. Chuyển sang VPS và tên miền của cô

Không chỉ đổi tên miền trong `.env` được: địa chỉ web nằm trong image, còn địa chỉ từng file audio, ảnh nằm trong database. Chọn lúc không có học sinh làm bài. VPS cũ vẫn giữ nguyên, nên hỏng ở đâu cũng quay lại được.

1. **SSH:** trong `~/.ssh/config`, đổi tên `msnhung` → `msnhung-cu`, `msnhung-root` → `msnhung-cu-root`, rồi thêm hai mục `msnhung`, `msnhung-root` với IP mới. Chép khóa: `ssh-copy-id -i ~/.ssh/msnhung_admin.pub root@IP_MOI`.
2. Làm lại **mục 3, 4, 5** cho VPS mới, với tên miền mới và tài khoản Cloudflare của cô. Để `SITE_HOST` của GitHub lại, chưa đổi.
3. **Đóng web cũ, lấy dữ liệu.** Từ lúc này học sinh không vào được:

   ```bash
   ssh msnhung-cu 'cd /opt/msnhung && docker compose -f docker-compose.prod.yml --profile import stop web ocr-worker && infra/deploy/backup.sh --local && ls -t backups | head -1'
   scp msnhung-cu:/opt/msnhung/backups/TEN_FILE.dump .
   scp TEN_FILE.dump msnhung:/opt/msnhung/backups/
   ```

4. **Chép file R2** từ hai bucket `msnhung` và `private-msnhung` cũ sang hai bucket cùng tên ở tài khoản mới: Cloudflare (tài khoản mới) → **R2 → Data Migration**, nguồn là R2 của tài khoản cũ. Giữ nguyên tên file. So lại số file hai bên.
5. **GitHub:** làm lại mục 6 với giá trị mới (VPS mới là x86 thì `gh variable delete VPS_ARCH`), rồi chạy CI trên `main` (mục 7). Xong thì tên miền mới có một web trống.
6. **Nạp dữ liệu, thay địa chỉ file.** Trên VPS mới, mỗi cặp là `cũ=mới`. Cặp thứ nhất là **đúng phần sau `https://`** của `S3_PUBLIC_URL` trong `.env` cũ và `.env` mới (tên miền con thì là `nhung-media.…`, không phải `media.…`). Cặp thứ hai là account id trong `S3_ENDPOINT`, cần cho file của đề bán. Xem giá trị: `grep ^S3_ /opt/msnhung/.env | grep -v KEY`

   ```bash
   cd /opt/msnhung
   infra/deploy/restore.sh backups/TEN_FILE.dump DIA_CHI_FILE_CU=DIA_CHI_FILE_MOI ACCOUNT_ID_CU=ACCOUNT_ID_MOI
   docker compose -f docker-compose.prod.yml run --rm --no-deps api check-storage
   ```

7. **Kiểm tra:** đăng nhập bằng tài khoản cũ, mở một đề có audio và ảnh, mở một đề đã mua, xem lại bài đã làm. Mọi người phải đăng nhập lại một lần.
8. **Đổi ở nơi khác:** địa chỉ webhook SePay, email, app mobile, hồ sơ Bộ Công Thương.
9. **Chuyển hướng tên miền cũ:** Cloudflare (tài khoản cũ) → **Rules → Redirect Rules**, từ tên miền cũ sang `https://TEN_MIEN_MOI`, mã 301, giữ nguyên đường dẫn.

Hỏng giữa chừng thì mở lại web cũ: đặt lại các biến GitHub về giá trị cũ, rồi `ssh msnhung-cu 'cd /opt/msnhung && infra/deploy/deploy.sh'`. Dữ liệu mới nhập ở web mới sẽ không có ở web cũ.

**Dọn VPS cũ** sau khi web mới chạy ổn vài tuần: giữ một bản backup ở nơi khác, xóa token R2 cũ, rồi xóa `/opt/msnhung` hoặc cài lại VPS. Trên đó có dữ liệu học sinh, đừng trả VPS mà chưa xóa.
