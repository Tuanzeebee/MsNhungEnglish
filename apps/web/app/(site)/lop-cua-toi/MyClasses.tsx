'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { browserApi, type Schemas } from '@/lib/api';
import { slotText } from '@/lib/schedule';
import { Timetable } from '@/components/Timetable';
import { ClassRequests } from './ClassRequests';

type ClassSummary = Schemas['ClassSummary'];

/** The signed-in student's classes, each a card that opens its flashcards. */
export function MyClasses() {
  const [classes, setClasses] = useState<ClassSummary[] | null | undefined>(undefined);
  const [student, setStudent] = useState(false); // only students may ask to visit or move (the API refuses staff)

  useEffect(() => {
    browserApi
      .GET('/v1/me')
      .then(({ data }) => setStudent(data?.role === 'student'))
      .catch(() => {});
    browserApi
      .GET('/v1/me/classes')
      .then(({ data, response }) => setClasses(response.status === 401 ? null : (data ?? [])))
      .catch(() => setClasses([]));
  }, []);

  if (classes === undefined) return <div className="h-40 rounded-2xl bg-gray-50 animate-pulse" />;
  if (classes === null)
    return (
      <div className="mx-auto max-w-[520px] rounded-2xl bg-brand-soft p-10 text-center">
        <p className="font-bold text-brand-ink">Đăng nhập để xem lớp của bạn.</p>
        <Link
          href="/dang-nhap?next=/lop-cua-toi"
          className="mt-6 inline-flex h-10 px-5 items-center rounded-md bg-brand text-white font-bold text-[14px]"
        >
          Đăng nhập
        </Link>
      </div>
    );

  return (
    <>
      {classes.length === 0 ? (
        <p className="text-center text-body">
          Cô chưa thêm bạn vào lớp nào. Khi cô thêm, lớp sẽ hiện ở đây.
        </p>
      ) : (
        <>
          {classes.some((c) => c.slots.length > 0) && (
            <section className="mb-10">
              <h2 className="mb-4 text-[20px] font-extrabold text-brand-ink">
                Lịch học trong tuần
              </h2>
              <div className="rounded-2xl border-2 border-gray-100">
                <Timetable classes={classes} />
              </div>
            </section>
          )}
          <ClassCards classes={classes} />
        </>
      )}
      {student && <ClassRequests classes={classes} />}
    </>
  );
}

function ClassCards({ classes }: { classes: ClassSummary[] }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {classes.map((c) => (
        <Link
          key={c.id}
          href={`/lop-cua-toi/${c.id}`}
          className="block rounded-2xl border-2 border-gray-100 bg-white p-5 hover:border-brand"
        >
          <b className="text-[18px] text-brand-ink">{c.name}</b>
          {c.visit && (
            <span className="ml-2 inline-block whitespace-nowrap align-middle rounded-full bg-tint-cream px-2 py-0.5 text-[12px] font-bold text-brand-ink">
              Học ghép hôm nay
            </span>
          )}
          <p className="mt-1 text-[14px] text-body">{slotText(c.slots) || 'Chưa có lịch học'}</p>
          <div className="mt-4 h-2 rounded-full bg-brand-sky overflow-hidden">
            <div
              className="h-full bg-brand rounded-full"
              style={{ width: `${c.word_count ? (c.progress / c.word_count) * 100 : 0}%` }}
            />
          </div>
          <p className="mt-2 text-[14px] font-bold text-brand-ink">
            Lớp đã học tới từ {c.progress} / {c.word_count}
          </p>
        </Link>
      ))}
    </div>
  );
}
