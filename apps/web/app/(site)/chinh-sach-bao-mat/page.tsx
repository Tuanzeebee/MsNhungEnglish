import type { Metadata } from 'next';
import { PolicyPage } from '@/components/PolicyPage';

export const metadata: Metadata = {
  title: 'Chính sách bảo mật',
  alternates: { canonical: '/chinh-sach-bao-mat' },
};

export default function Page() {
  return (
    <PolicyPage
      title="Chính sách bảo mật thông tin cá nhân"
      sections={[
        {
          h: 'Thông tin chúng tôi thu thập',
          p: [
            'Khi bạn đăng ký tài khoản hoặc gửi form kiểm tra trình độ: họ tên, số điện thoại, email, mục tiêu học tập. Khi bạn làm bài: đáp án, điểm số, thời gian làm bài và các từ vựng bạn đánh dấu đã thuộc.',
            '[Bổ sung nếu có thêm loại dữ liệu khác, VD: cookie phân tích truy cập]',
          ],
        },
        {
          h: 'Mục đích sử dụng',
          p: [
            'Tư vấn lộ trình học, liên hệ khi bạn để lại thông tin, lưu và hiển thị kết quả học tập của chính bạn; giáo viên của trung tâm xem được kết quả này để hướng dẫn bạn.',
            '[Bổ sung các mục đích khác nếu có, VD: gửi thông báo khóa học mới khi bạn đồng ý]',
          ],
        },
        {
          h: 'Thời gian lưu trữ',
          p: [
            '[Thời gian lưu trữ dữ liệu, VD: đến khi bạn yêu cầu xóa tài khoản hoặc tối đa ... năm]',
          ],
        },
        {
          h: 'Chia sẻ thông tin',
          p: [
            'Chúng tôi không bán thông tin cá nhân. [Liệt kê bên thứ ba nếu có, VD: nhà cung cấp máy chủ, cổng thanh toán (giai đoạn 2)]',
          ],
        },
        {
          h: 'Quyền của bạn',
          p: [
            'Theo Nghị định 13/2023/NĐ-CP, bạn có quyền xem, sửa, rút lại sự đồng ý và yêu cầu xóa dữ liệu cá nhân. [Cách gửi yêu cầu và thời gian xử lý]',
          ],
        },
        {
          h: 'Bảo mật dữ liệu',
          p: [
            'Mật khẩu được mã hóa một chiều, kết nối dùng HTTPS. [Bổ sung biện pháp bảo vệ khác nếu có]',
          ],
        },
      ]}
    />
  );
}
