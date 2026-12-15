import type { Metadata } from 'next';
import { PolicyPage } from '@/components/PolicyPage';

export const metadata: Metadata = {
  title: 'Điều khoản sử dụng',
  alternates: { canonical: '/dieu-khoan-su-dung' },
};

export default function Page() {
  return (
    <PolicyPage
      title="Điều khoản sử dụng"
      sections={[
        {
          h: 'Tài khoản',
          p: [
            'Bạn chịu trách nhiệm giữ bí mật mật khẩu và các hoạt động dưới tài khoản của mình. [Quy định về độ tuổi, tài khoản của trẻ em do phụ huynh quản lý]',
          ],
        },
        {
          h: 'Sở hữu trí tuệ',
          p: [
            'Đề thi, giải thích và nội dung bài học do Ms.Nhung English biên soạn. Không sao chép, phát tán khi chưa được đồng ý. [Bổ sung chi tiết]',
          ],
        },
        {
          h: 'Quy định khi làm bài',
          p: [
            'Kết quả được chấm tự động trên máy chủ. Bài nộp sau khi hết giờ có thể không được ghi nhận.',
          ],
        },
        { h: 'Giới hạn trách nhiệm', p: ['[Nội dung giới hạn trách nhiệm, do luật sư soạn]'] },
        { h: 'Thay đổi điều khoản', p: ['[Cách thông báo khi điều khoản thay đổi]'] },
      ]}
    />
  );
}
