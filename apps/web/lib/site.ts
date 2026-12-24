// THE single place for center information (header, footer, contact, legal).
// Items in [...] must be filled in before registering with Bộ Công Thương (see bct-compliance skill).
export const SITE = {
  brand: 'Ms.Nhung English',
  url: process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000',
  description: 'Ms.Nhung English - nền tảng học tiếng Anh, luyện đề và học từ vựng trực tuyến.',
  hotline: '09xx xxx xxx',
  email: 'lienhe@msnhungenglish.vn',
  // Where students ask for their money back. The button stays hidden while this is a [...] placeholder.
  refundEmail: '[Email hoàn tiền]' as string,
  address: '[Địa chỉ trung tâm]',
  company: '[Tên hộ kinh doanh / công ty]',
  taxCode: '[Mã số thuế]',
  license: '[Số giấy phép đăng ký kinh doanh, nơi cấp, ngày cấp]',
  social: {
    facebook: '#',
    tiktok: '#',
    youtube: '#',
    zalo: '#',
  },
} as const;

export const NAV = [
  { label: 'Giới thiệu', href: '/#gioi-thieu' },
  { label: 'Khóa học', href: '/#khoa-hoc' },
  { label: 'Phòng thi thử', href: '/phong-thi' },
  { label: 'Học từ vựng', href: '/tu-vung' },
  { label: 'Giáo viên', href: '/#giao-vien' },
  { label: 'Học viên', href: '/thanh-tich' },
  { label: 'Góc kiến thức', href: '#' },
] as const;

/** The shop: a button of its own in the header, not one more menu item. */
export const SHOP = { label: 'Đề chọn lọc', href: '/de-chon-loc' } as const;

export const POLICY_LINKS = [
  { label: 'Chính sách bảo mật', href: '/chinh-sach-bao-mat' },
  { label: 'Điều khoản sử dụng', href: '/dieu-khoan-su-dung' },
  { label: 'Chính sách thanh toán & hoàn tiền', href: '/chinh-sach-thanh-toan-hoan-tien' },
] as const;
