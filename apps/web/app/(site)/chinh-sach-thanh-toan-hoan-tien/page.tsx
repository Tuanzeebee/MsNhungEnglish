import type { Metadata } from 'next';
import { PolicyPage } from '@/components/PolicyPage';
import { SITE } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Chính sách thanh toán & hoàn tiền',
  alternates: { canonical: '/chinh-sach-thanh-toan-hoan-tien' },
};

export default function Page() {
  return (
    <PolicyPage
      title="Chính sách thanh toán & hoàn tiền"
      sections={[
        {
          h: 'Phạm vi',
          p: [
            'Phòng thi thử và học từ vựng trên website là miễn phí. Chính sách này áp dụng cho các đề trong mục Đề chọn lọc và khóa học online trả phí khi được mở bán.',
          ],
        },
        {
          h: 'Phương thức thanh toán',
          p: [
            'Chuyển khoản ngân hàng bằng mã VietQR hiện ở trang đơn hàng. Bạn cần chuyển đúng số tiền và giữ nguyên nội dung chuyển khoản.',
            '[Giá đã/chưa gồm VAT]',
          ],
        },
        {
          h: 'Cách nhận đề',
          p: [
            'Khi hệ thống nhận được tiền, đề tự mở trong tài khoản của bạn ở mục Đề đã mua và biên nhận được gửi qua email. Nếu chuyển sai số tiền hoặc nội dung, trung tâm sẽ kiểm tra và xử lý thủ công.',
          ],
        },
        {
          h: 'Điều kiện hoàn tiền',
          p: [
            '[Trường hợp được hoàn tiền, VD: trong ... ngày kể từ khi mua và học chưa quá ...% nội dung]',
          ],
        },
        {
          h: 'Thời gian xử lý',
          p: [
            '[Thời gian xử lý yêu cầu hoàn tiền và kênh nhận tiền]',
            'Sau khi hoàn tiền, các đề trong đơn sẽ được khóa lại.',
          ],
        },
        {
          h: 'Kênh liên hệ',
          p: [
            `Gửi yêu cầu hoàn tiền kèm mã đơn đến ${SITE.refundEmail}, hoặc gọi hotline bên dưới. [Bổ sung quy trình nếu có]`,
          ],
        },
      ]}
    />
  );
}
