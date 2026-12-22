'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { browserApi, errorText, type Schemas } from '@/lib/api';
import { flattenGroups, type SlotGroup } from '@/lib/schedule';
import { SlotEditor, slotGroupError } from './SlotEditor';
import { Timetable } from '@/components/Timetable';

type ClassSummary = Schemas['ClassSummary'];
type Deck = Schemas['DeckSummary'];

export const field =
  'h-10 rounded-md border border-gray-300 px-3 text-[14px] bg-white focus:outline-none focus:border-brand';
export const primary =
  'h-10 px-5 rounded-md bg-brand text-white font-bold text-[14px] hover:bg-brand-dark disabled:opacity-50';

/** The week's timetable, the classes that are not on it yet, and the form that creates a class. */
export function ClassList() {
  const [classes, setClasses] = useState<ClassSummary[] | null>(null);
  const [decks, setDecks] = useState<Deck[]>([]);
  // The create form: null = closed, else the timetable lines it starts with.
  const [draft, setDraft] = useState<SlotGroup[] | null>(null);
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

  const unscheduled = classes?.filter((c) => c.slots.length === 0) ?? [];

  return (
    <main className="mx-auto max-w-site px-4 py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-[26px] font-extrabold text-brand-ink">Lớp học</h1>
        {!draft && (
          <button onClick={() => setDraft([])} className={primary}>
            Tạo lớp
          </button>
        )}
      </div>
      {error && <p className="mt-4 text-[14px] font-bold text-red-600">{error}</p>}
      {draft && (
        <ClassForm
          key={JSON.stringify(draft)}
          initial={draft}
          decks={decks}
          onDone={() => {
            setDraft(null);
            load();
          }}
        />
      )}

      <div className="mt-6">
        {classes === null ? (
          !error && <div className="h-96 rounded-2xl bg-white/70 animate-pulse" />
        ) : (
          <Timetable classes={classes} onAdd={(group) => setDraft([group])} />
        )}
      </div>

      {unscheduled.length > 0 && (
        <section className="mt-8">
          <h2 className="text-[20px] font-extrabold text-brand-ink">Lớp chưa xếp lịch</h2>
          <p className="text-[14px] text-body">Mở lớp rồi bấm “Sửa lớp” để thêm lịch học.</p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {unscheduled.map((c) => (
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
            ))}
          </div>
        </section>
      )}
    </main>
  );
}

function ClassForm({
  decks,
  initial,
  onDone,
}: {
  decks: Deck[];
  initial: SlotGroup[];
  onDone: () => void;
}) {
  const [groups, setGroups] = useState(initial);
  const [name, setName] = useState('');
  const [deckId, setDeckId] = useState(0);
  const [batch, setBatch] = useState(20);
  const [error, setError] = useState('');
  const own = decks.filter((d) => !d.public);

  async function create() {
    const problem = slotGroupError(groups);
    if (problem) return setError(problem);
    const { error } = await browserApi.POST('/v1/manage/classes', {
      body: { name, vocab_set_id: deckId, batch_size: batch, slots: flattenGroups(groups) },
    });
    if (error) return setError(errorText(error));
    onDone();
  }

  return (
    <section className="mt-6 bg-white rounded-2xl p-5 md:p-6 grid gap-4 md:grid-cols-[2fr_2fr_1fr] md:items-end">
      <label className="text-[14px] font-bold text-brand-ink">
        Tên lớp
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={100}
          autoFocus
          placeholder="Ví dụ: Giao tiếp 1"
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
      <div className="md:col-span-3">
        <SlotEditor value={groups} onChange={setGroups} />
      </div>
      <div className="md:col-span-3 flex gap-2">
        <button onClick={create} disabled={!name.trim() || !deckId} className={primary}>
          Tạo
        </button>
        <button onClick={onDone} className="h-10 px-3 text-[14px] font-bold text-body">
          Huỷ
        </button>
      </div>
      {own.length === 0 && (
        <p className="md:col-span-3 text-[13px] text-body">
          Chưa có kho từ. Vào “Kho từ vựng” để nhập kho trước.
        </p>
      )}
      {error && <p className="md:col-span-3 text-[14px] font-bold text-red-600">{error}</p>}
    </section>
  );
}
