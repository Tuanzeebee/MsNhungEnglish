// =====================================================================
//  THÔNG TIN TRUNG TÂM — sửa 1 chỗ này, header/footer mọi trang tự đổi.
//  (Các mục "[...]" là chỗ trống cần điền trước khi đăng ký Bộ Công Thương)
// =====================================================================
const SITE = {
  brand: 'Ms.Nhung English',
  hotline: '09xx xxx xxx',
  email: 'lienhe@msnhungenglish.vn',
  address: '[Địa chỉ trung tâm]',
  company: '[Tên hộ kinh doanh / công ty]',
  taxCode: '[Mã số thuế]',
  license: '[Số giấy phép đăng ký kinh doanh, nơi cấp, ngày cấp]',
  facebook: '#',
  tiktok: '#',
  youtube: '#',
  zalo: '#',
};

const NAV = [
  { label: 'Giới thiệu', href: 'index.html#gioi-thieu' },
  { label: 'Khóa học', href: 'index.html#khoa-hoc' },
  { label: 'Phòng thi thử', href: 'phong-thi.html' },
  { label: 'Học từ vựng', href: 'tu-vung.html' },
  { label: 'Giáo viên', href: 'index.html#giao-vien' },
  { label: 'Góc kiến thức', href: '#' },
];

function logoSVG(light = false) {
  const main = light ? '#FFFFFF' : '#0E4D8C';
  const sub = light ? '#FFFFFF' : '#001B38';
  return `
  <span class="flex items-center gap-2 select-none">
    <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true">
      <rect x="1" y="1" width="38" height="38" rx="11" fill="${light ? 'rgba(255,255,255,.12)' : '#0E4D8C'}"/>
      <path d="M12 28V12l14 16V12" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="31" cy="30" r="3" fill="#F28C28"/>
    </svg>
    <span class="leading-none">
      <span class="block text-[17px] font-extrabold tracking-tight" style="color:${main}">Ms.Nhung</span>
      <span class="block text-[10px] font-bold tracking-[0.28em]" style="color:${sub}">ENGLISH</span>
    </span>
  </span>`;
}

function renderHeader() {
  const here = location.pathname.split('/').pop() || 'index.html';
  const links = NAV.map(n => {
    const active = n.href === here;
    return `<a href="${n.href}" class="relative py-5 text-[14px] font-semibold ${active ? 'text-brand' : 'text-brand-ink hover:text-brand'}">
      ${n.label}${active ? '<span class="absolute left-0 right-0 bottom-0 h-[2px] bg-brand rounded"></span>' : ''}
    </a>`;
  }).join('');

  return `
  <header class="sticky top-0 z-50 bg-white shadow-[0_1px_3px_rgba(0,0,0,.08)]">
    <!-- Hàng trên: hotline · tìm kiếm · đăng nhập -->
    <div id="topbar" class="hidden md:block border-b border-gray-100 transition-all">
      <div class="mx-auto max-w-site px-4 h-[52px] flex items-center gap-6">
        <a href="tel:${SITE.hotline.replace(/\s/g,'')}" class="flex items-center gap-2 text-[13px] font-bold text-brand-ink shrink-0">
          <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"/></svg>
          ${SITE.hotline}
        </a>
        <form class="flex-1 max-w-[520px] mx-auto relative" onsubmit="event.preventDefault()">
          <input type="search" placeholder="Bạn muốn tìm khóa học, đề thi gì?" class="w-full h-8 rounded-md border border-gray-200 pl-3 pr-9 text-[13px] placeholder:text-gray-400 focus:outline-none focus:border-brand" />
          <svg class="w-4 h-4 absolute right-3 top-2 text-brand-ink" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        </form>
        <div class="flex items-center gap-2 shrink-0">
          <a href="#" class="h-[30px] px-3 inline-flex items-center rounded-md border border-brand text-brand text-[13px] font-bold hover:bg-brand-soft">Đăng nhập</a>
          <a href="#" class="h-[30px] px-3 inline-flex items-center rounded-md bg-brand text-white text-[13px] font-bold hover:bg-brand-dark">Đăng ký</a>
        </div>
      </div>
    </div>
    <!-- Hàng dưới: logo + menu -->
    <div class="mx-auto max-w-site px-4 flex items-center justify-between md:justify-start">
      <a href="index.html" class="py-2 md:w-[180px]">${logoSVG()}</a>
      <nav class="hidden md:flex flex-1 justify-center gap-6 lg:gap-7">${links}</nav>
      <div class="md:w-[180px] hidden md:block"></div>
      <button id="menuBtn" class="md:hidden p-2 text-brand-ink" aria-label="Mở menu">
        <svg class="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 6h16M4 12h16M4 18h16"/></svg>
      </button>
    </div>
    <div id="mobileMenu" class="hidden md:hidden border-t border-gray-100 px-4 pb-4">
      ${NAV.map(n => `<a href="${n.href}" class="block py-2.5 font-semibold text-brand-ink border-b border-gray-50">${n.label}</a>`).join('')}
      <div class="flex gap-2 pt-3">
        <a href="#" class="flex-1 text-center py-2 rounded-md border border-brand text-brand font-bold text-sm">Đăng nhập</a>
        <a href="#" class="flex-1 text-center py-2 rounded-md bg-brand text-white font-bold text-sm">Đăng ký</a>
      </div>
    </div>
  </header>`;
}

