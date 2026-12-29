'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { Icon, type IconName } from '@/components/Icon';
import { Logo } from '@/components/Logo';
import { browserApi, type User } from '@/lib/api';
import { logout } from '@/components/app/Session';
import { TRANSFERS_CHANGED } from './don-hang/Orders';
import { REQUESTS_CHANGED } from './yeu-cau/RequestList';

// Add a line here when a new admin section gets its page.
// exact: only that path (plus `prefixes`), else every path under href.
type NavItem = {
  href: string;
  label: string;
  icon: IconName;
  exact?: boolean;
  prefixes?: string[];
};
const NAV: { group: string; items: NavItem[] }[] = [
  {
    group: 'Đề thi',
    items: [
      {
        href: '/quan-tri',
        label: 'Quản lý đề',
        icon: 'list',
        exact: true,
        prefixes: ['/quan-tri/de/', '/quan-tri/ket-qua/'],
      },
      { href: '/quan-tri/nhap-de', label: 'Nhập đề từ file', icon: 'book' },
      { href: '/quan-tri/don-hang', label: 'Đơn hàng', icon: 'bank' },
    ],
  },
  {
    group: 'Lớp học',
    items: [
      { href: '/quan-tri/lop', label: 'Lớp học', icon: 'cap' },
      { href: '/quan-tri/tu-vung', label: 'Kho từ vựng', icon: 'cards' },
      { href: '/quan-tri/hoc-sinh', label: 'Học sinh', icon: 'users' },
      { href: '/quan-tri/yeu-cau', label: 'Yêu cầu học sinh', icon: 'send' },
    ],
  },
  {
    group: 'Nội dung trang web',
    items: [
      { href: '/quan-tri/chuong-trinh', label: 'Chương trình học', icon: 'flag' },
      { href: '/quan-tri/giao-vien', label: 'Đội ngũ giáo viên', icon: 'award' },
      { href: '/quan-tri/thanh-tich', label: 'Thành tích học viên', icon: 'trophy' },
    ],
  },
];

