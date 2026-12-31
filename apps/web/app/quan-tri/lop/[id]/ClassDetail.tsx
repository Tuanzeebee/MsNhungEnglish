'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/Icon';
import { LevelBadge } from '@/components/LevelFilter';
import { browserApi, errorText, type Schemas } from '@/lib/api';
import { nextRange } from '@/lib/ranges';
import { slotText } from '@/lib/schedule';
import { ClassForm } from '../ClassForm';
import { AddDecks, saveDecks } from '../DeckPicker';
import { Review } from '../Review';
import { JoinCode } from './JoinCode';
import { checkUrl } from '../styles';
import { card, danger, field, outline, primary, quiet, rowBtn, useConfirm } from '../../ui';

type Detail = Schemas['ClassDetail'];
type Member = Schemas['ClassMember'];

const when = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' });

/** One class for the teacher: settings, students, and the word banks with their in-class checks. */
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
            {cls.vocab_sets.length} kho từ · {cls.batch_size} từ mỗi buổi
          </p>
          <p className="text-[14px] font-bold text-brand-ink">
            {slotText(cls.slots) || 'Chưa xếp lịch học'}
          </p>
        </div>
        <button onClick={() => setEditing(true)} className={outline}>
          <Icon name="pencil" className="h-4 w-4" />
          Sửa lớp, đổi lịch
        </button>
      </div>
      {error && <p className="mt-3 text-[14px] font-bold text-danger">{error}</p>}
      {editing && (
        <ClassForm
          cls={cls}
          onClose={(saved) => {
            setEditing(false);
            if (saved) load();
          }}
        />
      )}

      <JoinCode classId={cls.id} className={cls.name} code={cls.join_code} onChange={load} />

      <div className="mt-6 grid gap-6 lg:grid-cols-[3fr_2fr]">
        <Decks cls={cls} onChange={load} onError={setError} />
        <Members cls={cls} onChange={load} onError={setError} />
      </div>
    </main>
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
        .then(({ data }) => n === latest.current && setHits(data?.items ?? []))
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
  const { ask, dialog } = useConfirm();
  const remove = (m: Member) =>
    ask({
      title: 'Bỏ học sinh khỏi lớp?',
      body: (
        <>
          <b className="text-brand-ink">{m.name}</b> ({m.email}) sẽ không còn xem được lớp này. Tài
          khoản của bạn ấy vẫn còn, cô thêm lại lúc nào cũng được.
        </>
      ),
      action: 'Bỏ khỏi lớp',
      run: async () => {
        const { error } = await browserApi.DELETE(
          '/v1/manage/classes/{id}/members/{uid}',
          path(m.id),
        );
        if (error) return errorText(error);
        onChange();
      },
    });

  return (
    <section className={`${card} p-5 md:p-6`}>
      <h2 className="text-[18px] font-extrabold text-brand-ink">Học sinh ({cls.members.length})</h2>
      <ul className="mt-3 divide-y divide-gray-100">
        {cls.members.map((m) => (
          <li key={m.id} className="flex items-center justify-between gap-3 py-2">
            <span className="min-w-0">
              <b className="block truncate text-[14px] text-brand-ink">{m.name}</b>
              <span className="block truncate text-[12px] text-body">{m.email}</span>
            </span>
            <button
              onClick={() => remove(m)}
              aria-label={`Bỏ ${m.name} khỏi lớp`}
              className={`${danger} shrink-0`}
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
                aria-label={`Thêm ${h.name}`}
                className={`${rowBtn} shrink-0`}
              >
                <Icon name="plus" className="h-4 w-4" /> Thêm
              </button>
            </li>
          ))}
      </ul>
      {dialog}
    </section>
  );
}

