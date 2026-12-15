// Cấu hình Tailwind dùng chung cho mọi trang.
// Muốn đổi màu thương hiệu: chỉ cần sửa các mã màu bên dưới.
tailwind.config = {
  theme: {
    extend: {
      fontFamily: {
        sans: ['Nunito', 'Arial', 'Helvetica', 'sans-serif'],
      },
      colors: {
        brand: {
          DEFAULT: '#0E4D8C', // màu chính: nút, link, điểm số
          dark: '#0A3B6C',    // hover
          ink: '#001B38',     // tiêu đề, footer
          soft: '#F1F8FF',    // nền section xanh nhạt
          sky: '#E2F1FF',     // tag, viền nhạt
          accent: '#F28C28',  // điểm nhấn cam ("miễn phí")
        },
        tint: {
          mint: '#E4F6DD',
          peach: '#FDE8D8',
          cream: '#FFF6DD',
          blue: '#D6E8FB',
        },
        body: '#575757',
      },
      maxWidth: {
        site: '1140px',
      },
    },
  },
};
