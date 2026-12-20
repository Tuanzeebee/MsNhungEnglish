'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { browserApi, errorText, type Schemas } from '@/lib/api';

type ClassSummary = Schemas['ClassSummary'];
type Deck = Schemas['DeckSummary'];

export const field =
  'h-10 rounded-md border border-gray-300 px-3 text-[14px] bg-white focus:outline-none focus:border-brand';
export const primary =
  'h-10 px-5 rounded-md bg-brand text-white font-bold text-[14px] hover:bg-brand-dark disabled:opacity-50';

/** The teacher's classes and the form that creates one. */
export function ClassList() {
  const [classes, setClasses] = useState<ClassSummary[] | null>(null);
  const [decks, setDecks] = useState<Deck[]>([]);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(
    () =>
      browserApi
        .GET('/v1/manage/classes')
        .then(({ data }) => setClasses(data ?? []))
        .catch(() => setError('Không tải được danh sách lớp, vui lòng tải lại trang.')),
    [],
  );
  useEffect(() => {
    load();
    browserApi.GET('/v1/manage/vocab-sets').then(({ data }) => setDecks(data ?? []));
  }, [load]);

  return (
    <main className="mx-auto max-w-site px-4 py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-[26px] font-extrabold text-brand-ink">Lớp học</h1>
        {!open && (
          <button onClick={() => setOpen(true)} className={primary}>
            Tạo lớp
          </button>
        )}
      </div>
      {error && <p className="mt-4 text-[14px] font-bold text-red-600">{error}</p>}
      {open && (
        <ClassForm
          decks={decks}
          onDone={() => {
            setOpen(false);
            load();
          }}
        />
      )}

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {classes === null ? (
          <div className="h-32 rounded-2xl bg-white/70 animate-pulse" />
        ) : classes.length === 0 ? (
          <p className="text-[14px] text-body">Chưa có lớp nào. Bấm “Tạo lớp”.</p>
        ) : (
          classes.map((c) => (
            <Link
              key={c.id}
              href={`/quan-tri/lop/${c.id}`}
              className="block rounded-2xl bg-white p-5 hover:ring-2 hover:ring-brand/40"
            >
              <b className="text-[17px] text-brand-ink">{c.name}</b>
              <p className="mt-1 text-[13px] text-body">{c.vocab_set_title}</p>
              <div className="mt-4 h-2 rounded-full bg-brand-sky overflow-hidden">
                <div
                  className="h-full bg-brand rounded-full"
                  style={{ width: `${c.word_count ? (c.progress / c.word_count) * 100 : 0}%` }}
                />
              </div>
              <p className="mt-2 text-[13px] font-bold text-brand-ink">
                Đã học tới từ {c.progress} / {c.word_count} · {c.member_count} học sinh
              </p>
            </Link>
          ))
        )}
      </div>
    </main>
  );
}

function ClassForm({ decks, onDone }: { decks: Deck[]; onDone: () => void }) {
  const [name, setName] = useState('');
  const [deckId, setDeckId] = useState(0);
  const [batch, setBatch] = useState(20);
  const [error, setError] = useState('');
  const own = decks.filter((d) => !d.public);

  async function create() {
    const { error } = await browserApi.POST('/v1/manage/classes', {
      body: { name, vocab_set_id: deckId, batch_size: batch },
    });
    if (error) return setError(errorText(error));
    onDone();
  }

  return (
    <section className="mt-6 bg-white rounded-2xl p-5 md:p-6 grid gap-4 md:grid-cols-[2fr_2fr_1fr_auto] md:items-end">
      <label className="text-[14px] font-bold text-brand-ink">
        Tên lớp
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={100}
          placeholder="Ví dụ: T2-T4-T6 18h"
          className={`${field} mt-1 w-full font-normal`}
        />
      </label>
      <label className="text-[14px] font-bold text-brand-ink">
        Kho từ
        <select
          value={deckId}
          onChange={(e) => setDeckId(Number(e.target.value))}
          className={`${field} mt-1 w-full font-normal`}
        >
          <option value={0}>Chọn kho từ…</option>
          {own.map((d) => (
            <option key={d.id} value={d.id}>
              {d.title} ({d.word_count} từ)
            </option>
          ))}
        </select>
      </label>
      <label className="text-[14px] font-bold text-brand-ink">
        Số từ mỗi buổi
        <input
          type="number"
          min={1}
          max={200}
          value={batch}
          onChange={(e) => setBatch(Number(e.target.value))}
          className={`${field} mt-1 w-full font-normal`}
        />
      </label>
      <div className="flex gap-2">
        <button onClick={create} disabled={!name.trim() || !deckId} className={primary}>
          Tạo
        </button>
        <button onClick={onDone} className="h-10 px-3 text-[14px] font-bold text-body">
          Huỷ
        </button>
      </div>
      {own.length === 0 && (
        <p className="md:col-span-4 text-[13px] text-body">
          Chưa có kho từ. Vào “Kho từ vựng” để nhập kho trước.
        </p>
      )}
      {error && <p className="md:col-span-4 text-[14px] font-bold text-red-600">{error}</p>}
    </section>
  );
}
