'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon, type IconName } from '@/components/Icon';
import { Logo } from '@/components/Logo';
import { count, useCart } from '@/lib/cart';
import { THEMES } from '@/lib/look';
import { SITE } from '@/lib/site';
import { LookPicker } from './LookPicker';
import { Meter } from './Meter';
import { isStaff, logout, useSession } from './Session';

type Item = { href: string; label: string; icon: IconName; also?: string[] };

const STUDENT: Item[] = [
  { href: '/hoc', label: 'Tổng quan', icon: 'home' },
  { href: '/tu-vung', label: 'Từ vựng', icon: 'layers' },
  { href: '/phong-thi', label: 'Phòng thi', icon: 'notebook' },
  { href: '/lop-cua-toi', label: 'Lớp học', icon: 'cap', also: ['/vao-lop'] },
  { href: '/huy-hieu', label: 'Huy hiệu', icon: 'award' },
];
const GUEST: Item[] = [
  { href: '/', label: 'Trang chủ', icon: 'home' },
  { href: '/tu-vung', label: 'Từ vựng', icon: 'layers' },
  { href: '/phong-thi', label: 'Phòng thi', icon: 'notebook' },
  { href: '/de-chon-loc', label: 'Đề chọn lọc', icon: 'star', also: ['/gio-hang'] },
];

/** Header (a left column in Tide), bottom bar on phones, and the page. Layout per theme: app/shell.css. */
export function AppShell({ children, footer }: { children: ReactNode; footer: ReactNode }) {
  const { me, progress, look } = useSession();
  const pathname = usePathname();
  const [picking, setPicking] = useState(false);
  const inCart = count(useCart()[0]);
  const theme = THEMES.find((t) => t.id === look.theme) ?? THEMES[0];
  const items = me === null ? GUEST : STUDENT;

  return (
    <>
      <a href="#noi-dung" className="app-skip">
        Tới nội dung chính
      </a>
      <header className="app-header">
        <div className="app-header-in">
          <Link href={me === null ? '/' : '/hoc'} aria-label={SITE.brand} className="app-logo">
            <Logo />
          </Link>
          <nav
            aria-label="Khu vực học tập"
            className={`app-nav ${me === undefined ? 'app-nav-wait' : ''}`}
          >
            {items.map((n) => {
              const active =
                pathname === n.href ||
                (n.href !== '/' &&
                  [n.href, ...(n.also ?? [])].some((p) => pathname.startsWith(`${p}/`))) ||
                !!n.also?.includes(pathname);
              return (
                <Link key={n.href} href={n.href} aria-current={active ? 'page' : undefined}>
                  <Icon name={n.icon} className="h-[21px] w-[21px]" strokeWidth={1.95} />
                  <span>{n.label}</span>
                </Link>
              );
            })}
            {me === null && (
              <Link href="/dang-nhap" className="app-nav-login">
                <Icon name="login" className="h-[21px] w-[21px]" strokeWidth={1.95} />
                <span>Đăng nhập</span>
              </Link>
            )}
          </nav>

          {me && progress && (
            <Link href="/huy-hieu" className="app-rail-level">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/art/${theme.mascot}-1.webp`} alt="" width={108} height={108} />
              <strong>
                Cấp {progress.level} · {theme.rank}
              </strong>
              <Meter value={progress.level_xp} max={progress.level_size} label="Kinh nghiệm" />
              <small>
                Còn {progress.level_size - progress.level_xp} XP lên cấp {progress.level + 1}
              </small>
            </Link>
          )}

          <div className={`app-profile ${me === undefined ? 'invisible' : ''}`}>
            {me && progress && (
              <>
                <Link
                  href="/huy-hieu"
                  className="app-streak"
                  aria-label={`Chuỗi học ${progress.streak} ngày`}
                >
                  <Icon name="flame" className="h-5 w-5" />
                  {progress.streak}
                  <span className="app-unit">ngày</span>
                </Link>
                <Link
                  href="/huy-hieu"
                  className="app-xp"
                  aria-label={`${progress.xp} điểm kinh nghiệm`}
                >
                  <Icon name={look.theme === 'atlas' ? 'star' : 'zap'} className="h-5 w-5" />
                  {progress.xp.toLocaleString('vi-VN')} XP
                </Link>
              </>
            )}
            {inCart > 0 && (
              <Link href="/gio-hang" className="app-cart" aria-label={`Giỏ hàng, ${inCart} món`}>
                <Icon name="cart" className="h-[22px] w-[22px]" />
                <b>{inCart}</b>
              </Link>
            )}
            {me ? (
              <AccountMenu name={me.name} staff={isStaff(me)} onPick={() => setPicking(true)} />
            ) : (
              <Link
                href={`/dang-nhap?next=${encodeURIComponent(pathname)}`}
                className="inline-flex h-11 items-center rounded-md bg-brand px-5 text-[15px] font-bold whitespace-nowrap text-white hover:bg-brand-dark"
              >
                Đăng nhập
              </Link>
            )}
          </div>
        </div>
      </header>

      <div className="app-body" data-home={pathname === '/hoc' ? '' : undefined}>
        <main id="noi-dung" className="app-main">
          {children}
        </main>
        {footer}
      </div>
      {picking && <LookPicker onClose={() => setPicking(false)} />}
    </>
  );
}

function AccountMenu({
  name,
  staff,
  onPick,
}: {
  name: string;
  staff: boolean;
  onPick: () => void;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const pathname = usePathname();
  const [openedAt, setOpenedAt] = useState(pathname);
  if (open && openedAt !== pathname) setOpen(false); // a link in the menu was followed

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      toggle.current?.focus();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  const words = name.trim().split(/\s+/);
  const initials = (
    words.length > 1 ? words[0][0] + words.at(-1)![0] : name.slice(0, 2)
  ).toUpperCase();
  const links: [string, string, IconName][] = [
    ['/de-chon-loc', 'Đề chọn lọc', 'star'],
    ['/gio-hang', 'Giỏ hàng', 'cart'],
    ['/de-da-mua', 'Đề đã mua và đơn hàng', 'bookOpen'],
    ['/cai-app', 'Cài app lên điện thoại', 'download'],
    ['/gioi-thieu', 'Xem trang giới thiệu', 'globe'],
  ];

  return (
    <div ref={box} className="app-account">
      <button
        ref={toggle}
        type="button"
        className="app-avatar"
        aria-expanded={open}
        aria-label={`Tài khoản của ${name}`}
        onClick={() => {
          setOpenedAt(pathname);
          setOpen((o) => !o);
        }}
      >
        <span>{initials}</span>
        <Icon name="chevronDown" className="h-4 w-4" />
      </button>
      {open && (
        <div className="app-menu">
          <p className="truncate px-3 pt-2 pb-3 text-[15px] font-extrabold text-brand-ink">
            {name}
          </p>
          {staff && (
            <Link href="/quan-tri">
              <Icon name="briefcase" /> Quản trị
            </Link>
          )}
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onPick();
            }}
          >
            <Icon name="palette" /> Giao diện và hình nền
          </button>
          {links.map(([href, label, icon]) => (
            <Link key={href} href={href}>
              <Icon name={icon} /> {label}
            </Link>
          ))}
          <button type="button" onClick={logout} className="border-t border-gray-200 text-danger!">
            <Icon name="logout" /> Đăng xuất
          </button>
        </div>
      )}
    </div>
  );
}
