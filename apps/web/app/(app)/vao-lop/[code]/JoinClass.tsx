'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { browserApi, errorText, type Schemas } from '@/lib/api';
import { slotText } from '@/lib/schedule';

const button =
  'inline-flex h-11 px-6 items-center justify-center rounded-md bg-brand text-white font-bold text-[15px] hover:bg-brand-dark disabled:opacity-50';

/** Where a class link lands: sign in if needed, see which class it is, join. */
export function JoinClass({ code }: { code: string }) {
  const router = useRouter();
  // undefined = loading, null = not signed in
  const [invite, setInvite] = useState<Schemas['ClassInvite'] | null | undefined>(undefined);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    browserApi
      .GET('/v1/class-codes/{code}', { params: { path: { code } } })
      .then(({ data, error: err, response }) => {
        if (response.status === 401) setInvite(null);
        else if (data) setInvite(data);
        else setError(errorText(err));
      })
      .catch(() => setError('Không kết nối được, bạn tải lại trang nhé.'));
  }, [code]);

  async function join() {
    setBusy(true);
    setError('');
    const { error: err } = await browserApi.POST('/v1/class-codes/{code}/join', {
      params: { path: { code } },
    });
    if (err) {
      setBusy(false);
      return setError(errorText(err));
    }
    router.push('/lop-cua-toi');
  }

  const next = encodeURIComponent(`/vao-lop/${code}`);
  return (
    <div className="mx-auto max-w-[520px] rounded-2xl bg-white p-8 text-center">
      {invite === undefined && !error && (
        <div className="h-32 rounded-lg bg-gray-100 animate-pulse" />
      )}
      {invite === null && (
        <>
          <h1 className="text-[22px] font-extrabold text-brand-ink">Vào lớp của cô Nhung</h1>
          <p className="mt-3 text-[15px] text-body">
            Đăng nhập để vào lớp. Bạn chưa có tài khoản thì đăng ký trước nhé.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link href={`/dang-nhap?next=${next}`} className={button}>
              Đăng nhập
            </Link>
            <Link
              href={`/dang-ky?next=${next}`}
              className="inline-flex h-11 px-6 items-center rounded-md border border-brand text-brand font-bold text-[15px] hover:bg-brand-soft"
            >
              Đăng ký
            </Link>
          </div>
        </>
      )}
      {invite && (
        <>
          <p className="text-[14px] font-bold text-body">Lớp</p>
          <h1 className="mt-1 text-[24px] font-extrabold text-brand-ink wrap-anywhere">
            {invite.name}
          </h1>
          <p className="mt-2 text-[15px] text-body">
            {slotText(invite.slots) || 'Chưa có lịch học'}
          </p>
          <div className="mt-6">
            {invite.member ? (
              <>
                <p className="mb-4 font-bold text-brand-ink">Bạn đã ở trong lớp này.</p>
                <Link href={`/lop-cua-toi/${invite.id}`} className={button}>
                  Học từ vựng của lớp
                </Link>
              </>
            ) : (
              <button onClick={join} disabled={busy} className={button}>
                Vào lớp
              </button>
            )}
          </div>
        </>
      )}
      {error && (
        <>
          <p role="alert" className="mt-4 text-[15px] font-bold text-red-600">
            {error}
          </p>
          <Link href="/lop-cua-toi" className="mt-4 inline-block font-bold text-brand">
            Về trang Lớp của tôi
          </Link>
        </>
      )}
    </div>
  );
}