/** The class's word banks, each with its own mark and checks, then the history of all of them. */
function Decks({
  cls,
  onChange,
  onError,
}: {
  cls: Detail;
  onChange: () => void;
  onError: (msg: string) => void;
}) {
  const [adding, setAdding] = useState(false);
  const attached = new Set(cls.vocab_sets.map((d) => d.id));

  return (
    <section className={`${card} p-5 md:p-6`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[18px] font-extrabold text-brand-ink">
          Kho từ của lớp ({cls.vocab_sets.length})
        </h2>
        <button onClick={() => setAdding(true)} className={outline}>
          <Icon name="plus" className="h-4 w-4" /> Thêm kho
        </button>
      </div>
      {adding && (
        <AddDecks
          cls={cls}
          onClose={(saved) => {
            setAdding(false);
            if (saved) onChange();
          }}
        />
      )}
      {cls.vocab_sets.length === 0 ? (
        <p className="mt-3 text-[14px] text-body">
          Lớp chưa có kho từ. Bấm “Thêm kho” để chọn chủ đề, học sinh sẽ thấy và học được ngay.
        </p>
      ) : (
        <ul className="mt-2 divide-y divide-gray-100">
          {cls.vocab_sets.map((d) => (
            <DeckRow key={d.id} cls={cls} deck={d} onChange={onChange} onError={onError} />
          ))}
        </ul>
      )}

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
              <span className="min-w-0 wrap-anywhere">
                <b className="text-brand-ink">
                  {s.vocab_set_title ?? 'Kho đã xóa'}: từ {s.from} → {s.to}
                </b>{' '}
                <span className="text-body">
                  · {s.kind === 'makeup' ? 'Ôn lại' : 'Buổi thường'} ·{' '}
                  {when.format(new Date(s.ended_at))}
                </span>
              </span>
              {s.vocab_set_id !== null && attached.has(s.vocab_set_id) && (
                <Link
                  href={checkUrl(cls.id, s.vocab_set_id, s.from, s.to, 'makeup')}
                  className={rowBtn}
                >
                  <Icon name="eye" className="h-4 w-4" /> Mở lại
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** One bank of the class: today's check, a review, "Sửa mốc", and taking it out. */
function DeckRow({
  cls,
  deck,
  onChange,
  onError,
}: {
  cls: Detail;
  deck: Schemas['ClassDeck'];
  onChange: () => void;
  onError: (msg: string) => void;
}) {
  const next = nextRange(deck.progress, cls.batch_size, deck.word_count);
  const [open, setOpen] = useState<'review' | 'mark' | null>(null);
  const [mark, setMark] = useState(deck.progress);
  const { ask, dialog } = useConfirm();
  const toggle = (what: 'review' | 'mark') => {
    setMark(deck.progress);
    setOpen((o) => (o === what ? null : what));
  };

  async function saveMark() {
    const { error } = await browserApi.PUT('/v1/manage/classes/{id}/vocab-sets/{setId}', {
      params: { path: { id: cls.id, setId: deck.id } },
      body: { progress: mark },
    });
    if (error) return onError(errorText(error));
    onError('');
    setOpen(null);
    onChange();
  }

  const remove = () =>
    ask({
      title: 'Gỡ kho khỏi lớp?',
      body: (
        <>
          Học sinh sẽ không còn thấy <b className="text-brand-ink">{deck.title}</b> trong lớp này.
          {deck.progress > 0 &&
            ` Mốc ${deck.progress}/${deck.word_count} sẽ mất, sau này gắn lại thì tính từ đầu.`}{' '}
          Kho vẫn còn trong Kho từ vựng.
        </>
      ),
      action: 'Gỡ kho',
      run: async () => {
        const failed = await saveDecks(
          cls,
          cls.vocab_sets.map((d) => d.id).filter((id) => id !== deck.id),
        );
        if (failed) return failed;
        onChange();
      },
    });

  return (
    <li className="py-4">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <span className="min-w-0 text-[16px] font-bold text-brand-ink wrap-anywhere">
          {deck.title} <LevelBadge level={deck.level} />{' '}
          {deck.id === cls.current_set_id && (
            <span className="inline-block rounded-full bg-tint-cream px-2.5 py-0.5 align-middle text-[13px] font-bold">
              Đang học
            </span>
          )}
        </span>
        <span className="text-[14px] text-body">
          Đã học {deck.progress}/{deck.word_count} từ
        </span>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-brand-sky">
        <div
          className="h-full rounded-full bg-brand"
          style={{ width: `${deck.word_count ? (deck.progress / deck.word_count) * 100 : 0}%` }}
        />
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {next ? (
          <Link
            href={checkUrl(cls.id, deck.id, next.from, next.to, 'normal')}
            className={`${deck.id === cls.current_set_id ? primary : outline} max-sm:w-full`}
          >
            Kiểm tra từ {next.from} → {next.to}
          </Link>
        ) : (
          <span className="inline-flex min-h-11 items-center rounded-lg bg-tint-mint px-4 text-[14px] font-bold text-brand-ink">
            Đã học hết
          </span>
        )}
        <button
          onClick={() => toggle('review')}
          aria-expanded={open === 'review'}
          aria-label={`Ôn lại ${deck.title}`}
          className={rowBtn}
        >
          Ôn lại
        </button>
        <button
          onClick={() => toggle('mark')}
          aria-expanded={open === 'mark'}
          aria-label={`Sửa mốc ${deck.title}`}
          className={rowBtn}
        >
          Sửa mốc
        </button>
        <button
          onClick={remove}
          aria-label={`Gỡ ${deck.title} khỏi lớp`}
          className={`${danger} ml-auto`}
        >
          Gỡ
        </button>
      </div>
      {open === 'review' && (
        <div className="mt-3 rounded-xl bg-brand-soft p-4">
          <Review key={deck.progress} cls={cls} deck={deck} />
        </div>
      )}
      {open === 'mark' && (
        <div className="mt-3 flex flex-wrap items-end gap-2 rounded-xl bg-brand-soft p-4">
          <label className="text-[14px] font-bold text-brand-ink">
            Đã học tới từ số
            <input
              type="number"
              min={0}
              max={deck.word_count}
              value={mark}
              onChange={(e) => setMark(Number(e.target.value))}
              className={`${field} mt-1 block w-28 font-normal`}
            />
          </label>
          <button onClick={saveMark} className={primary}>
            Lưu mốc
          </button>
          <button onClick={() => setOpen(null)} className={quiet}>
            Hủy
          </button>
        </div>
      )}
      {dialog}
    </li>
  );
}
