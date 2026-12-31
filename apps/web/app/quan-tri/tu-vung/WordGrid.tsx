'use client';

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react';
import { Icon } from '@/components/Icon';
import { field, outline, quiet, useConfirm } from '../ui';
import {
  appendRows,
  badKeys,
  blankRows,
  FIELDS,
  isBlank,
  matchKeys,
  problems,
  setCell,
  type FieldKey,
  type Row,
  type Saved,
} from './rows';
import { readCsv, readTable, type Table } from './table-file';

const PAGE = 50; // rows on screen at a time: a bank has up to 5000

const WIDTH: Record<FieldKey, string> = {
  word: 'w-[150px]',
  meaning: 'w-[180px]',
  family: 'w-[140px]',
  part_of_speech: 'w-[84px]',
  ipa: 'w-[140px]',
  example: '',
};

/** The table every way of entering words ends in: typed, pasted, from a file, or a bank being edited. */
export function WordGrid({
  rows,
  setRows,
  note,
  saved,
  classCount = 0,
  reading,
  setReading,
  tools,
}: {
  rows: Row[];
  setRows: Dispatch<SetStateAction<Row[]>>;
  note: string;
  saved?: Saved[]; // the bank as stored: what differs is tinted
  classCount?: number;
  reading: boolean; // a file or a paste is on its way: the page must not save yet, its rows would be lost
  setReading: (reading: boolean) => void;
  tools?: ReactNode; // next to the .csv button
}) {
  const uid = useId();
  const { ask, dialog } = useConfirm();
  const [query, setQuery] = useState('');
  const [onlyBad, setOnlyBad] = useState(false);
  // The rows a filter found when it was set. Not computed again while typing: the row being corrected would vanish.
  const [found, setFound] = useState<Set<number> | null>(null);
  const [page, setPage] = useState(0);
  const [warnings, setWarnings] = useState<string[]>([]);

  const latest = useRef(rows);
  useEffect(() => {
    latest.current = rows;
  }, [rows]);

  const bad = useMemo(() => badKeys(rows), [rows]);
  const stored = useMemo(() => new Map(saved?.map((w) => [w.id, w])), [saved]);

  const shown = rows
    .map((row, i) => ({ row, n: i + 1 }))
    .filter(({ row }) => !found || found.has(row.key));
  const pages = Math.max(1, Math.ceil(shown.length / PAGE));
  const at = Math.min(page, pages - 1);
  const visible = shown.slice(at * PAGE, (at + 1) * PAGE);

  function filter(text: string, badOnly: boolean) {
    setQuery(text);
    setOnlyBad(badOnly);
    setPage(0);
    if (!text.trim() && !badOnly) return setFound(null);
    const hits = matchKeys(rows, text);
    setFound(badOnly ? new Set([...bad].filter((k) => hits.has(k))) : hits);
  }

  /** Shows the page of row number `index`, unfiltered: new rows must not land out of sight. */
  function reveal(index: number) {
    setQuery('');
    setOnlyBad(false);
    setFound(null);
    setPage(Math.floor(index / PAGE));
  }

  function addBlank(n: number) {
    setRows((r) => [...r, ...blankRows(n)]);
    reveal(rows.length + n - 1);
  }

  async function add(read: Promise<Table>) {
    setReading(true);
    setWarnings([]);
    try {
      const { words, warnings } = await read;
      if (words.length > 0) {
        reveal(latest.current.findLastIndex((r) => !isBlank(r)) + 1);
        setRows((r) => appendRows(r, words));
      }
      setWarnings(
        words.length + warnings.length > 0 ? warnings : ['Không đọc được từ nào, cô xem lại bảng.'],
      );
    } catch (e) {
      setWarnings([(e as Error).message]);
    }
    setReading(false);
  }

  function paste(e: ClipboardEvent) {
    const text = e.clipboardData.getData('text/plain');
    if (!text.includes('\t')) return; // one cell: an ordinary paste
    e.preventDefault();
    add(readTable(text));
  }

  const edit = (key: number, name: FieldKey, value: string) =>
    setRows((list) => list.map((r) => (r.key === key ? setCell(r, name, value) : r)));

  function remove(row: Row) {
    const drop = () => setRows((list) => list.filter((r) => r.key !== row.key));
    if (isBlank(row)) return drop();
    const word = (row.id === undefined ? row.word : stored.get(row.id)?.word)?.trim();
    if (row.id === undefined)
      return ask({
        title: 'Xóa dòng này?',
        body: word ? <>Dòng “{word}” chưa lưu sẽ mất.</> : 'Dòng này chưa lưu, xóa là mất.',
        action: 'Xóa dòng',
        run: drop,
      });
    ask({
      title: `Xóa từ “${word}”?`,
      body: (
        <>
          <ul className="list-disc space-y-1 pl-5">
            <li>Các từ phía sau được đánh số lại.</li>
            {classCount > 0 && (
              <li>
                {classCount} lớp đang dùng kho này: lớp nào đã học qua từ này thì mốc tự lùi theo.
              </li>
            )}
            <li>
              Học sinh đã đánh dấu “Đã nhớ” từ này sẽ mất dấu và phần điểm kinh nghiệm (XP) của từ.
            </li>
          </ul>
          <p className="mt-3 font-bold text-brand-ink">
            Từ chỉ bị xóa hẳn khi cô bấm Lưu thay đổi.
          </p>
        </>
      ),
      action: 'Xóa từ',
      run: drop,
    });
  }

  function tint(row: Row, name: FieldKey, problem?: string) {
    if (problem) return 'bg-danger/10';
    if (row.ai?.includes(name)) return 'bg-tint-peach pr-8';
    if (!saved) return '';
    const old = row.id === undefined ? '' : stored.get(row.id)?.[name];
    return row[name].trim() !== (old ?? '') ? 'bg-tint-mint' : '';
  }

  const first = shown.length === 0 ? 0 : at * PAGE + 1;

  return (
    <div>
      <div className="space-y-3 p-4 md:p-5">
        <p className="rounded-lg bg-tint-cream px-4 py-3 text-[14px] font-bold text-brand-ink">
          {note}
        </p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <label
            className={`${outline} cursor-pointer has-[:focus-visible]:outline-2 has-[:disabled]:opacity-50`}
          >
            <Icon name="upload" className="h-4 w-4" />
            {reading ? 'Đang đọc…' : 'Thêm từ file .csv'}
            <input
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              disabled={reading}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = ''; // so the same file can be picked again after a correction
                if (file) add(readCsv(file));
              }}
            />
          </label>
          {tools}
          <p className="min-w-0 flex-1 basis-[260px] text-[13px] text-body">
            Chép bảng trong Excel hoặc Google Sheets rồi dán vào một ô bất kỳ cũng được. Thứ tự cột
            như bảng dưới, có hay không có cột STT đều được.
          </p>
        </div>
        {warnings.length > 0 && (
          <ul
            role="alert"
            className="max-h-40 overflow-auto rounded-lg bg-tint-peach px-4 py-3 text-[14px] text-brand-ink"
          >
            {warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="search"
            value={query}
            onChange={(e) => filter(e.target.value, onlyBad)}
            placeholder="Tìm từ hoặc nghĩa"
            aria-label="Tìm từ hoặc nghĩa"
            className={`${field} w-full text-brand-ink sm:w-[240px]`}
          />
          {(bad.size > 0 || onlyBad) && (
            <label className="flex min-h-11 items-center gap-2 text-[14px] font-bold text-danger">
              <input
                type="checkbox"
                checked={onlyBad}
                onChange={(e) => filter(query, e.target.checked)}
                className="h-4 w-4"
              />
              Chỉ hiện dòng cần sửa ({bad.size})
            </label>
          )}
          <div className="ml-auto flex items-center gap-2 text-[14px] text-body">
            <span aria-live="polite">
              Dòng {first}–{first === 0 ? 0 : first + visible.length - 1} / {shown.length}
            </span>
            <button
              type="button"
              onClick={() => setPage(at - 1)}
              disabled={at === 0}
              className={quiet}
            >
              Trước
            </button>
            <button
              type="button"
              onClick={() => setPage(at + 1)}
              disabled={at >= pages - 1}
              className={quiet}
            >
              Sau
            </button>
          </div>
        </div>
      </div>

      <div className="relative overflow-x-auto border-y border-gray-200" onPaste={paste}>
        <table className="w-full min-w-[1040px] table-fixed border-separate border-spacing-0 text-left text-[14px]">
          <thead className="text-[13px] text-brand-ink">
            <tr>
              <th
                scope="col"
                className="sticky left-0 z-10 w-[52px] bg-brand-soft px-2 py-2.5 text-right"
              >
                STT
              </th>
              {FIELDS.map(({ key, label }) => (
                <th
                  key={key}
                  scope="col"
                  className={`${WIDTH[key]} bg-brand-soft px-3 py-2.5 ${key === 'word' ? 'sticky left-[52px] z-10' : ''}`}
                >
                  {label}
                  {(key === 'word' || key === 'meaning') && (
                    <span className="text-danger" title="Bắt buộc">
                      {' '}
                      *
                    </span>
                  )}
                </th>
              ))}
              <th scope="col" className="w-[52px] bg-brand-soft">
                <span className="sr-only">Xóa</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {visible.map(({ row, n }) => {
              const wrong = problems(row);
              return (
                <tr key={row.key} className="align-top">
                  <td className="sticky left-0 z-10 border-t border-gray-100 bg-white px-2 pt-3 text-right text-body">
                    {n}
                  </td>
                  {FIELDS.map(({ key, label }) => {
                    const hint = `${uid}-${row.key}-${key}`;
                    const ai = row.ai?.includes(key);
                    return (
                      <td
                        key={key}
                        className={`border-l border-t border-gray-100 bg-white ${key === 'word' ? 'sticky left-[52px] z-10' : 'relative'}`}
                      >
                        <input
                          value={row[key]}
                          onChange={(e) => edit(row.key, key, e.target.value)}
                          aria-label={`${label}, dòng ${n}${ai ? ', AI viết' : ''}`}
                          aria-invalid={!!wrong[key]}
                          aria-describedby={wrong[key] ? hint : undefined}
                          title={row[key] || undefined}
                          className={`h-11 w-full px-3 text-brand-ink focus:outline-2 focus:-outline-offset-2 focus:outline-brand ${key === 'word' ? 'font-bold' : ''} ${tint(row, key, wrong[key])}`}
                        />
                        {ai && (
                          <span
                            aria-hidden
                            className="pointer-events-none absolute right-1.5 top-3 rounded bg-white/70 px-1 text-[11px] font-bold leading-5 text-brand-ink"
                          >
                            AI
                          </span>
                        )}
                        {wrong[key] && (
                          <p id={hint} className="px-3 pb-1 text-[12px] font-bold text-danger">
                            {wrong[key]}
                          </p>
                        )}
                      </td>
                    );
                  })}
                  <td className="border-l border-t border-gray-100 bg-white text-center">
                    <button
                      type="button"
                      onClick={() => remove(row)}
                      aria-label={`Xóa dòng ${n}`}
                      title="Xóa dòng này"
                      className="grid h-11 w-full place-items-center text-gray-500 hover:bg-danger/10 hover:text-danger focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-danger"
                    >
                      <Icon name="trash" className="h-5 w-5" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {visible.length === 0 && (
          <p className="p-6 text-[14px] text-body">
            {found ? 'Không có dòng nào khớp.' : 'Chưa có dòng nào.'}
          </p>
        )}
      </div>

      <div className="flex flex-wrap gap-3 p-4 md:px-5">
        <button type="button" onClick={() => addBlank(1)} className={outline}>
          <Icon name="plus" className="h-4 w-4" /> Thêm dòng
        </button>
        <button type="button" onClick={() => addBlank(10)} className={outline}>
          <Icon name="plus" className="h-4 w-4" /> Thêm 10 dòng
        </button>
      </div>
      {dialog}
    </div>
  );
}
