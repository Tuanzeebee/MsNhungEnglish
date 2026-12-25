'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { browserApi, type User } from '@/lib/api';
import { count, useCart } from '@/lib/cart';
import '@/lib/install'; // keeps the browser's install event for /cai-app
import { NAV, SITE } from '@/lib/site';
import { Icon } from './Icon';
import { Logo } from './Logo';

// Two-row sticky header (hotline · search · account / logo · menu). The top row collapses on scroll.
export function Header() {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const inCart = count(useCart()[0]);

  useEffect(() => {
    const onScroll = () => setCollapsed(window.scrollY > 120);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    browserApi.GET('/v1/me').then(({ data }) => setUser(data ?? null));
  }, [pathname]);

  async function logout() {
    await browserApi.POST('/v1/auth/logout');
    window.location.reload(); // drop any signed-in state kept in memory
  }

  const account = user ? (
    <>
      <Link
        href="/lop-cua-toi"
        className="h-[30px] px-3 inline-flex items-center rounded-md border border-brand text-brand text-[13px] font-bold hover:bg-brand-soft"
      >
        Lớp của tôi
      </Link>
      <Link
        href="/de-da-mua"
        className="h-[30px] px-3 inline-flex items-center rounded-md border border-brand text-brand text-[13px] font-bold hover:bg-brand-soft"
      >
        Đề đã mua
      </Link>
      {(user.role === 'teacher' || user.role === 'admin') && (
        <Link
          href="/quan-tri"
          className="h-[30px] px-3 inline-flex items-center rounded-md border border-brand text-brand text-[13px] font-bold hover:bg-brand-soft"
        >
          Quản trị
        </Link>
      )}
      <span className="text-[13px] font-bold text-brand-ink max-w-[140px] truncate">
        {user.name}
      </span>
      <button
        onClick={logout}
        className="h-[30px] px-3 inline-flex items-center rounded-md bg-brand text-white text-[13px] font-bold hover:bg-brand-dark"
      >
        Đăng xuất
      </button>
    </>
  ) : (
    <>
      <Link
        href="/dang-nhap"
        className="h-[30px] px-3 inline-flex items-center rounded-md border border-brand text-brand text-[13px] font-bold hover:bg-brand-soft"
      >
        Đăng nhập
      </Link>
      <Link
        href="/dang-ky"
        className="h-[30px] px-3 inline-flex items-center rounded-md bg-brand text-white text-[13px] font-bold hover:bg-brand-dark"
      >
        Đăng ký
      </Link>
    </>
  );

  const cartLink = (
    <Link
      href="/gio-hang"
      aria-label={`Giỏ hàng, ${inCart} món`}
      className="relative grid h-11 w-11 place-items-center rounded-md text-brand-ink hover:bg-brand-soft"
    >
      <Icon name="cart" className="h-6 w-6" />
      {inCart > 0 && (
        <span className="absolute right-0.5 top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-brand px-1 text-[11px] font-extrabold text-white">
          {inCart}
        </span>
      )}
    </Link>
  );

  return (
    <header className="sticky top-0 z-50 bg-white shadow-[0_1px_3px_rgba(0,0,0,.08)]">
      <div
        className="hidden md:block border-b border-gray-100 transition-all"
        style={collapsed ? { height: 0, overflow: 'hidden', borderWidth: 0 } : undefined}
      >
        <div className="mx-auto max-w-site px-4 h-[52px] flex items-center gap-6">
          <a
            href={`tel:${SITE.hotline.replace(/\s/g, '')}`}
            className="flex items-center gap-2 text-[13px] font-bold text-brand-ink shrink-0"
          >
            <Icon name="phone" className="w-4 h-4" strokeWidth={1.8} />
            {SITE.hotline}
          </a>
          <form className="flex-1 max-w-[520px] mx-auto relative" action="/phong-thi" role="search">
            <input
              type="search"
              name="q"
              placeholder="Bạn muốn tìm khóa học, đề thi gì?"
              aria-label="Tìm kiếm"
              className="w-full h-8 rounded-md border border-gray-200 pl-3 pr-9 text-[13px] placeholder:text-gray-400 focus:outline-none focus:border-brand"
            />
            <Icon
              name="search"
              className="w-4 h-4 absolute right-3 top-2 text-brand-ink"
              strokeWidth={2}
            />
          </form>
          <div className="flex items-center gap-2 shrink-0">{account}</div>
        </div>
      </div>

      <div className="mx-auto max-w-site px-4 flex items-center justify-between md:justify-start">
        <Link href="/" className="py-2 md:w-[180px]" aria-label={SITE.brand}>
          <Logo />
        </Link>
        <nav className="hidden lg:flex flex-1 justify-center gap-4 whitespace-nowrap xl:gap-7">
          {NAV.map((n) => {
            const active = n.href === pathname;
            return (
              <Link
                key={n.label}
                href={n.href}
                className={`relative py-5 text-[14px] font-semibold ${active ? 'text-brand' : 'text-brand-ink hover:text-brand'}`}
              >
                {n.label}
                {active && (
                  <span className="absolute left-0 right-0 bottom-0 h-[2px] bg-brand rounded" />
                )}
              </Link>
            );
          })}
        </nav>
        <div className="ml-auto flex shrink-0 justify-end lg:w-[180px]">{cartLink}</div>
        <button
          onClick={() => setMenuOpen((o) => !o)}
          className="lg:hidden p-2 text-brand-ink"
          aria-label="Mở menu"
          aria-expanded={menuOpen}
        >
          <Icon name="menu" className="w-6 h-6" strokeWidth={2} />
        </button>
      </div>

      {menuOpen && (
        <div className="lg:hidden border-t border-gray-100 px-4 pb-4">
          {NAV.map((n) => (
            <Link
              key={n.label}
              href={n.href}
              onClick={() => setMenuOpen(false)}
              className="block py-2.5 font-semibold text-brand-ink border-b border-gray-50"
            >
              {n.label}
            </Link>
          ))}
          <Link
            href="/cai-app"
            onClick={() => setMenuOpen(false)}
            className="flex items-center gap-2 border-b border-gray-50 py-2.5 font-semibold text-brand [@media(display-mode:standalone)]:hidden"
          >
            <Icon name="download" />
            Cài app lên điện thoại
          </Link>
          <div className="flex flex-wrap items-center gap-2 pt-3 md:hidden [&>*]:flex-auto [&>*]:justify-center [&>*]:whitespace-nowrap">
            {account}
          </div>
        </div>
      )}
    </header>
  );
}
