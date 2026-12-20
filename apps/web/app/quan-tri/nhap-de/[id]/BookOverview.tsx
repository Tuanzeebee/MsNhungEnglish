'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { errorMessage } from '@msnhung/api-client';
import { browserApi, type Schemas } from '@/lib/api';
import { BOOK_STATUS, BUSY, DRAFT_STATUS } from '../status';

type Book = Schemas['ImportBook'];
type DraftRow = Schemas['ImportDraftSummary'];

const btn = 'h-8 px-3 rounded-md text-[13px] font-bold disabled:opacity-50';

export function BookOverview({ id }: { id: number }) {
  const router = useRouter();
  const [deleting, setDeleting] = useState(false); // asked once, waiting for the second click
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

  async function remove() {
    if (!deleting) return setDeleting(true); // first click asks, second click deletes
    setDeleting(false);
    setBusyId(-1);
    setMsg(null);
    const { error } = await browserApi.DELETE('/v1/imports/{id}', { params: { path: { id } } });
    if (!error) return router.push('/quan-tri/nhap-de');
    setBusyId(null);
    setMsg({ ok: false, text: errorMessage(error) });
  }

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
          <p className="text-[14px] text-body">
            {BOOK_STATUS[book.status]}
            {working && ' · tự cập nhật mỗi 3 giây'}
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={remove}
            onBlur={() => setDeleting(false)}
            disabled={busyId !== null}
            className="h-10 px-5 rounded-md border border-red-600 bg-white text-red-600 font-bold text-[14px] disabled:opacity-50"
          >
            {deleting ? 'Bấm lần nữa để xóa' : 'Xóa sách này'}
          </button>
          <button
            type="button"
            onClick={publishClean}
            disabled={busyId !== null || clean === 0}
            className="h-10 px-5 rounded-md bg-brand text-white font-bold text-[14px] disabled:opacity-50"
          >
            Đăng tất cả đề đã sạch ({clean})
          </button>
        </div>
      </div>
      {deleting && (
        <p className="mt-3 text-[14px] text-body" role="status">
          Xóa là mất cả sách và các bản nháp chưa đăng, không lấy lại được. Đề đã đăng vẫn còn.
        </p>
      )}

      {book.error && (
        <p className="mt-4 text-[14px] text-red-600" role="alert">
          {book.error}
        </p>
      )}
      {msg && (
        <p
          className={`mt-4 text-[14px] ${msg.ok ? 'text-green-700' : 'text-red-600'}`}
          role={msg.ok ? 'status' : 'alert'}
        >
          {msg.text}
        </p>
      )}

      <section className="relative mt-6 bg-white rounded-2xl p-4 sm:p-6 overflow-x-auto">
        {drafts.length === 0 ? (
          <p className="text-[14px] text-body">
            {BUSY.has(book.status)
              ? 'Đang xếp file vào từng Test…'
              : custom
                ? 'Không tìm thấy trang đề nào.'
                : 'Không tìm thấy thư mục “Test N” nào.'}
          </p>
        ) : (
          <table className="w-full min-w-[640px] text-[14px]">
            <thead>
              <tr className="text-left text-body border-b border-gray-200">
                <th className="py-2 pr-3 font-bold">{custom ? 'Đề' : 'Test'}</th>
                <th className="py-2 pr-3 font-bold">Trạng thái</th>
                <th className="py-2 pr-3 font-bold">Tiến độ</th>
                <th className="py-2 pr-3 font-bold">Cần xem</th>
                <th className="py-2 pr-3 font-bold">Lỗi</th>
                <th className="py-2 font-bold sr-only">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {drafts.map((d) => (
                <tr key={d.id} className="border-b border-gray-100 align-top">
                  <td className="py-3 pr-3 font-bold text-brand-ink">{nameOf(d)}</td>
                  <td className="py-3 pr-3">{DRAFT_STATUS[d.status]}</td>
                  <td className="py-3 pr-3 w-[140px]">
                    <div className="h-2 rounded-full bg-brand-sky overflow-hidden">
                      <div className="h-full bg-brand" style={{ width: `${d.progress}%` }} />
                    </div>
                    <span className="text-[12px] text-body">{d.progress}%</span>
                  </td>
                  <td className="py-3 pr-3">
                    {d.flag_count > 0 ? (
                      <span className="font-bold text-amber-600">{d.flag_count} chỗ</span>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="py-3 pr-3 text-red-600 max-w-[260px]">{d.error ?? ''}</td>
                  <td className="py-3">
                    <div className="flex flex-wrap justify-end gap-2">
                      {d.status === 'published' && d.exam_id != null && (
                        <Link
                          href={`/lam-bai/${d.exam_id}`}
                          className={`${btn} inline-flex items-center bg-brand-soft text-brand`}
                        >
                          Xem đề
                        </Link>
                      )}
                      {(d.status === 'ready' || d.status === 'failed') && (
                        <Link
                          href={`/quan-tri/nhap-de/ban-nhap/${d.id}`}
                          className={`${btn} inline-flex items-center ${d.flag_count > 0 ? 'bg-brand text-white' : 'bg-brand-soft text-brand'}`}
                        >
                          Duyệt
                        </Link>
                      )}
                      {d.status === 'ready' && (
                        <button
                          type="button"
                          onClick={() => act(d, 'publish')}
                          disabled={busyId !== null || d.flag_count > 0}
                          title={d.flag_count > 0 ? 'Còn chỗ cần xem: bấm Duyệt trước' : undefined}
                          className={`${btn} bg-brand text-white`}
                        >
                          Đăng
                        </button>
                      )}
                      {(d.status === 'ready' || d.status === 'failed') && (
                        <button
                          type="button"
                          onClick={() => act(d, 'retry')}
                          disabled={busyId !== null}
                          className={`${btn} border border-gray-300 text-brand-ink`}
                        >
                          Chạy lại
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {book.unrecognized.length > 0 && (
        <section className="mt-6 bg-white rounded-2xl p-6">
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
    </main>
  );
}
