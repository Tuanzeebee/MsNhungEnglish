import { cacheLife } from 'next/cache';
import Link from 'next/link';
import { POLICY_LINKS, SITE } from '@/lib/site';
import { Logo } from './Logo';

function Column({ title, items }: { title: string; items: [string, string][] }) {
  return (
    <div>
      <h4 className="text-[15px] font-semibold text-white/60 pb-3 mb-4 border-b border-white/25">
        {title}
      </h4>
      <ul className="space-y-3 text-[13px] font-semibold">
        {items.map(([label, href]) => (
          <li key={label}>
            <Link href={href} className="hover:text-sun">
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

const SOCIAL: { name: string; href: string; path: React.ReactNode }[] = [
  {
    name: 'Facebook',
    href: SITE.social.facebook,
    path: <path d="M14 8h3V4h-3c-2.8 0-4 1.8-4 4.3V10H7v4h3v8h4v-8h3l1-4h-4V8.5c0-.3.2-.5.5-.5z" />,
  },
  {
    name: 'TikTok',
    href: SITE.social.tiktok,
    path: (
      <path d="M16.5 3c.4 2.2 1.8 3.6 4 3.8v3.3c-1.5 0-2.8-.4-4-1.2v6.3a5.8 5.8 0 1 1-5.8-5.8c.3 0 .6 0 .9.1v3.4a2.5 2.5 0 1 0 1.6 2.3V3h3.3z" />
    ),
  },
  {
    name: 'YouTube',
    href: SITE.social.youtube,
    path: (
      <path d="M22 8.2a3 3 0 0 0-2-2C18.2 5.7 12 5.7 12 5.7s-6.2 0-8 .5a3 3 0 0 0-2 2A31 31 0 0 0 1.5 12 31 31 0 0 0 2 15.8a3 3 0 0 0 2 2c1.8.5 8 .5 8 .5s6.2 0 8-.5a3 3 0 0 0 2-2c.4-1.2.5-2.5.5-3.8s-.1-2.6-.5-3.8zM10 15V9l5.2 3z" />
    ),
  },
  {
    name: 'Zalo',
    href: SITE.social.zalo,
    path: (
      <text x="12" y="17" textAnchor="middle" fontSize="15" fontWeight="900" fontFamily="Arial">
        Z
      </text>
    ),
  },
];

// Cached so the footer stays part of the static shell; refreshed daily.
async function Year() {
  'use cache';
  cacheLife('days');
  return new Date().getFullYear();
}

export function Footer() {
  return (
    <footer className="bg-solid text-white">
      <div className="mx-auto max-w-site px-4 pt-12 pb-10">
        <Link href="/" className="inline-block mb-8" aria-label={SITE.brand}>
          <Logo light />
        </Link>
        <div className="grid gap-10 md:grid-cols-[2fr_1fr_1fr]">
          <div>
            <h4 className="text-[15px] font-semibold text-white/60 uppercase pb-3 mb-4 border-b border-white/25">
              Thông tin liên hệ
            </h4>
            <p className="text-[13px] mb-2">
              <b>Hotline:</b> {SITE.hotline}
            </p>
            <p className="text-[13px] mb-6">
              <b>Email:</b> {SITE.email}
            </p>
            <h4 className="text-[15px] font-semibold text-white/60 uppercase pb-3 mb-4 border-b border-white/25">
              Địa chỉ
            </h4>
            <p className="text-[13px] mb-6">
              <b>Cơ sở chính:</b> {SITE.address}
            </p>
            <p className="text-[13px] font-bold mb-3">Theo dõi {SITE.brand} tại</p>
            <div className="flex gap-2 mb-6">
              {SOCIAL.map((s) => (
                <a
                  key={s.name}
                  href={s.href}
                  aria-label={s.name}
                  className="w-8 h-8 rounded-full bg-white/20 hover:bg-white/35 grid place-items-center"
                >
                  <svg className="w-4 h-4 fill-white" viewBox="0 0 24 24" aria-hidden="true">
                    {s.path}
                  </svg>
                </a>
              ))}
            </div>
          </div>
          <Column
            title="Khóa học"
            items={[
              ['Tiếng Anh giao tiếp', '/gioi-thieu#khoa-hoc'],
              ['Luyện thi TOEIC', '/gioi-thieu#khoa-hoc'],
              ['Luyện thi IELTS', '/gioi-thieu#khoa-hoc'],
              ['Tiếng Anh thiếu nhi', '/gioi-thieu#khoa-hoc'],
            ]}
          />
          <Column
            title="Học & luyện thi"
            items={[
              ['Phòng thi thử', '/phong-thi'],
              ['Học từ vựng', '/tu-vung'],
              ['Cài app lên điện thoại', '/cai-app'],
              ['Góc kiến thức', '#'],
              ['Quy định & hướng dẫn', '#'],
            ]}
          />
        </div>
        <div className="mt-8 pt-6 border-t border-white/25 flex flex-col md:flex-row md:justify-between gap-6">
          <div className="space-y-3 text-[13px] font-semibold">
            <p>
              © <Year /> {SITE.brand}. All rights reserved.
            </p>
            <p>{SITE.company}</p>
            <p>Mã số thuế: {SITE.taxCode}</p>
            <p className="text-white/70 font-normal">{SITE.license}</p>
            {/* Gắn logo "Đã thông báo Bộ Công Thương" tại đây SAU KHI hồ sơ được duyệt (link do online.gov.vn cấp) */}
            <div className="inline-flex items-center justify-center w-[130px] h-[44px] rounded border border-dashed border-white/40 text-[10px] text-white/60 text-center leading-tight">
              Logo Bộ Công Thương
              <br />
              (gắn sau khi duyệt)
            </div>
          </div>
          <div className="text-[13px] font-semibold text-white/70 flex flex-wrap gap-x-3 gap-y-2 md:justify-end h-fit">
            <Link href="/gioi-thieu#gioi-thieu" className="hover:text-white">
              Về chúng tôi
            </Link>
            {POLICY_LINKS.map((l) => (
              <span key={l.href} className="contents">
                <span>|</span>
                <Link href={l.href} className="hover:text-white">
                  {l.label}
                </Link>
              </span>
            ))}
          </div>
        </div>
      </div>
    </footer>
  );
}
