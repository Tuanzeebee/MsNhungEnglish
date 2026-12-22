'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Modal } from '@/components/Modal';
import { browserApi, errorText, type Schemas } from '@/lib/api';
import { field, primary } from '../lop/styles';

type Page = Schemas['StudentPage'];
type ClassSummary = Schemas['ClassSummary'];
type Result = Schemas['BulkMembersResult'];

const MAX = 1000; // the API's limit for one bulk add
const outline =
  'h-10 px-4 rounded-md border border-brand text-brand text-[14px] font-bold hover:bg-brand-soft disabled:opacity-40';

/** Every student account, to find those without a class and put many in one at once. */
export function StudentList() {
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState(''); // '' = everyone, 'none' = without a class, else a class id
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Page | null>(null);
  const [classes, setClasses] = useState<ClassSummary[]>([]);
  const [picked, setPicked] = useState<ReadonlySet<number>>(new Set()); // kept while paging and filtering
  const [target, setTarget] = useState('');
  const [pasting, setPasting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const latest = useRef(0); // a slow answer for an older query must not replace a newer one

  const load = useCallback(() => {
    const n = ++latest.current;
    return browserApi
      .GET('/v1/manage/students', {
        params: { query: { q: q || undefined, class: filter || undefined, page } },
      })
      .then(({ data: d, error: err }) => {
        if (n !== latest.current) return;
        if (d) setData(d);
        setError(err ? errorText(err) : '');
      })
      .catch(
        () => n === latest.current && setError('Không tải được danh sách, vui lòng tải lại trang.'),
      );
  }, [q, filter, page]);
  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);
  useEffect(() => {
    browserApi
      .GET('/v1/manage/classes')
      .then(({ data: d }) => setClasses(d ?? []))
      .catch(() => {});
  }, []);

  const items = data?.items ?? [];
  const pages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1;
  const allPicked = items.length > 0 && items.every((s) => picked.has(s.id));

  function toggle(ids: number[], on: boolean) {
    const next = new Set(picked);
    ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
    setPicked(next);
  }

  async function addPicked() {
    setBusy(true);
    setMessage('');
    setError('');
    const { data: r, error: err } = await browserApi.POST('/v1/manage/classes/{id}/members', {
      params: { path: { id: Number(target) } },
      body: { user_ids: [...picked] },
    });
    setBusy(false);
    if (err) return setError(errorText(err));
    setMessage(resultText(r, classes.find((c) => c.id === Number(target))?.name ?? ''));
    setPicked(new Set());
    setPage(1); // the "without a class" list just got shorter
    load();
  }

  return (
    <main className="mx-auto max-w-site px-4 py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-[26px] font-extrabold text-brand-ink">Học sinh</h1>
        <button onClick={() => setPasting(true)} className={outline}>
          Thêm bằng danh sách email
        </button>
      </div>
      <p className="mt-2 text-[14px] text-body">
        Tích chọn nhiều bạn rồi thêm vào lớp một lần. Để học sinh tự vào, cô mở lớp và gửi link mã
        lớp.
      </p>

      <div className="mt-5 flex flex-wrap gap-3">
        <input
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
          placeholder="Tìm theo tên hoặc email"
          aria-label="Tìm học sinh"
          className={`${field} min-w-0 flex-1 basis-56`}
        />
        <select
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value);
            setPage(1);
          }}
          aria-label="Lọc theo lớp"
          className={`${field} max-w-full`}
        >
          <option value="">Tất cả học sinh</option>
          <option value="none">Chưa có lớp</option>
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>

      {message && (
        <p
          role="status"
          className="mt-4 rounded-lg bg-tint-mint px-4 py-3 text-[14px] font-bold text-brand-ink"
        >
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-4 text-[14px] font-bold text-red-600">
          {error}
        </p>
      )}

      {picked.size > 0 && (
        <div className="sticky top-14 md:top-0 z-10 mt-4 flex flex-wrap items-center gap-3 rounded-2xl bg-brand-sky p-3">
          <b className="text-[14px] text-brand-ink">Đã chọn {picked.size} bạn</b>
          <select
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            aria-label="Lớp muốn thêm vào"
            className={`${field} min-w-0 flex-1 basis-40`}
          >
            <option value="">Chọn lớp</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <button
            onClick={addPicked}
            disabled={!target || busy || picked.size > MAX}
            className={primary}
          >
            Thêm vào lớp
          </button>
          <button
            onClick={() => setPicked(new Set())}
            className="text-[14px] font-bold text-brand-ink"
          >
            Bỏ chọn
          </button>
          {picked.size > MAX && (
            <p className="w-full text-[13px] font-bold text-red-600">
              Mỗi lần thêm tối đa {MAX} bạn.
            </p>
          )}
        </div>
      )}

      <div className="mt-4 rounded-2xl bg-white">
        {data === null ? (
          <div className="h-64 animate-pulse" />
        ) : items.length === 0 ? (
          <p className="p-6 text-[14px] text-body">Không có học sinh nào khớp.</p>
        ) : (
          <>
            <label className="flex items-center gap-3 border-b border-gray-100 p-4 text-[14px] font-bold text-brand-ink">
              <input
                type="checkbox"
                className="h-5 w-5"
                checked={allPicked}
                onChange={(e) =>
                  toggle(
                    items.map((s) => s.id),
                    e.target.checked,
                  )
                }
              />
              Chọn cả trang này ({items.length} trong {data.total} bạn)
            </label>
            <ul className="divide-y divide-gray-100">
              {items.map((s) => (
                <li key={s.id}>
                  <label className="flex cursor-pointer items-center gap-3 px-4 py-3 hover:bg-brand-soft">
                    <input
                      type="checkbox"
                      className="h-5 w-5 shrink-0"
                      checked={picked.has(s.id)}
                      onChange={(e) => toggle([s.id], e.target.checked)}
                    />
                    <span className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-4">
                      <span className="block min-w-0 sm:flex-1">
                        <b className="block truncate text-[14px] text-brand-ink">{s.name}</b>
                        <span className="block truncate text-[12px] text-body">{s.email}</span>
                      </span>
                      <span className="mt-1 flex flex-wrap gap-1 sm:mt-0 sm:max-w-[50%] sm:justify-end">
                        {s.classes.length === 0 ? (
                          <span className="rounded-full bg-tint-cream px-2 py-0.5 text-[12px] font-bold text-brand-ink">
                            Chưa có lớp
                          </span>
                        ) : (
                          s.classes.map((c) => (
                            <span
                              key={c.id}
                              className="max-w-full truncate rounded-full bg-tint-blue px-2 py-0.5 text-[12px] font-bold text-brand-ink"
                            >
                              {c.name}
                            </span>
                          ))
                        )}
                      </span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      {pages > 1 && (
        <div className="mt-4 flex items-center justify-center gap-4 text-[14px] font-bold text-brand-ink">
          <button disabled={page <= 1} onClick={() => setPage(page - 1)} className={outline}>
            Trang trước
          </button>
          {page} / {pages}
          <button disabled={page >= pages} onClick={() => setPage(page + 1)} className={outline}>
            Trang sau
          </button>
        </div>
      )}

      {pasting && (
        <PasteEmails classes={classes} onClose={() => setPasting(false)} onAdded={load} />
      )}
    </main>
  );
}

const resultText = (r: Result, className: string) =>
  `Đã thêm ${r.added} bạn vào “${className}”.` +
  (r.already ? ` ${r.already} bạn đã ở trong lớp từ trước.` : '');

/** Paste emails (or whole rows copied from Excel) and add those accounts to a class. */
function PasteEmails({
  classes,
  onClose,
  onAdded,
}: {
  classes: ClassSummary[];
  onClose: () => void;
  onAdded: () => void;
}) {
  const [text, setText] = useState('');
  const [target, setTarget] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Names and phone numbers in the pasted rows are skipped: only the words with an @ count.
  const emails = [
    ...new Set((text.match(/[^\s,;<>"'()]+@[^\s,;<>"'()]+/g) ?? []).map((e) => e.toLowerCase())),
  ];

  async function add() {
    setBusy(true);
    setError('');
    setResult(null);
    const { data, error: err } = await browserApi.POST('/v1/manage/classes/{id}/members', {
      params: { path: { id: Number(target) } },
      body: { emails },
    });
    setBusy(false);
    if (err) return setError(errorText(err));
    setResult(data);
    onAdded();
  }

  return (
    <Modal title="Thêm bằng danh sách email" onClose={onClose}>
      <p className="mt-2 text-[14px] text-body">
        Copy cột email trong Excel rồi dán vào đây. Chỉ thêm được bạn đã có tài khoản.
      </p>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={7}
        aria-label="Danh sách email"
        placeholder={'ban1@gmail.com\nban2@gmail.com'}
        className="mt-3 w-full rounded-md border border-gray-300 p-3 text-[14px] focus:outline-none focus:border-brand"
      />
      <p
        className={`text-[13px] font-bold ${emails.length > MAX ? 'text-red-600' : 'text-brand-ink'}`}
      >
        Tìm thấy {emails.length} email
        {emails.length > MAX && `, mỗi lần tối đa ${MAX}`}
      </p>
      <select
        value={target}
        onChange={(e) => {
          setTarget(e.target.value);
          setResult(null);
        }}
        aria-label="Lớp muốn thêm vào"
        className={`${field} mt-3 w-full`}
      >
        <option value="">Chọn lớp</option>
        {classes.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      {error && (
        <p role="alert" className="mt-3 text-[14px] font-bold text-red-600">
          {error}
        </p>
      )}
      {result && (
        <div role="status" className="mt-3 rounded-lg bg-brand-soft p-3 text-[14px] text-brand-ink">
          <b>{resultText(result, classes.find((c) => c.id === Number(target))?.name ?? '')}</b>
          {result.not_found.length > 0 && (
            <>
              <p className="mt-2">
                {result.not_found.length} email chưa có tài khoản học sinh. Cô gửi link mã lớp để
                các bạn đăng ký và tự vào:
              </p>
              <p className="mt-1 max-h-32 overflow-auto whitespace-pre-line wrap-anywhere">
                {result.not_found.join('\n')}
              </p>
            </>
          )}
        </div>
      )}
      <div className="mt-5 flex flex-wrap gap-3">
        <button
          onClick={add}
          disabled={busy || !target || emails.length === 0 || emails.length > MAX}
          className={primary}
        >
          Thêm vào lớp
        </button>
        <button onClick={onClose} className="h-10 px-4 text-[14px] font-bold text-body">
          Đóng
        </button>
      </div>
    </Modal>
  );
}
