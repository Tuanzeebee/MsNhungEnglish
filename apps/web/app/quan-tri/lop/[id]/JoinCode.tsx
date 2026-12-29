'use client';

import { useState } from 'react';
import { Icon } from '@/components/Icon';
import { browserApi, errorText } from '@/lib/api';
import { card, danger, field, primary, quiet, useConfirm } from '../../ui';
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
  const { ask, dialog } = useConfirm();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const path = { params: { path: { id: classId } } };
  // Rendered only after the class is fetched in the browser, so window is there.
  const link = code ? `${window.location.origin}/vao-lop/${code}` : '';

  /** Returns an error to show, or nothing when done. */
  async function run(action: 'renew' | 'close') {
    const { error: err } =
      action === 'renew'
        ? await browserApi.POST('/v1/manage/classes/{id}/join-code', path)
        : await browserApi.DELETE('/v1/manage/classes/{id}/join-code', path);
    if (err) return errorText(err);
    setCopied(false);
    onChange();
  }

  async function create() {
    setBusy(true);
    setError((await run('renew')) ?? '');
    setBusy(false);
  }

  // Changing or closing a code breaks the link students already have.
  const renew = () =>
    ask({
      title: 'Đổi mã lớp?',
      body: 'Link và mã QR cũ sẽ hết dùng được. Cô cần gửi lại link mới cho học sinh.',
      action: 'Đổi mã',
      run: () => run('renew'),
    });
  const close = () =>
    ask({
      title: 'Khóa mã lớp?',
      body: 'Học sinh không tự vào lớp được nữa. Các bạn đã ở trong lớp vẫn giữ nguyên.',
      action: 'Khóa mã',
      run: () => run('close'),
    });

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setError('Trình duyệt không cho copy tự động. Cô bấm vào ô link rồi copy giúp nhé.');
    }
  }

  return (
    <section className={`${card} mt-6 p-5 md:p-6`}>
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
              <button onClick={copy} className={`${primary} max-sm:w-full`}>
                {copied ? 'Đã copy' : 'Copy link'}
              </button>
            </div>
            <div className="mt-4 flex flex-wrap gap-3">
              <button onClick={renew} className={quiet}>
                <Icon name="refresh" className="h-4 w-4" /> Đổi mã
              </button>
              <button onClick={close} className={danger}>
                <Icon name="xCircle" className="h-4 w-4" /> Khóa, không cho tự vào
              </button>
            </div>
          </div>
          <ClassQR link={link} code={code} className={className} />
        </div>
      ) : (
        <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
          <p className="text-[14px] text-body">
            Đang khóa. Tạo mã để học sinh tự vào lớp, cô không cần thêm từng bạn.
          </p>
          <button disabled={busy} onClick={create} className={primary}>
            Tạo mã lớp
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-3 text-[14px] font-bold text-danger">
          {error}
        </p>
      )}
      {dialog}
    </section>
  );
}
