import type { Schemas } from '@/lib/api';

export type Kind = Schemas['ShowcaseKind'];
export type TextField = Exclude<keyof Schemas['ShowcaseFields'], 'image_url'>;
type FieldConfig = { key: TextField; label: string; placeholder?: string; long?: boolean };

/** What each admin page calls its items and which texts they have. */
export const KINDS: Record<
  Kind,
  {
    title: string;
    one: string;
    intro: string;
    warning?: string;
    empty: string;
    fields: FieldConfig[];
  }
> = {
  program: {
    title: 'Chương trình học',
    one: 'chương trình',
    intro: 'Hiện ở mục “Chương trình học” trên trang chủ.',
    empty: 'Chưa có chương trình nào. Trang chủ đang ẩn mục này.',
    fields: [
      { key: 'name', label: 'Tên chương trình', placeholder: 'Ví dụ: LUYỆN THI TOEIC' },
      { key: 'subtitle', label: 'Mô tả ngắn', long: true },
      { key: 'note', label: 'Điểm nổi bật', placeholder: 'Ví dụ: Lớp nhỏ • Luyện nói 1-1' },
    ],
  },
  teacher: {
    title: 'Đội ngũ giáo viên',
    one: 'giáo viên',
    intro: 'Hiện ở mục “Đội ngũ giáo viên” trên trang chủ, tự lướt mỗi 10 giây.',
    empty:
      'Chưa có giáo viên nào. Trang chủ đang hiện thẻ mẫu, thêm người đầu tiên thì thẻ mẫu mất.',
    fields: [
      { key: 'name', label: 'Họ tên' },
      { key: 'subtitle', label: 'Vai trò', placeholder: 'Ví dụ: Giáo viên luyện thi TOEIC' },
      { key: 'achievement', label: 'Thành tích', long: true },
      { key: 'certificate', label: 'Chứng chỉ', long: true },
      { key: 'education', label: 'Trình độ học vấn' },
      { key: 'experience', label: 'Kinh nghiệm giảng dạy', long: true },
    ],
  },
  student: {
    title: 'Thành tích học viên',
    one: 'thành tích',
    intro: 'Trang chủ tự lướt 12 thành tích đầu tiên, trang “Xem thêm” hiện tất cả.',
    warning:
      'Chỉ đăng kết quả thật, và khi học viên (hoặc phụ huynh) đã đồng ý cho dùng tên và ảnh.',
    empty:
      'Chưa có thành tích nào. Trang chủ đang hiện thẻ mẫu, thêm bạn đầu tiên thì thẻ mẫu mất.',
    fields: [
      { key: 'name', label: 'Tên học viên' },
      { key: 'subtitle', label: 'Trường / nghề nghiệp' },
      { key: 'score', label: 'Điểm', placeholder: 'Ví dụ: 865' },
      { key: 'exam', label: 'Kỳ thi', placeholder: 'Ví dụ: TOEIC L&R' },
    ],
  },
};