/** Admin frame: left sidebar (a drawer on phones) and a teacher-only gate for every admin page. */
export function AdminShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [me, setMe] = useState<User | null | undefined>(undefined);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    browserApi
      .GET('/v1/me')
      .then(({ data }) => setMe(data ?? null))
      .catch(() => setMe(null));
  }, []);

  const staff = me && me.role !== 'student';

  // What waits for the teacher, shown next to its menu entry; refreshed on navigation and after a decision.
  const [pending, setPending] = useState<Record<string, number>>({});
  useEffect(() => {
    if (!staff) return;
    const show = (href: string) => (res: { data?: unknown[] }) =>
      setPending((p) => ({ ...p, [href]: res.data?.length ?? 0 }));
    const load = () => {
      browserApi
        .GET('/v1/manage/class-requests', { params: { query: { status: 'pending' } } })
        .then(show('/quan-tri/yeu-cau'))
        .catch(() => {});
      browserApi
        .GET('/v1/manage/bank-transactions', { params: { query: { status: 'review' } } })
        .then(show('/quan-tri/don-hang'))
        .catch(() => {});
    };
    load();
    window.addEventListener(REQUESTS_CHANGED, load);
    window.addEventListener(TRANSFERS_CHANGED, load);
    return () => {
      window.removeEventListener(REQUESTS_CHANGED, load);
      window.removeEventListener(TRANSFERS_CHANGED, load);
    };
  }, [staff, pathname]);

  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [open]);

  const waiting = Object.values(pending).reduce((n, x) => n + x, 0);
  const bottomLink =
    'flex h-11 items-center gap-3 rounded-xl px-3 text-[14px] font-bold text-body hover:bg-brand-soft hover:text-brand';

  const sidebar = (
    <nav
      aria-label="Quản trị"
      className="flex h-full flex-col border-r border-gray-200 bg-white text-brand-ink"
    >
      <Link href="/quan-tri" className="px-5 pt-6 pb-3" aria-label="Quản trị Ms.Nhung English">
        <Logo />
      </Link>
      <div className="flex-1 overflow-y-auto px-3 pb-3">
        {NAV.map((g) => (
          <div key={g.group}>
            <p className="px-3 pt-4 pb-1.5 text-[13px] font-bold text-body">{g.group}</p>
            <ul className="space-y-0.5">
              {g.items.map((n) => {
                const active = n.exact
                  ? pathname === n.href || !!n.prefixes?.some((p) => pathname.startsWith(p))
                  : pathname.startsWith(n.href);
                return (
                  <li key={n.href}>
                    <Link
                      href={n.href}
                      onClick={() => setOpen(false)}
                      aria-current={active ? 'page' : undefined}
                      className={`flex h-11 items-center gap-3 rounded-xl px-3 text-[14px] font-bold ${active ? 'bg-brand-sky text-brand' : 'text-body hover:bg-brand-soft hover:text-brand'}`}
                    >
                      <Icon name={n.icon} className="w-5 h-5" />
                      {n.label}
                      {pending[n.href] > 0 && (
                        <span
                          className="ml-auto rounded-full bg-brand-accent px-2 text-[12px] text-white"
                          aria-label={`${pending[n.href]} mục đang chờ`}
                        >
                          {pending[n.href]}
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
      <div className="space-y-0.5 border-t border-gray-200 p-3">
        <Link href="/hoc" className={bottomLink}>
          <Icon name="cap" className="w-5 h-5" />
          Xem như học sinh
        </Link>
        <Link href="/gioi-thieu" className={bottomLink}>
          <Icon name="globe" className="w-5 h-5" />
          Xem trang giới thiệu
        </Link>
        {me && (
          <div className="flex items-center justify-between gap-2 pt-1 pl-3">
            <span className="truncate text-[14px] font-bold">{me.name}</span>
            <button
              onClick={logout}
              className="h-11 shrink-0 rounded-xl px-3 text-[13px] font-bold text-danger hover:bg-danger/5"
            >
              Đăng xuất
            </button>
          </div>
        )}
      </div>
    </nav>
  );

  return (
    <div data-theme="tide" className="min-h-screen bg-page">
      <aside className="hidden md:block fixed inset-y-0 left-0 w-60 z-40">{sidebar}</aside>

      <div className="md:hidden sticky top-0 z-40 flex h-16 items-center justify-between border-b border-gray-200 bg-white px-4">
        <Link href="/quan-tri" aria-label="Quản trị Ms.Nhung English">
          <Logo className="h-9" />
        </Link>
        <button
          onClick={() => setOpen(true)}
          className="relative inline-flex h-11 items-center gap-2 rounded-xl border border-gray-200 px-3 text-[14px] font-bold text-brand-ink"
          aria-expanded={open}
        >
          <Icon name="menu" className="w-5 h-5" strokeWidth={2} />
          Menu
          {waiting > 0 && (
            <span
              className="rounded-full bg-brand-accent px-2 text-[12px] text-white"
              aria-label={`${waiting} mục đang chờ`}
            >
              {waiting}
            </span>
          )}
        </button>
      </div>
      {open && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          <div className="w-72 max-w-[82%]">{sidebar}</div>
          <button
            className="flex-1 bg-solid/60"
            aria-label="Đóng menu"
            onClick={() => setOpen(false)}
          />
        </div>
      )}

      <div className="md:pl-60">
        {me === undefined ? (
          <main className="mx-auto max-w-site px-4 py-8">
            <div className="h-[400px] rounded-2xl bg-white/70 animate-pulse" />
          </main>
        ) : staff ? (
          children
        ) : (
          <main className="mx-auto max-w-[520px] px-4 py-16 text-center">
            <div className="rounded-2xl border border-gray-200 bg-white p-10">
              <p className="font-bold text-brand-ink">Trang này chỉ dành cho giáo viên.</p>
              {!me && (
                <Link
                  href={`/dang-nhap?next=${encodeURIComponent(pathname)}`}
                  className="mt-6 inline-flex h-11 px-5 items-center rounded-md bg-brand text-white font-bold text-[14px]"
                >
                  Đăng nhập
                </Link>
              )}
            </div>
          </main>
        )}
      </div>
    </div>
  );
}
