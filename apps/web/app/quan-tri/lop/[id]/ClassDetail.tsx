'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { browserApi, errorText, type Schemas } from '@/lib/api';
import { nextRange } from '@/lib/ranges';
import { field, primary } from '../ClassList';
import { flattenGroups, groupSlots, slotText } from '@/lib/schedule';
import { SlotEditor, slotGroupError } from '../SlotEditor';

type Detail = Schemas['ClassDetail'];
type Member = Schemas['ClassMember'];
type Deck = Schemas['DeckSummary'];

const checkUrl = (id: number, from: number, to: number, kind: 'normal' | 'makeup') =>
  `/quan-tri/lop/${id}/kiem-tra?from=${from}&to=${to}&kind=${kind}`;
const when = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' });

/** One class for the teacher: settings, students, and (see ClassSessions) the in-class checks. */
export function ClassDetail({ id }: { id: number }) {
  const [cls, setCls] = useState<Detail | null | undefined>(undefined);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(
    () =>
      browserApi
        .GET('/v1/manage/classes/{id}', { params: { path: { id } } })
        .then(({ data }) => setCls(data ?? null))
        .catch(() => {
          setError('Không tải được dữ liệu lớp, vui lòng tải lại trang.');
          setCls((c) => (c === undefined ? null : c));
        }),
    [id],
  );
  useEffect(() => {
    load();
  }, [load]);

  if (cls === undefined)
    return (
      <main className="mx-auto max-w-site px-4 py-8">
        <div className="h-64 rounded-2xl bg-white/70 animate-pulse" />
      </main>
    );
  if (cls === null)
    return (
      <main className="mx-auto max-w-site px-4 py-8">
        <p className="font-bold text-brand-ink">{error || 'Không tìm thấy lớp.'}</p>
        <Link href="/quan-tri/lop" className="mt-4 inline-block font-bold text-brand">
          ← Danh sách lớp
        </Link>
      </main>
    );

  return (
    <main className="mx-auto max-w-site px-4 py-8">
      <Link href="/quan-tri/lop" className="text-[14px] font-bold text-brand">
        ← Danh sách lớp
      </Link>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-extrabold text-brand-ink">{cls.name}</h1>
          <p className="text-[14px] text-body">
            {cls.vocab_set_title} · {cls.batch_size} từ mỗi buổi
          </p>
          <p className="text-[14px] font-bold text-brand-ink">
            {slotText(cls.slots) || 'Chưa xếp lịch học'}
          </p>
        </div>
        {!editing && (
          <button
            onClick={() => setEditing(true)}
            className="h-10 px-4 rounded-md border border-brand text-brand text-[14px] font-bold hover:bg-brand-soft"
          >
            Sửa lớp
          </button>
        )}
      </div>
      {error && <p className="mt-3 text-[14px] font-bold text-red-600">{error}</p>}
      {editing && (
        <ClassEdit
          key={cls.id}
          cls={cls}
          onDone={() => {
            setEditing(false);
            load();
          }}
        />
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-[3fr_2fr]">
        <Sessions cls={cls} onChange={load} onError={setError} />
        <Members cls={cls} onChange={load} onError={setError} />
      </div>
    </main>
  );
}

function ClassEdit({ cls, onDone }: { cls: Detail; onDone: () => void }) {
  const [name, setName] = useState(cls.name);
  const [deckId, setDeckId] = useState(cls.vocab_set_id);
  const [batch, setBatch] = useState(cls.batch_size);
  const [groups, setGroups] = useState(() => groupSlots(cls.slots));
  const [decks, setDecks] = useState<Deck[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    browserApi.GET('/v1/manage/vocab-sets').then(({ data }) => setDecks(data ?? []));
  }, []);

  async function save() {
    const problem = slotGroupError(groups);
    if (problem) return setError(problem);
    const { error } = await browserApi.PUT('/v1/manage/classes/{id}', {
      params: { path: { id: cls.id } },
      // The mark is the class's current one (a check may have moved it while this form was open); "Sửa mốc" edits it.
      body: {
        name,
        vocab_set_id: deckId,
        batch_size: batch,
        progress: cls.progress,
        slots: flattenGroups(groups),
      },
    });
    if (error) return setError(errorText(error));
    onDone();
  }

  return (
    <section className="mt-4 bg-white rounded-2xl p-5 md:p-6 grid gap-4 md:grid-cols-3 md:items-end">
      <label className="text-[14px] font-bold text-brand-ink">
        Tên lớp
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={100}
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
          {decks
            .filter((d) => !d.public || d.id === cls.vocab_set_id)
            .map((d) => (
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
        <button onClick={save} disabled={!name.trim()} className={primary}>
          Lưu
        </button>
        <button onClick={onDone} className="h-10 px-3 text-[14px] font-bold text-body">
          Huỷ
        </button>
      </div>
      {error && <p className="md:col-span-3 text-[14px] font-bold text-red-600">{error}</p>}
    </section>
  );
}

function Members({
  cls,
  onChange,
  onError,
}: {
  cls: Detail;
  onChange: () => void;
  onError: (msg: string) => void;
}) {
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<Member[]>([]);
  const latest = useRef(0); // a slow answer for an older query must not replace a newer one

  useEffect(() => {
    const t = setTimeout(() => {
      const n = ++latest.current;
      browserApi
        .GET('/v1/manage/students', { params: { query: { q } } })
        .then(({ data }) => n === latest.current && setHits(data ?? []))
        .catch(() => {});
    }, 300);
    return () => clearTimeout(t);
  }, [q]);

  const inClass = new Set(cls.members.map((m) => m.id));
  const path = (uid: number) => ({ params: { path: { id: cls.id, uid } } });

  async function add(uid: number) {
    const { error } = await browserApi.PUT('/v1/manage/classes/{id}/members/{uid}', path(uid));
    if (error) return onError(errorText(error));
    onChange();
  }
  async function remove(uid: number) {
    const { error } = await browserApi.DELETE('/v1/manage/classes/{id}/members/{uid}', path(uid));
    if (error) return onError(errorText(error));
    onChange();
  }

  return (
    <section className="bg-white rounded-2xl p-5 md:p-6">
      <h2 className="text-[18px] font-extrabold text-brand-ink">Học sinh ({cls.members.length})</h2>
      <ul className="mt-3 divide-y divide-gray-100">
        {cls.members.map((m) => (
          <li key={m.id} className="flex items-center justify-between gap-3 py-2">
            <span className="min-w-0">
              <b className="block truncate text-[14px] text-brand-ink">{m.name}</b>
              <span className="block truncate text-[12px] text-body">{m.email}</span>
            </span>
            <button
              onClick={() => remove(m.id)}
              className="shrink-0 text-[13px] font-bold text-red-600"
            >
              Bỏ khỏi lớp
            </button>
          </li>
        ))}
        {cls.members.length === 0 && (
          <li className="py-2 text-[14px] text-body">Lớp chưa có học sinh.</li>
        )}
      </ul>

      <label className="mt-5 block text-[14px] font-bold text-brand-ink">
        Thêm học sinh
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Tìm theo tên hoặc email"
          className={`${field} mt-1 w-full font-normal`}
        />
      </label>
      <ul className="mt-2 max-h-64 overflow-auto divide-y divide-gray-100">
        {hits
          .filter((h) => !inClass.has(h.id))
          .map((h) => (
            <li key={h.id} className="flex items-center justify-between gap-3 py-2">
              <span className="min-w-0">
                <span className="block truncate text-[14px] text-brand-ink">{h.name}</span>
                <span className="block truncate text-[12px] text-body">{h.email}</span>
              </span>
              <button
                onClick={() => add(h.id)}
                className="shrink-0 text-[13px] font-bold text-brand"
              >
                Thêm
              </button>
            </li>
          ))}
      </ul>
    </section>
  );
}

/** Progress, the button that starts today's check, "Sửa mốc", and the history with its makeup buttons. */
function Sessions({
  cls,
  onChange,
  onError,
}: {
  cls: Detail;
  onChange: () => void;
  onError: (msg: string) => void;
}) {
  const next = nextRange(cls.progress, cls.batch_size, cls.word_count);
  const [fixing, setFixing] = useState(false);
  const [mark, setMark] = useState(cls.progress);
  const [makeup, setMakeup] = useState({ from: 1, to: Math.min(cls.batch_size, cls.word_count) });

  async function saveMark() {
    const { error } = await browserApi.PUT('/v1/manage/classes/{id}', {
      params: { path: { id: cls.id } },
      body: {
        name: cls.name,
        vocab_set_id: cls.vocab_set_id,
        batch_size: cls.batch_size,
        progress: mark,
      },
    });
    if (error) return onError(errorText(error));
    setFixing(false);
    onChange();
  }

  return (
    <section className="bg-white rounded-2xl p-5 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[15px] font-bold text-brand-ink">
          Đã học tới từ {cls.progress} / {cls.word_count}
        </p>
        {!fixing && (
          <button
            onClick={() => {
              setMark(cls.progress);
              setFixing(true);
            }}
            className="text-[13px] font-bold text-brand"
          >
            Sửa mốc
          </button>
        )}
      </div>
      {fixing && (
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <label className="text-[14px] font-bold text-brand-ink">
            Đã học tới từ số
            <input
              type="number"
              min={0}
              max={cls.word_count}
              value={mark}
              onChange={(e) => setMark(Number(e.target.value))}
              className={`${field} mt-1 block w-28 font-normal`}
            />
          </label>
          <button onClick={saveMark} className={primary}>
            Lưu mốc
          </button>
          <button
            onClick={() => setFixing(false)}
            className="h-10 px-3 text-[14px] font-bold text-body"
          >
            Huỷ
          </button>
        </div>
      )}

      {next ? (
        <Link
          href={checkUrl(cls.id, next.from, next.to, 'normal')}
          className="mt-4 flex h-14 items-center justify-center rounded-xl bg-brand px-4 text-center text-[17px] font-extrabold text-white hover:bg-brand-dark"
        >
          Kiểm tra buổi này (từ {next.from} → {next.to})
        </Link>
      ) : (
        <p className="mt-4 rounded-xl bg-tint-mint p-4 text-[15px] font-bold text-brand-ink">
          Lớp đã học hết kho từ. Vẫn mở học bù được ở dưới.
        </p>
      )}

      <h2 className="mt-6 text-[16px] font-extrabold text-brand-ink">Học bù cho bạn vắng</h2>
      <div className="mt-2 flex flex-wrap items-end gap-2">
        {(['from', 'to'] as const).map((k) => (
          <label key={k} className="text-[14px] font-bold text-brand-ink">
            {k === 'from' ? 'Từ số' : 'Đến số'}
            <input
              type="number"
              min={1}
              max={cls.word_count}
              value={makeup[k]}
              onChange={(e) => setMakeup((m) => ({ ...m, [k]: Number(e.target.value) }))}
              className={`${field} mt-1 block w-24 font-normal`}
            />
          </label>
        ))}
        <Link
          href={checkUrl(cls.id, makeup.from, makeup.to, 'makeup')}
          className="h-10 px-4 inline-flex items-center rounded-md border border-brand text-brand text-[14px] font-bold hover:bg-brand-soft"
        >
          Mở học bù
        </Link>
      </div>

      <h2 className="mt-6 text-[16px] font-extrabold text-brand-ink">Các buổi đã kiểm</h2>
      {cls.sessions.length === 0 ? (
        <p className="mt-2 text-[14px] text-body">Chưa có buổi nào.</p>
      ) : (
        <ul className="mt-2 divide-y divide-gray-100">
          {cls.sessions.map((s) => (
            <li
              key={s.id}
              className="flex flex-wrap items-center justify-between gap-2 py-2 text-[14px]"
            >
              <span>
                <b className="text-brand-ink">
                  Từ {s.from} → {s.to}
                </b>{' '}
                <span className="text-body">
                  · {s.kind === 'makeup' ? 'Học bù' : 'Buổi thường'} ·{' '}
                  {when.format(new Date(s.ended_at))}
                </span>
              </span>
              <Link
                href={checkUrl(cls.id, s.from, s.to, 'makeup')}
                className="text-[13px] font-bold text-brand"
              >
                Mở lại (học bù)
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
