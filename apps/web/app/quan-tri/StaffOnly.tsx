'use client';

import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { browserApi, type User } from '@/lib/api';

/** Renders children only for teachers/admins; others get a sign-in prompt. */
export function StaffOnly({ next, children }: { next: string; children: ReactNode }) {
  const [me, setMe] = useState<User | null | undefined>(undefined);
  useEffect(() => {
    browserApi
      .GET('/v1/me')
      .then(({ data }) => setMe(data ?? null))
      .catch(() => setMe(null));
  }, []);

  if (me === undefined)
    return (
      <main className="mx-auto max-w-site px-4 py-8">
        <div className="h-[400px] rounded-2xl bg-white/70 animate-pulse" />
      </main>
    );
  if (!me || me.role === 'student')
    return (
      <main className="mx-auto max-w-[520px] px-4 py-16 text-center">
        <div className="bg-white rounded-2xl p-10">
          <p className="font-bold text-brand-ink">Trang này chỉ dành cho giáo viên.</p>
          {!me && (
            <Link
              href={`/dang-nhap?next=${encodeURIComponent(next)}`}
              className="mt-6 inline-flex h-10 px-5 items-center rounded-md bg-brand text-white font-bold text-[14px]"
            >
              Đăng nhập
            </Link>
          )}
        </div>
      </main>
    );
  return <>{children}</>;
}
