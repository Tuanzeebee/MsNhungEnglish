'use client';

import { useState } from 'react';
import { browserApi, errorText } from '@/lib/api';
import { field, primary } from '../styles';
import { ClassQR } from './ClassQR';

/** The class code and its link, for students to join by themselves. */
export function JoinCode({
  classId,
  className,
  code,
  onChange,
}: {
  classId: number;
  className: string;
  code: string | null;
  onChange: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [confirming, setConfirming] = useState<'renew' | 'close' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const path = { params: { path: { id: classId } } };
  // Rendered only after the class is fetched in the browser, so window is there.
  const link = code ? `${window.location.origin}/vao-lop/${code}` : '';

  async function run(action: 'renew' | 'close') {
    // Changing or closing a code breaks the link students already have: ask for a second press.
    if (code && confirming !== action) return setConfirming(action);
    setConfirming(null);
    setBusy(true);
    setError('');
    const { error: err } =
      action === 'renew'
        ? await browserApi.POST('/v1/manage/classes/{id}/join-code', path)
        : await browserApi.DELETE('/v1/manage/classes/{id}/join-code', path);
    setBusy(false);
    if (err) return setError(errorText(err));
    setCopied(false);
    onChange();
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setError('Trình duyệt không cho copy tự động. Cô bấm vào ô link rồi copy giúp nhé.');
    }
  }

  return (
    <section className="mt-6 rounded-2xl bg-white p-5 md:p-6">
      <h2 className="text-[18px] font-extrabold text-brand-ink">Mã lớp</h2>
      {code ? (
        <div className="flex flex-wrap-reverse items-start gap-5 sm:flex-nowrap">
          <div className="min-w-0 flex-1 basis-64">
            <p className="mt-1 text-[14px] text-body">
              Gửi link vào nhóm Zalo, hoặc cho học sinh quét mã QR tại lớp. Các bạn đăng nhập rồi tự
              vào lớp.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <b className="rounded-md bg-brand-soft px-4 py-1 text-[22px] tracking-[0.2em] text-brand-ink">
                {code}
              </b>
              <input
                readOnly
                value={link}
                aria-label="Link vào lớp"
                onFocus={(e) => e.target.select()}
                className={`${field} min-w-0 flex-1 basis-56`}
              />
              <button onClick={copy} className={primary}>
                {copied ? 'Đã copy' : 'Copy link'}
              </button>
            </div>
            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-[13px] font-bold">
              <button
                disabled={busy}
                onClick={() => run('renew')}
                onBlur={() => setConfirming(null)}
                className="text-brand"
              >
                {confirming === 'renew' ? 'Bấm lần nữa: link cũ sẽ hết dùng được' : 'Đổi mã'}
              </button>
              <button
                disabled={busy}
                onClick={() => run('close')}
                onBlur={() => setConfirming(null)}
                className="text-red-600"
              >
                {confirming === 'close' ? 'Bấm lần nữa để khoá' : 'Khoá, không cho tự vào'}
              </button>
            </div>
          </div>
          <ClassQR link={link} code={code} className={className} />
        </div>
      ) : (
        <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
          <p className="text-[14px] text-body">
            Đang khoá. Tạo mã để học sinh tự vào lớp, cô không cần thêm từng bạn.
          </p>
          <button disabled={busy} onClick={() => run('renew')} className={primary}>
            Tạo mã lớp
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-3 text-[14px] font-bold text-red-600">
          {error}
        </p>
      )}
    </section>
  );
}