function renderFooter() {
  const col = (title, items) => `
    <div>
      <h4 class="text-[15px] font-semibold text-white/60 pb-3 mb-4 border-b border-white/25">${title}</h4>
      <ul class="space-y-3 text-[13px] font-semibold">${items.map(i => `<li><a href="${i[1]}" class="hover:text-brand-accent">${i[0]}</a></li>`).join('')}</ul>
    </div>`;
  const social = (name, href, path) => `<a href="${href}" aria-label="${name}" class="w-8 h-8 rounded-full bg-white/20 hover:bg-white/35 grid place-items-center">
      <svg class="w-4 h-4 fill-white" viewBox="0 0 24 24">${path}</svg></a>`;

  return `
  <footer class="bg-brand-ink text-white">
    <div class="mx-auto max-w-site px-4 pt-12 pb-10">
      <a href="index.html" class="inline-block mb-8">${logoSVG(true)}</a>
      <div class="grid gap-10 md:grid-cols-[2fr_1fr_1fr]">
        <div>
          <h4 class="text-[15px] font-semibold text-white/60 uppercase pb-3 mb-4 border-b border-white/25">Thông tin liên hệ</h4>
          <p class="text-[13px] mb-2"><b>Hotline:</b> ${SITE.hotline}</p>
          <p class="text-[13px] mb-6"><b>Email:</b> ${SITE.email}</p>
          <h4 class="text-[15px] font-semibold text-white/60 uppercase pb-3 mb-4 border-b border-white/25">Địa chỉ</h4>
          <p class="text-[13px] mb-6"><b>Cơ sở chính:</b> ${SITE.address}</p>
          <p class="text-[13px] font-bold mb-3">Theo dõi ${SITE.brand} tại</p>
          <div class="flex gap-2 mb-6">
            ${social('Facebook', SITE.facebook, '<path d="M14 8h3V4h-3c-2.8 0-4 1.8-4 4.3V10H7v4h3v8h4v-8h3l1-4h-4V8.5c0-.3.2-.5.5-.5z"/>')}
            ${social('TikTok', SITE.tiktok, '<path d="M16.5 3c.4 2.2 1.8 3.6 4 3.8v3.3c-1.5 0-2.8-.4-4-1.2v6.3a5.8 5.8 0 1 1-5.8-5.8c.3 0 .6 0 .9.1v3.4a2.5 2.5 0 1 0 1.6 2.3V3h3.3z"/>')}
            ${social('YouTube', SITE.youtube, '<path d="M22 8.2a3 3 0 0 0-2-2C18.2 5.7 12 5.7 12 5.7s-6.2 0-8 .5a3 3 0 0 0-2 2A31 31 0 0 0 1.5 12 31 31 0 0 0 2 15.8a3 3 0 0 0 2 2c1.8.5 8 .5 8 .5s6.2 0 8-.5a3 3 0 0 0 2-2c.4-1.2.5-2.5.5-3.8s-.1-2.6-.5-3.8zM10 15V9l5.2 3z"/>')}
            ${social('Zalo', SITE.zalo, '<text x="12" y="17" text-anchor="middle" font-size="15" font-weight="900" font-family="Arial">Z</text>')}
          </div>
        </div>
        ${col('Khóa học', [['Tiếng Anh giao tiếp', 'index.html#khoa-hoc'], ['Luyện thi TOEIC', 'index.html#khoa-hoc'], ['Luyện thi IELTS', 'index.html#khoa-hoc'], ['Tiếng Anh thiếu nhi', 'index.html#khoa-hoc']])}
        ${col('Học & luyện thi', [['Phòng thi thử', 'phong-thi.html'], ['Học từ vựng', 'tu-vung.html'], ['Góc kiến thức', '#'], ['Quy định & hướng dẫn', '#']])}
      </div>
      <div class="mt-8 pt-6 border-t border-white/25 flex flex-col md:flex-row md:justify-between gap-6">
        <div class="space-y-3 text-[13px] font-semibold">
          <p>© ${new Date().getFullYear()} ${SITE.brand}. All rights reserved.</p>
          <p>${SITE.company}</p>
          <p>Mã số thuế: ${SITE.taxCode}</p>
          <p class="text-white/70 font-normal">${SITE.license}</p>
          <!-- Gắn logo "Đã thông báo Bộ Công Thương" tại đây SAU KHI hồ sơ được duyệt (link do online.gov.vn cấp) -->
          <div class="inline-flex items-center justify-center w-[130px] h-[44px] rounded border border-dashed border-white/40 text-[10px] text-white/60 text-center leading-tight">Logo Bộ Công Thương<br/>(gắn sau khi duyệt)</div>
        </div>
        <div class="text-[13px] font-semibold text-white/70 flex flex-wrap gap-x-3 gap-y-2 md:justify-end h-fit">
          <a href="#" class="hover:text-white">Về chúng tôi</a><span>|</span>
          <a href="#" class="hover:text-white">Chính sách bảo mật</a><span>|</span>
          <a href="#" class="hover:text-white">Điều khoản sử dụng</a><span>|</span>
          <a href="#" class="hover:text-white">Chính sách thanh toán & hoàn tiền</a>
        </div>
      </div>
    </div>
  </footer>`;
}

document.addEventListener('DOMContentLoaded', () => {
  const h = document.getElementById('site-header');
  const f = document.getElementById('site-footer');
  if (h) h.outerHTML = renderHeader();
  if (f) f.outerHTML = renderFooter();

  const btn = document.getElementById('menuBtn');
  const menu = document.getElementById('mobileMenu');
  if (btn) btn.addEventListener('click', () => menu.classList.toggle('hidden'));

  // Thu gọn hàng trên khi cuộn xuống (giống trang mẫu)
  const top = document.getElementById('topbar');
  if (top) {
    const onScroll = () => {
      const hide = window.scrollY > 120;
      top.style.height = hide ? '0px' : '';
      top.style.overflow = hide ? 'hidden' : '';
      top.style.borderWidth = hide ? '0' : '';
    };
    window.addEventListener('scroll', onScroll, { passive: true });
  }
});
