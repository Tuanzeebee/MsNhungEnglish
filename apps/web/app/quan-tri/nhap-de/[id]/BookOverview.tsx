'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { errorMessage } from '@msnhung/api-client';
import { Icon } from '@/components/Icon';
import { browserApi, type Schemas } from '@/lib/api';
import { card, danger, primary, quiet, rowBtn, useConfirm } from '../../ui';
import { BOOK_STATUS, BUSY, DRAFT_STATUS, statusTone } from '../status';

type Book = Schemas['ImportBook'];
type DraftRow = Schemas['ImportDraftSummary'];

export function BookOverview({ id }: { id: number }) {
  const router = useRouter();
  const { ask, dialog } = useConfirm();
  const [book, setBook] = useState<Book | null | undefined>(undefined);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(
    () =>
      browserApi
        .GET('/v1/imports/{id}', { params: { path: { id } } })
        .then(({ data }) => setBook(data ?? null))
        .catch(() => {}),
    [id],
  );

  useEffect(() => {
    load();
  }, [load]);

  // Poll every 3 s while the worker still has something to do for this book.
  const working =
    !!book && (BUSY.has(book.status) || (book.drafts ?? []).some((d) => BUSY.has(d.status)));
  useEffect(() => {
    if (!working) return;
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [working, load]);

  if (book === undefined)
    return (
      <main className="mx-auto max-w-site px-4 py-8">
        <div className="h-[300px] rounded-2xl bg-white/70 animate-pulse" />
      </main>
    );
  if (!book)
    return (
      <main className="mx-auto max-w-site px-4 py-16 text-center">
        <p className="font-bold text-brand-ink">Không tìm thấy sách đề này.</p>
      </main>
    );

  // A teacher's own exam is one exam: no Test number to show.
  const custom = book.kind === 'custom';
  const nameOf = (d: DraftRow) => (custom ? 'Đề' : `Test ${d.test_no}`);

  async function act(d: DraftRow, action: 'publish' | 'retry') {
    setBusyId(d.id);
    setMsg(null);
    const path = { params: { path: { id: d.id } } };
    const { error } =
      action === 'publish'
        ? await browserApi.POST('/v1/import-drafts/{id}/publish', path)
        : await browserApi.POST('/v1/import-drafts/{id}/retry', path);
    setBusyId(null);
    if (error) {
      const details = Object.values(
        (error as { error?: { details?: Record<string, string> } }).error?.details ?? {},
      );
      setMsg({
        ok: false,
        text: `${nameOf(d)}: ${errorMessage(error)}${details.length ? ' ' + details.slice(0, 5).join(' ') : ''}`,
      });
    } else if (action === 'publish') {
      setMsg({ ok: true, text: `Đã đăng ${nameOf(d)}.` });
    }
    load();
  }

  const retry = (d: DraftRow) =>
    ask({
      title: `Chạy lại ${nameOf(d)} từ đầu?`,
      body: 'Mọi chỉnh sửa của cô trên bản nháp này sẽ mất.',
      action: 'Chạy lại',
      run: () => void act(d, 'retry'),
    });

  async function publishClean() {
    setBusyId(-1);
    setMsg(null);
    const { data, error } = await browserApi.POST('/v1/imports/{id}/publish-clean', {
      params: { path: { id } },
    });
    setBusyId(null);
    setMsg(
      data
        ? { ok: true, text: `Đã đăng ${data.published.length} đề.` }
        : { ok: false, text: errorMessage(error) },
    );
    load();
  }

  const remove = () =>
    ask({
      title: 'Xóa mục đã tải lên này?',
      body: (
        <>
          <b className="text-brand-ink">“{book.title}”</b> và các bản nháp chưa đăng sẽ mất, không
          lấy lại được. Đề đã đăng vẫn còn.
        </>
      ),
      action: 'Xóa',
      run: async () => {
        const { error } = await browserApi.DELETE('/v1/imports/{id}', { params: { path: { id } } });
        if (error) return errorMessage(error);
        router.push('/quan-tri/nhap-de');
      },
    });

  const drafts = book.drafts ?? [];
  const clean = drafts.filter((d) => d.status === 'ready' && d.flag_count === 0).length;

  return (
    <main className="mx-auto max-w-site px-4 py-8">
      <Link href="/quan-tri/nhap-de" className="text-[14px] text-brand font-bold">
        ← Nhập đề từ file
      </Link>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-extrabold text-brand-ink">{book.title}</h1>
          <p className="mt-1 text-[14px] text-body">
            <span className={`rounded-full px-2.5 py-0.5 font-bold ${statusTone(book.status)}`}>
              {BOOK_STATUS[book.status]}
            </span>
            {working && ' · tự cập nhật mỗi 3 giây'}
          </p>
        </div>
        <button
          type="button"
          onClick={publishClean}
          disabled={busyId !== null || clean === 0}
          className={primary}
        >
          <Icon name="check" /> Đăng tất cả đề đã sạch ({clean})
        </button>
      </div>

      {book.error && (
        <p className="mt-4 text-[14px] text-danger" role="alert">
          {book.error}
        </p>
      )}
      {msg && (
        <p
          className={`mt-4 text-[14px] ${msg.ok ? 'text-green-700' : 'text-danger'}`}
          role={msg.ok ? 'status' : 'alert'}
        >
          {msg.text}
        </p>
      )}

      <section className={`${card} mt-6 p-3 md:p-5`}>
        {drafts.length === 0 ? (
          <p className="text-[14px] text-body">
            {BUSY.has(book.status)
              ? 'Đang xếp file vào từng Test…'
              : custom
                ? 'Không tìm thấy trang đề nào.'
                : 'Không tìm thấy thư mục “Test N” nào.'}
          </p>
        ) : (
          <ul className="space-y-3">
            {drafts.map((d) => (
              <li
                key={d.id}
                className="flex flex-col gap-3 rounded-xl border border-gray-200 p-3 md:p-4 lg:flex-row lg:items-center"
              >
                <div className="min-w-0 flex-1 text-[14px]">
                  <p className="flex flex-wrap items-center gap-2">
                    <b className="text-[16px] text-brand-ink">{nameOf(d)}</b>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[13px] font-bold ${statusTone(d.status)}`}
                    >
                      {DRAFT_STATUS[d.status]}
                    </span>
                    {d.flag_count > 0 && (
                      <span className="rounded-full bg-tint-peach px-2.5 py-0.5 text-[13px] font-bold text-brand-ink">
                        {d.flag_count} chỗ cần xem
                      </span>
                    )}
                  </p>
                  {d.progress < 100 && (
                    <div className="mt-2 flex max-w-[320px] items-center gap-2">
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-brand-sky">
                        <div className="h-full bg-brand" style={{ width: `${d.progress}%` }} />
                      </div>
                      <span className="text-[12px] text-body">{d.progress}%</span>
                    </div>
                  )}
                  {d.error && <p className="mt-1.5 text-danger wrap-anywhere">{d.error}</p>}
                </div>
                <div className="flex flex-wrap gap-2 max-sm:[&_svg]:hidden">
                  {d.status === 'published' && d.exam_id != null && (
                    <Link href={`/lam-bai/${d.exam_id}`} className={rowBtn}>
                      <Icon name="eye" className="h-4 w-4" />
                      Xem đề
                    </Link>
                  )}
                  {(d.status === 'ready' || d.status === 'failed') && (
                    <Link
                      href={`/quan-tri/nhap-de/ban-nhap/${d.id}`}
                      className={d.flag_count > 0 ? primary : rowBtn}
                    >
                      <Icon name="eye" className="h-4 w-4" />
                      Duyệt
                    </Link>
                  )}
                  {d.status === 'ready' && (
                    <button
                      type="button"
                      onClick={() => act(d, 'publish')}
                      disabled={busyId !== null || d.flag_count > 0}
                      title={d.flag_count > 0 ? 'Còn chỗ cần xem: bấm Duyệt trước' : undefined}
                      className={primary}
                    >
                      Đăng
                    </button>
                  )}
                  {(d.status === 'ready' || d.status === 'failed') && (
                    <button
                      type="button"
                      onClick={() => retry(d)}
                      disabled={busyId !== null}
                      className={`${quiet} ml-auto lg:ml-3`}
                    >
                      <Icon name="refresh" className="h-4 w-4" />
                      Chạy lại
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {book.unrecognized.length > 0 && (
        <section className={`${card} mt-6 p-4 md:p-6`}>
          <h2 className="text-[16px] font-extrabold text-brand-ink">
            File chưa nhận ra ({book.unrecognized.length})
          </h2>
          <p className="text-[13px] text-body mt-1">
            Các file này không nằm trong thư mục “Test N” hoặc không đúng loại đề, audio, đáp án,
            transcript, lời giải. Hệ thống bỏ qua chúng.
          </p>
          <ul className="mt-3 list-disc pl-5 text-[14px] text-brand-ink">
            {book.unrecognized.map((p) => (
              <li key={p}>{p.normalize('NFC')}</li>
            ))}
          </ul>
        </section>
      )}

      {/* At the end of the page, far from "Đăng tất cả". */}
      <section className="mt-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-danger/20 bg-white p-4 md:p-6">
        <p className="text-[14px] text-body">
          Tải nhầm? Xóa cả mục này cùng các bản nháp chưa đăng. Đề đã đăng vẫn còn.
        </p>
        <button type="button" onClick={remove} disabled={busyId !== null} className={danger}>
          <Icon name="trash" className="h-4 w-4" /> Xóa mục này
        </button>
      </section>
      {dialog}
    </main>
  );
}
