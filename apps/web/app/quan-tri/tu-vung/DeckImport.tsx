'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { browserApi, errorText, type Schemas } from '@/lib/api';

type Deck = Schemas['DeckSummary'];
type Parsed = Schemas['ParseResult'];

const field =
  'h-10 rounded-md border border-gray-300 px-3 text-[14px] bg-white focus:outline-none focus:border-brand';
const COLUMNS = 'STT · Từ · Nghĩa · Họ của từ · Từ loại · Phiên âm · Ví dụ';

/** The teacher's word banks: list, import a new one, add words to one, delete an unused one. */
export function Decks() {
  const [decks, setDecks] = useState<Deck[] | null>(null);
  const [error, setError] = useState('');
  // null = no form open; 'new' = a new word bank; a deck = add words to it
  const [target, setTarget] = useState<'new' | Deck | null>(null);
  const [deleting, setDeleting] = useState<number | null>(null);

  const load = useCallback(
    () =>
      browserApi
        .GET('/v1/manage/vocab-sets')
        .then(({ data }) => setDecks(data ?? []))
        .catch(() => setError('Không tải được danh sách kho từ, vui lòng tải lại trang.')),
    [],
  );
  useEffect(() => {
    load();
  }, [load]);

  async function remove(id: number) {
    if (deleting !== id) return setDeleting(id); // first click asks, second click deletes
    setDeleting(null);
    const { error } = await browserApi.DELETE('/v1/manage/vocab-sets/{id}', {
      params: { path: { id } },
    });
    if (error) return setError(errorText(error));
    load();
  }

  const own = (decks ?? []).filter((d) => !d.public);

  return (
    <main className="mx-auto max-w-site px-4 py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-[26px] font-extrabold text-brand-ink">Kho từ vựng</h1>
        {target === null && (
          <button
            onClick={() => setTarget('new')}
            className="h-10 px-5 rounded-md bg-brand text-white font-bold text-[14px] hover:bg-brand-dark"
          >
            Nhập kho mới
          </button>
        )}
      </div>
      <p className="mt-2 text-[14px] text-body">
        Kho từ dùng cho lớp học. Học sinh chỉ thấy kho của lớp mình, kho không hiện ở trang Từ vựng
        công khai.
      </p>
      <p className="mt-3 rounded-lg bg-tint-cream px-4 py-3 text-[14px] text-brand-ink">
        <b>Lưu ý:</b> kho đang có lớp dùng thì không xoá được. Muốn xoá, cô hoặc trợ giảng vào{' '}
        <Link href="/quan-tri/lop" className="font-bold text-brand underline">
          Lớp học
        </Link>{' '}
        đổi các lớp đó sang kho khác (hoặc xoá lớp) trước.
      </p>
      {error && <p className="mt-4 text-[14px] font-bold text-red-600">{error}</p>}

      {target !== null && (
        <DeckImport
          deck={target === 'new' ? null : target}
          onDone={() => {
            setTarget(null);
            load();
          }}
        />
      )}

      <div className="mt-6 bg-white rounded-2xl divide-y divide-gray-100">
        {decks === null ? (
          <div className="h-32 animate-pulse" />
        ) : own.length === 0 ? (
          <p className="p-6 text-[14px] text-body">Chưa có kho từ nào. Bấm “Nhập kho mới”.</p>
        ) : (
          own.map((d) => (
            <div key={d.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div>
                <b className="text-brand-ink">{d.title}</b>
                <p className="text-[13px] text-body">
                  {d.word_count} từ · {d.class_count} lớp đang dùng
                </p>
              </div>
              <div className="flex gap-4 text-[13px] font-bold">
                <button onClick={() => setTarget(d)} className="text-brand">
                  Nhập thêm từ
                </button>
                <button
                  onClick={() => remove(d.id)}
                  onBlur={() => setDeleting(null)}
                  disabled={d.class_count > 0}
                  title={d.class_count > 0 ? 'Kho đang được lớp dùng' : undefined}
                  className="text-red-600 disabled:text-gray-400 disabled:cursor-not-allowed"
                >
                  {deleting === d.id ? 'Bấm lần nữa để xoá' : 'Xoá'}
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </main>
  );
}

/** Paste a table (or pick a .csv), preview what the server read, then save it as a new word bank or append it. */
export function DeckImport({ deck, onDone }: { deck: Deck | null; onDone: () => void }) {
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const [skipBad, setSkipBad] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function preview() {
    setBusy(true);
    setError('');
    const { data, error } = await browserApi.POST('/v1/manage/vocab-sets/parse', {
      body: { text },
    });
    setBusy(false);
    if (error) return setError(errorText(error));
    setParsed(data);
    setSkipBad(false);
  }

  async function save() {
    if (!parsed) return;
    setBusy(true);
    setError('');
    const { error } = deck
      ? await browserApi.POST('/v1/manage/vocab-sets/{id}/words', {
          params: { path: { id: deck.id } },
          body: { words: parsed.words },
        })
      : await browserApi.POST('/v1/manage/vocab-sets', { body: { title, words: parsed.words } });
    setBusy(false);
    if (error) return setError(errorText(error));
    onDone();
  }

  const canSave =
    !!parsed &&
    parsed.words.length > 0 &&
    (parsed.errors.length === 0 || skipBad) &&
    (deck !== null || title.trim() !== '');

  return (
    <section className="mt-6 bg-white rounded-2xl p-5 md:p-6">
      <h2 className="text-[18px] font-extrabold text-brand-ink">
        {deck ? `Nhập thêm từ vào “${deck.title}”` : 'Nhập kho từ mới'}
      </h2>
      {!deck && (
        <label className="mt-4 block text-[14px] font-bold text-brand-ink">
          Tên kho
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={200}
            placeholder="Ví dụ: 1200 từ vựng thông dụng"
            className={`${field} mt-1 w-full font-normal`}
          />
        </label>
      )}
      <p className="mt-4 text-[14px] text-body">
        Copy bảng trong Excel hoặc Google Sheets rồi dán vào ô dưới, hoặc chọn file .csv (UTF-8).
        Thứ tự cột: <b className="text-brand-ink">{COLUMNS}</b>. Thứ tự từ lấy theo thứ tự dòng.
      </p>
      <textarea
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setParsed(null);
        }}
        rows={8}
        placeholder={
          '1\tgovernment\tchính phủ\t\tn.\t/ˈɡʌvənmənt/\tShe has resigned from the Government.'
        }
        className="mt-3 w-full rounded-md border border-gray-300 p-3 font-mono text-[13px] focus:outline-none focus:border-brand"
      />
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <label className="h-10 px-4 inline-flex items-center rounded-md border border-brand text-brand text-[14px] font-bold cursor-pointer hover:bg-brand-soft">
          Chọn file .csv
          <input
            type="file"
            accept=".csv,text/csv"
            className="sr-only"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              setText(await file.text());
              setParsed(null);
            }}
          />
        </label>
        <button
          onClick={preview}
          disabled={busy || text.trim() === ''}
          className="h-10 px-5 rounded-md bg-brand text-white font-bold text-[14px] hover:bg-brand-dark disabled:opacity-50"
        >
          Xem trước
        </button>
        <button onClick={onDone} className="h-10 px-4 text-[14px] font-bold text-body">
          Huỷ
        </button>
      </div>
      {error && <p className="mt-3 text-[14px] font-bold text-red-600">{error}</p>}

      {parsed && (
        <div className="mt-5">
          <p className="text-[14px] font-bold text-brand-ink">
            Đọc được {parsed.words.length} từ
            {parsed.errors.length > 0 && `, ${parsed.errors.length} dòng lỗi`}.
          </p>
          {parsed.errors.length > 0 && (
            <ul className="mt-2 max-h-40 overflow-auto rounded-md bg-tint-peach p-3 text-[13px] text-brand-ink">
              {parsed.errors.map((e) => (
                <li key={e.row}>
                  Dòng {e.row}: {e.message}
                </li>
              ))}
            </ul>
          )}
          {parsed.words.length > 0 && (
            <div className="mt-3 max-h-[420px] overflow-auto rounded-md border border-gray-200">
              <table className="w-full text-left text-[13px]">
                <thead className="sticky top-0 bg-brand-soft text-brand-ink">
                  <tr>
                    {['#', 'Từ', 'Nghĩa', 'Từ loại', 'Phiên âm'].map((h) => (
                      <th key={h} className="px-3 py-2 font-bold">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {parsed.words.map((w, i) => (
                    <tr key={i}>
                      <td className="px-3 py-1.5 text-body">{(deck?.word_count ?? 0) + i + 1}</td>
                      <td className="px-3 py-1.5 font-bold text-brand-ink">{w.word}</td>
                      <td className="px-3 py-1.5">{w.meaning}</td>
                      <td className="px-3 py-1.5">{w.part_of_speech}</td>
                      <td className="px-3 py-1.5">{w.ipa}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {parsed.errors.length > 0 && parsed.words.length > 0 && (
            <label className="mt-3 flex items-center gap-2 text-[14px] text-brand-ink">
              <input
                type="checkbox"
                checked={skipBad}
                onChange={(e) => setSkipBad(e.target.checked)}
              />
              Bỏ qua các dòng lỗi
            </label>
          )}
          <button
            onClick={save}
            disabled={busy || !canSave}
            className="mt-4 h-10 px-5 rounded-md bg-brand text-white font-bold text-[14px] hover:bg-brand-dark disabled:opacity-50"
          >
            {deck ? `Thêm ${parsed.words.length} từ` : `Lưu kho (${parsed.words.length} từ)`}
          </button>
        </div>
      )}
    </section>
  );
}
