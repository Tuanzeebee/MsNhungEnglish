import Link from 'next/link';
import { POLICY_LINKS, SITE } from '@/lib/site';

// Owner, tax code and policies must be on every page (Bộ Công Thương): same facts as components/Footer.tsx.
export function AppFooter() {
  return (
    <footer className="app-footer bg-solid text-white">
      <div className="mx-auto flex max-w-[1240px] flex-col gap-5 px-5 py-7 text-[13px] lg:flex-row lg:justify-between">
        <div className="space-y-1.5">
          <p className="font-bold">{SITE.company}</p>
          <p>
            Mã số thuế: {SITE.taxCode} · {SITE.license}
          </p>
          <p>
            Địa chỉ: {SITE.address} · Hotline: {SITE.hotline} · Email: {SITE.email}
          </p>
        </div>
        <nav
          aria-label="Chính sách"
          className="flex flex-wrap items-start gap-x-5 gap-y-1 font-semibold"
        >
          <Link href="/gioi-thieu" className="py-1 hover:underline">
            Trang giới thiệu
          </Link>
          {POLICY_LINKS.map((l) => (
            <Link key={l.href} href={l.href} className="py-1 hover:underline">
              {l.label}
            </Link>
          ))}
          {/* Gắn logo "Đã thông báo Bộ Công Thương" tại đây SAU KHI hồ sơ được duyệt (link do online.gov.vn cấp) */}
          <span className="inline-flex h-[40px] w-[126px] items-center justify-center rounded border border-dashed border-white/50 text-center text-[10px] leading-tight text-white/80">
            Logo Bộ Công Thương
            <br />
            (gắn sau khi duyệt)
          </span>
        </nav>
      </div>
    </footer>
  );
}
