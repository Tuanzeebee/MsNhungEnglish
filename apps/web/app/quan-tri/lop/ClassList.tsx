'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Timetable } from '@/components/Timetable';
import { browserApi, type Schemas } from '@/lib/api';
import { nextRange } from '@/lib/ranges';
import { DAY_NAMES, timetable, todayIndex, type Slot } from '@/lib/schedule';
import { ClassForm } from './ClassForm';
import { ReviewDialog } from './Review';
import { checkUrl } from './styles';
import { card, outline, primary } from '../ui';

type ClassSummary = Schemas['ClassSummary'];

/** The teacher's classes: today's lessons first, then the week, then the classes without a timetable. */
export function ClassList() {
  const [classes, setClasses] = useState<ClassSummary[] | null>(null);
  // The open dialog: a new class (with the lesson that was clicked, if any) or the class to edit.
  const [form, setForm] = useState<{ cls?: ClassSummary; slots?: Slot[] } | null>(null);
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
  }, [load]);

  const unscheduled = classes?.filter((c) => c.slots.length === 0) ?? [];

  return (
    <main className="mx-auto max-w-site px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-[26px] font-extrabold text-brand-ink">Lớp học</h1>
        <button onClick={() => setForm({})} className={primary}>
          + Tạo lớp
        </button>
      </div>
      {error && <p className="mt-4 text-[14px] font-bold text-danger">{error}</p>}
      {form && (
        <ClassForm
          {...form}
          onClose={(saved) => {
            setForm(null);
            if (saved) load();
          }}
        />
      )}

      {classes === null ? (
        !error && <div className="mt-6 h-96 rounded-2xl bg-white/70 animate-pulse" />
      ) : (
        <>
          <Today classes={classes} />
          <section className="mt-8">
            <h2 className="text-[20px] font-extrabold text-brand-ink">Lịch cả tuần</h2>
            <p className="mb-3 text-[14px] text-body">
              Bấm vào lớp để mở. Bấm dấu + để tạo lớp vào buổi đó.
            </p>
            <Timetable classes={classes} onAdd={(slot) => setForm({ slots: [slot] })} />
          </section>
        </>
      )}

      {unscheduled.length > 0 && (
        <section className="mt-8">
          <h2 className="text-[20px] font-extrabold text-brand-ink">
            Lớp chưa xếp lịch ({unscheduled.length})
          </h2>
          <ul className="mt-3 divide-y divide-gray-200 rounded-2xl border border-gray-200 bg-white px-4 md:px-5">
            {unscheduled.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 py-3">
                <Link href={`/quan-tri/lop/${c.id}`} className="min-w-0 hover:underline">
                  <b className="block text-[15px] text-brand-ink wrap-anywhere">{c.name}</b>
                  <span className="text-[13px] text-body">
                    {c.member_count} học sinh · {c.vocab_sets.length} kho từ
                  </span>
                </Link>
                <button
                  onClick={() => setForm({ cls: c })}
                  aria-label={`Xếp lịch cho ${c.name}`}
                  className={`${outline} shrink-0`}
                >
                  Xếp lịch
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}

/** Today's lessons in order, each with the buttons that start its vocabulary check or a review. */
function Today({ classes }: { classes: ClassSummary[] }) {
  const [today] = useState(() => todayIndex());
  const [review, setReview] = useState<ClassSummary | null>(null);
  const lessons = timetable(classes).flatMap((p) => p.days[today]);
  return (
    <section className="mt-6">
      <h2 className="text-[20px] font-extrabold text-brand-ink">Hôm nay · {DAY_NAMES[today]}</h2>
      {lessons.length === 0 ? (
        <p className="mt-2 rounded-2xl border border-gray-200 bg-white p-5 text-[15px] text-body">
          Hôm nay không có lớp nào.
        </p>
      ) : (
        <ul className="mt-3 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {lessons.map(({ item: c, slot }) => {
            const deck = c.vocab_sets.find((d) => d.id === c.current_set_id);
            const next = deck && nextRange(deck.progress, c.batch_size, deck.word_count);
            return (
              <li key={`${c.id}-${slot.start}`} className={`${card} flex flex-col p-5`}>
                <p className="text-[15px] font-extrabold text-brand">
                  {slot.start}–{slot.end}
                </p>
                <Link
                  href={`/quan-tri/lop/${c.id}`}
                  className="mt-1 text-[18px] font-extrabold text-brand-ink wrap-anywhere hover:underline"
                >
                  {c.name}
                </Link>
                <p className="mb-4 text-[14px] text-body">{c.member_count} học sinh</p>
                {next ? (
                  <Link
                    href={checkUrl(c.id, deck.id, next.from, next.to, 'normal')}
                    className="mt-auto flex min-h-12 items-center justify-center rounded-xl bg-brand px-3 py-2 text-center text-[15px] font-bold text-white wrap-anywhere hover:bg-brand-dark"
                  >
                    Kiểm tra {deck.title}: từ {next.from} → {next.to}
                  </Link>
                ) : (
                  <p className="mt-auto rounded-xl bg-tint-mint p-3 text-center text-[14px] font-bold text-brand-ink">
                    {c.vocab_sets.length ? 'Đã học hết các kho từ' : 'Lớp chưa có kho từ'}
                  </p>
                )}
                {c.vocab_sets.length > 0 ? (
                  <button
                    onClick={() => setReview(c)}
                    aria-label={`Ôn lại ${c.name}`}
                    className="mt-2 h-11 rounded-xl border border-brand text-[15px] font-bold text-brand hover:bg-brand-soft"
                  >
                    Ôn lại / chọn kho khác
                  </button>
                ) : (
                  <Link
                    href={`/quan-tri/lop/${c.id}`}
                    className="mt-2 flex h-11 items-center justify-center rounded-xl border border-brand text-[15px] font-bold text-brand hover:bg-brand-soft"
                  >
                    Thêm kho từ
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {review && <ReviewDialog id={review.id} name={review.name} onClose={() => setReview(null)} />}
    </section>
  );
}
