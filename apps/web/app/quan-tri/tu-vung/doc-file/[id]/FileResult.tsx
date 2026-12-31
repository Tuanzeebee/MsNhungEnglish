'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/Icon';
import { browserApi, errorText, type Schemas } from '@/lib/api';
import { card, danger, field, outline, primary, quiet, useConfirm } from '../../../ui';
import { badKeys, changesOf, isBlank, rowsOf, type Row } from '../../rows';
import { importStatus, isReading } from '../../table-file';
import { useUnsaved } from '../../useUnsaved';
import { WordGrid } from '../../WordGrid';

const NOTE =
  'Ô tô cam có chữ AI là do AI viết thêm hoặc đã sửa chính tả. Các ô khác AI chép từ file, đôi khi vẫn sai phiên âm. Cô đọc lại cả bảng trước khi lưu.';
const OFFLINE = 'Không kết nối được máy chủ, vui lòng thử lại.';
const LIST = '/quan-tri/tu-vung';
const NONE: Row[] = [];

/** A file the AI reads: its progress, then what it read, for the teacher to correct and save into a bank. */
export function FileResult({ id }: { id: number }) {
  const router = useRouter();
  const { ask, dialog } = useConfirm();
  const [item, setItem] = useState<Schemas['VocabImportDetail'] | null>(null);
  const [failed, setFailed] = useState(''); // could not open it
  const [read, setRead] = useState(NONE); // the rows as the AI left them
  const [rows, setRows] = useState(NONE);
  const [decks, setDecks] = useState<Schemas['DeckSummary'][]>([]);
  const [target, setTarget] = useState<number | null>(); // null = a new bank; undefined = as when the file was picked
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState('');

  const dirty = rows !== read;
  const discard = useCallback(() => setRows(read), [read]);
  useUnsaved(dirty, ask, discard);
  const isDirty = useRef(dirty);
  useEffect(() => {
    isDirty.current = dirty;
  }, [dirty]);

  const load = useCallback(async () => {
    try {
      const { data, error, response } = await browserApi.GET('/v1/manage/vocab-imports/{id}', {
        params: { path: { id } },
      });
      if (!data) {
        if (response.status !== 404) return setFailed(errorText(error)); // while it reads: the next look clears it
        setItem(null);
        return setFailed('Không tìm thấy file này. Có thể file đã được lưu vào kho hoặc đã bỏ.');
      }
      if (data.status === 'ready') {
        // Before the grid shows: without the banks the words would go into a new one.
        const banks = await browserApi.GET('/v1/manage/vocab-sets');
        if (!banks.data) return setFailed(errorText(banks.error));
        setDecks(banks.data.filter((d) => !d.public));
      }
      if (isDirty.current) return; // typed while this was on its way
      setFailed('');
      setItem(data);
      if (data.status !== 'ready') return;
      const words = rowsOf(data.words);
      setRead(words);
      setRows(words);
      setTitle((t) => t || data.file_name.replace(/\.\w+$/, '').slice(0, 200));
    } catch {
      setFailed(OFFLINE);
    }
  }, [id]);

  useEffect(() => {
    // Next runs effects again when the browser's Back returns here: what was typed must still be there.
    if (!isDirty.current) load();
  }, [load]);

  const waiting = !!item && isReading(item);
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [waiting, load]);

  /** Leaves for good: this page stays alive behind the next one and must not show its rows again. */
  function leave(href: string) {
    setItem(null);
    setRead(NONE);
    setRows(NONE);
    router.push(href);
  }

  const drop = () =>
    ask({
      title: waiting ? 'Hủy đọc file này?' : 'Bỏ kết quả đọc file này?',
      body: 'Chưa có từ nào được lưu vào kho. Muốn đọc lại thì cô phải tải file lên lần nữa.',
      action: waiting ? 'Hủy đọc' : 'Bỏ kết quả',
      run: async () => {
        const { error, response } = await browserApi.DELETE('/v1/manage/vocab-imports/{id}', {
          params: { path: { id } },
        });
        if (error && response.status !== 404) return errorText(error);
        leave(LIST);
      },
    });

  const deck = decks.find((d) => d.id === (target === undefined ? item?.set_id : target)); // undefined = a new bank

  async function save() {
    setBusy(true);
    setError('');
    const words = changesOf([], rows).add;
    try {
      const { data, error } = deck
        ? await browserApi.PUT('/v1/manage/vocab-sets/{id}/words', {
            params: { path: { id: deck.id } },
            body: { add: words, import_id: id },
          })
        : await browserApi.POST('/v1/manage/vocab-sets', { body: { title, words, import_id: id } });
      if (data) leave(`${LIST}/${data.id}`);
      else setError(errorText(error));
    } catch {
      setError(OFFLINE);
    }
    setBusy(false);
  }

  const back = (
    <Link href={LIST} className="text-[14px] font-bold text-brand hover:underline">
      ← Kho từ vựng
    </Link>
  );

  if (!item)
    return (
      <main className="mx-auto max-w-site px-4 py-8">
        {back}
        {failed ? (
          <div className={`${card} mt-5 p-6`}>
            <p role="alert" className="text-[15px] text-brand-ink">
              {failed}
            </p>
            <button type="button" onClick={load} className={`${quiet} mt-4`}>
              Tải lại
            </button>
          </div>
        ) : (
          <div className={`${card} mt-5 h-64 animate-pulse`} />
        )}
      </main>
    );

  const heading = (
    <>
      {back}
      <h1 className="mt-1 text-[26px] font-extrabold text-brand-ink wrap-anywhere">
        {item.file_name}
      </h1>
    </>
  );

  if (item.status !== 'ready') {
    const pct = item.total ? Math.round((item.done / item.total) * 100) : 0;
    return (
      <main className="mx-auto max-w-site px-4 py-8">
        {heading}
        <section className={`${card} mt-5 p-5 md:p-6`}>
          {waiting ? (
            <>
              <p role="status" className="text-[16px] font-bold text-brand-ink">
                {importStatus(item)}
              </p>
              <div
                role="progressbar"
                aria-label="Tiến độ đọc file"
                aria-valuenow={pct}
                aria-valuemin={0}
                aria-valuemax={100}
                className="mt-3 h-2 overflow-hidden rounded-full bg-brand-sky"
              >
                <div className="h-full bg-brand transition-all" style={{ width: `${pct}%` }} />
              </div>
              <p className="mt-3 text-[14px] text-body">
                Cô có thể rời trang này, kết quả vẫn còn.
              </p>
              {failed && <p className="mt-2 text-[14px] text-danger">{failed}</p>}
              <button type="button" onClick={drop} className={`${danger} mt-5`}>
                Hủy đọc
              </button>
            </>
          ) : (
            <>
              <p role="alert" className="text-[15px] font-bold text-danger">
                {importStatus(item)}
              </p>
              <div className="mt-5 flex flex-wrap gap-3">
                <Link href={`${LIST}/moi`} className={outline}>
                  Tạo kho mới
                </Link>
                <button type="button" onClick={drop} className={danger}>
                  Bỏ file này
                </button>
              </div>
            </>
          )}
        </section>
        {dialog}
      </main>
    );
  }

  const count = rows.filter((r) => !isBlank(r)).length;
  const bad = badKeys(rows).size;
  const missing =
    count === 0
      ? 'Chưa có từ nào.'
      : bad > 0
        ? `Còn ${bad} dòng cần sửa.`
        : !deck && title.trim() === ''
          ? 'Cô đặt tên kho để lưu.'
          : '';

  return (
    <main className="mx-auto max-w-site px-4 py-8">
      {heading}
      {item.notes.length > 0 && (
        <ul className="mt-4 space-y-1 rounded-lg bg-tint-cream px-4 py-3 text-[14px] text-brand-ink">
          {item.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
      <section className={`${card} mt-5`}>
        <fieldset disabled={busy} className="min-w-0">
          <div className="grid gap-4 px-4 pt-4 md:grid-cols-2 md:px-5 md:pt-5">
            <label className="block text-[14px] font-bold text-brand-ink">
              Lưu vào
              <select
                value={deck?.id ?? ''}
                onChange={(e) => setTarget(e.target.value ? Number(e.target.value) : null)}
                className={`${field} mt-1 w-full font-normal`}
              >
                <option value="">Tạo kho mới</option>
                {decks.map((d) => (
                  <option key={d.id} value={d.id}>
                    Thêm vào “{d.title}” ({d.word_count} từ)
                  </option>
                ))}
              </select>
            </label>
            {!deck && (
              <label className="block text-[14px] font-bold text-brand-ink">
                Tên kho
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={200}
                  className={`${field} mt-1 w-full font-normal`}
                />
              </label>
            )}
          </div>
          <WordGrid
            rows={rows}
            setRows={setRows}
            note={NOTE}
            reading={reading}
            setReading={setReading}
          />
        </fieldset>
        <div className="sticky bottom-0 z-20 flex flex-wrap items-center gap-3 rounded-b-2xl border-t border-gray-200 bg-white p-4 md:px-5">
          <div className="min-w-0 flex-1 basis-full text-[14px] sm:basis-0">
            {error ? (
              <p role="alert" className="font-bold text-danger">
                {error}
              </p>
            ) : (
              <p className="text-brand-ink">
                <b>{count} từ</b>
                {missing && <span className="text-body"> · {missing}</span>}
              </p>
            )}
          </div>
          <button type="button" onClick={drop} disabled={busy} className={danger}>
            Bỏ kết quả
          </button>
          <button
            type="button"
            onClick={save}
            disabled={busy || reading || missing !== ''}
            className={primary}
          >
            <Icon name="save" /> {busy ? 'Đang lưu…' : `Lưu ${count} từ`}
          </button>
        </div>
      </section>
      {dialog}
    </main>
  );
}
