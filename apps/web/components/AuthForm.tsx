'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { errorMessage } from '@msnhung/api-client';
import { browserApi } from '@/lib/api';
import { rememberLook } from '@/lib/look';

const input =
  'mt-1 w-full h-11 rounded-md border border-gray-300 px-3 text-[15px] focus:outline-none focus:border-brand';

/** Only same-site paths, so ?next= can't send users to another site (`//x`, `/\x`, `/	x`...). */
export function safeNext(next: string | null): string {
  if (!next || !next.startsWith('/')) return '/';
  const base = 'https://same.invalid';
  const u = new URL(next, base);
  return u.origin === base ? u.pathname + u.search + u.hash : '/';
}

export function AuthForm({ mode }: { mode: 'login' | 'register' }) {
  const next = safeNext(useSearchParams().get('next'));
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const isLogin = mode === 'login';

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setBusy(true);
    setError('');
    setFieldErrors({});
    const { data, error } = isLogin
      ? await browserApi.POST('/v1/auth/login', { body: { email: f.email, password: f.password } })
      : await browserApi.POST('/v1/auth/register', {
          body: { email: f.email, name: f.name, password: f.password },
        });
    setBusy(false);
    if (error) {
      setError(errorMessage(error));
      setFieldErrors(error.error.details ?? {});
      return;
    }
    rememberLook(data.user); // the first page already opens in the student's own look
    // Full page load: Next keeps the state of visited routes, which still show the signed-out view.
    const home = data.user.role === 'student' ? '/hoc' : '/quan-tri';
    window.location.assign(next === '/' ? home : next);
  }

  const field = (
    name: string,
    label: string,
    props: React.InputHTMLAttributes<HTMLInputElement>,
  ) => (
    <label className="block">
      <span className="text-[14px] font-bold text-brand-ink">{label}</span>
      <input name={name} required className={input} {...props} />
      {fieldErrors[name] && (
        <span className="mt-1 block text-[13px] text-red-600">{fieldErrors[name]}</span>
      )}
    </label>
  );

  return (
    <div className="mx-auto max-w-[420px] bg-white rounded-2xl shadow-sm border border-gray-100 p-6 sm:p-8">
      <h1 className="text-[26px] font-extrabold text-brand-ink text-center">
        {isLogin ? 'Đăng nhập' : 'Tạo tài khoản'}
      </h1>
      <p className="mt-2 text-center text-[15px] text-body">
        {isLogin
          ? 'Đăng nhập để làm bài và lưu kết quả.'
          : 'Miễn phí: làm đề, lưu lịch sử và từ đã thuộc.'}
      </p>
      <form onSubmit={onSubmit} className="mt-6 space-y-4">
        {!isLogin && field('name', 'Họ và tên', { autoComplete: 'name' })}
        {field('email', 'Email', { type: 'email', autoComplete: 'email' })}
        {field('password', 'Mật khẩu', {
          type: 'password',
          autoComplete: isLogin ? 'current-password' : 'new-password',
          minLength: isLogin ? undefined : 8,
        })}
        {!isLogin && (
          <label className="flex gap-2 text-[13px] text-body">
            <input required type="checkbox" className="mt-0.5 shrink-0 accent-brand" />
            <span>
              Tôi đồng ý với{' '}
              <Link href="/dieu-khoan-su-dung" className="text-brand underline">
                Điều khoản sử dụng
              </Link>{' '}
              và{' '}
              <Link href="/chinh-sach-bao-mat" className="text-brand underline">
                Chính sách bảo mật
              </Link>
              .
            </span>
          </label>
        )}
        {error && (
          <p role="alert" className="text-[14px] font-semibold text-red-600">
            {error}
          </p>
        )}
        <button
          disabled={busy}
          className="w-full h-11 rounded-md bg-brand text-white font-bold hover:bg-brand-dark disabled:opacity-60"
        >
          {busy ? 'Đang xử lý...' : isLogin ? 'Đăng nhập' : 'Đăng ký'}
        </button>
      </form>
      <p className="mt-5 text-center text-[15px] text-body">
        {isLogin ? 'Chưa có tài khoản? ' : 'Đã có tài khoản? '}
        <Link
          href={`${isLogin ? '/dang-ky' : '/dang-nhap'}?next=${encodeURIComponent(next)}`}
          className="font-bold text-brand"
        >
          {isLogin ? 'Đăng ký' : 'Đăng nhập'}
        </Link>
      </p>
    </div>
  );
}
