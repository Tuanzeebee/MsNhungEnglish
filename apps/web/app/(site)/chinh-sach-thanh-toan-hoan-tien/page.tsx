import type { Metadata } from 'next';
import { PolicyPage } from '@/components/PolicyPage';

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
            'Hiện tại phòng thi thử và học từ vựng trên website là miễn phí. Chính sách này áp dụng cho khóa học online trả phí khi được mở bán.',
          ],
        },
        {
          h: 'Phương thức thanh toán',
          p: ['[Các phương thức thanh toán, VD: VNPay, MoMo, chuyển khoản. Giá đã/chưa gồm VAT]'],
        },
        {
          h: 'Điều kiện hoàn tiền',
          p: [
            '[Trường hợp được hoàn tiền, VD: trong ... ngày kể từ khi mua và học chưa quá ...% nội dung]',
          ],
        },
        { h: 'Thời gian xử lý', p: ['[Thời gian xử lý yêu cầu hoàn tiền và kênh nhận tiền]'] },
        {
          h: 'Kênh liên hệ',
          p: ['Gửi yêu cầu qua hotline hoặc email bên dưới. [Bổ sung quy trình nếu có]'],
        },
      ]}
    />
  );
}
