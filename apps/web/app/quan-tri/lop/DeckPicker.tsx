'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { LevelBadge, LevelFilter } from '@/components/LevelFilter';
import { Modal } from '@/components/Modal';
import { browserApi, errorText, type Schemas } from '@/lib/api';
import type { Level } from '@/lib/levels';
import { outline, primary, quiet } from '../ui';

type Deck = Schemas['DeckSummary'];
type ClassSummary = Schemas['ClassSummary'];

/** Tick the word banks of a class. `value` keeps the order they were ticked in: the class lists them that way. */
export function DeckPicker({
  value,
  onChange,
  hide = [],
}: {
  value: number[];
  onChange: (ids: number[]) => void;
  hide?: number[]; // already in the class
}) {
  const [decks, setDecks] = useState<Deck[] | null>(null);
  const [level, setLevel] = useState<Level>('');
  const [error, setError] = useState('');

  useEffect(() => {
    browserApi
      .GET('/v1/manage/vocab-sets')
      .then(({ data, error }) => (data ? setDecks(data) : setError(errorText(error))))
      .catch(() => setError('Không tải được danh sách kho từ, vui lòng thử lại.'));
  }, []);

  if (error)
    return (
      <p role="alert" className="text-[14px] font-bold text-danger">
        {error}
      </p>
    );
  if (!decks) return <div className="h-32 rounded-xl bg-brand-soft animate-pulse" />;

  const all = decks.filter((d) => !hide.includes(d.id));
  if (!all.length)
    return (
      <p className="text-[14px] text-body">
        {decks.length ? 'Lớp đã có hết các kho từ.' : 'Chưa có kho từ nào.'}{' '}
        <Link href="/quan-tri/tu-vung/moi" className="font-bold text-brand underline">
          Tạo kho mới
        </Link>
      </p>
    );

  const shown = all.filter((d) => !level || d.level === level);
  const left = shown.filter((d) => !value.includes(d.id));
  const toggle = (id: number) =>
    onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);

  return (
    <div className="grid gap-3">
      <LevelFilter items={all} value={level} onChange={setLevel} />
      <ul className="max-h-64 divide-y divide-gray-100 overflow-auto rounded-lg border border-gray-200">
        {shown.map((d) => (
          <li key={d.id}>
            <label className="flex min-h-12 cursor-pointer items-center gap-3 px-3 py-2 hover:bg-brand-soft">
              <input
                type="checkbox"
                checked={value.includes(d.id)}
                onChange={() => toggle(d.id)}
                className="h-6 w-6 shrink-0 accent-brand"
              />
              <span className="min-w-0 flex-1 text-[15px] text-brand-ink wrap-anywhere">
                {d.title} <LevelBadge level={d.level} />
              </span>
              <span className="shrink-0 text-[13px] text-body">{d.word_count} từ</span>
            </label>
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={() =>
          onChange(
            left.length
              ? [...value, ...left.map((d) => d.id)]
              : value.filter((id) => !shown.some((d) => d.id === id)),
          )
        }
        className={`${outline} justify-self-start`}
      >
        {left.length ? 'Chọn' : 'Bỏ chọn'} tất cả {level && `kho ${level} `}({shown.length})
      </button>
    </div>
  );
}

/** Adds banks to a class from its page, e.g. right before teaching a new topic. */
export function AddDecks({
  cls,
  onClose,
}: {
  cls: ClassSummary;
  onClose: (saved: boolean) => void;
}) {
  const [picked, setPicked] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const has = cls.vocab_sets.map((d) => d.id);

  async function save() {
    setBusy(true);
    const failed = await changeDecks(cls.id, { add: picked });
    if (!failed) return onClose(true);
    setError(failed);
    setBusy(false);
  }

  return (
    <Modal title="Thêm kho từ cho lớp" onClose={() => onClose(false)} locked={busy}>
      <p className="mt-2 mb-4 text-[14px] text-body">
        Học sinh trong lớp thấy và học được ngay sau khi cô bấm Thêm.
      </p>
      <DeckPicker value={picked} onChange={setPicked} hide={has} />
      {error && (
        <p role="alert" className="mt-3 text-[14px] font-bold text-danger">
          {error}
        </p>
      )}
      <div className="mt-5 flex justify-end gap-2">
        <button type="button" disabled={busy} onClick={() => onClose(false)} className={quiet}>
          Hủy
        </button>
        <button type="button" disabled={busy || !picked.length} onClick={save} className={primary}>
          {busy ? 'Đang lưu…' : `Thêm${picked.length ? ` ${picked.length} kho` : ''}`}
        </button>
      </div>
    </Modal>
  );
}

/** Adds and removes banks of a class; returns what went wrong, or nothing. The change goes on the list as it is now:
 *  this page may have been open since before a bank was added on another device, and that one keeps its mark. */
export async function changeDecks(
  classId: number,
  { add = [], remove = [] }: { add?: number[]; remove?: number[] },
): Promise<string | undefined> {
  const params = { path: { id: classId } };
  try {
    const now = await browserApi.GET('/v1/manage/classes/{id}', { params });
    if (!now.data) return errorText(now.error);
    const { name, batch_size, vocab_sets } = now.data;
    const kept = vocab_sets.map((d) => d.id).filter((id) => !remove.includes(id));
    const { error } = await browserApi.PUT('/v1/manage/classes/{id}', {
      params,
      body: {
        name,
        batch_size,
        vocab_set_ids: [...kept, ...add.filter((id) => !kept.includes(id))],
      },
    });
    return error && errorText(error);
  } catch {
    return 'Không lưu được, vui lòng kiểm tra mạng rồi thử lại.';
  }
}
