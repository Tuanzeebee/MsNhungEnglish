'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { Schemas } from '@/lib/api';
import { DAYS, DAY_NAMES, timetable, todayIndex, type Slot } from '@/lib/schedule';

type ClassSummary = Schemas['ClassSummary'];
type OnAdd = (slot: Slot) => void;
type Props = {
  periods: ReturnType<typeof timetable<ClassSummary>>;
  today: number;
  onAdd?: OnAdd;
};

// A class keeps its color all week, so its lessons are easy to spot.
const TINTS = ['bg-tint-blue', 'bg-tint-mint', 'bg-tint-peach', 'bg-tint-cream'];

/** The week's classes: a Monday–Sunday grid on wide screens, one day at a time on small ones.
 *  With onAdd it is the teacher's: every cell can add a class. Without, a student's: only the parts of the day they
 *  have a class in. */
export function Timetable({ classes, onAdd }: { classes: ClassSummary[]; onAdd?: OnAdd }) {
  const [today] = useState(() => todayIndex());
  // A visit is for today only, not for every lesson of that class.
  const shown = classes.map((c) =>
    c.visit ? { ...c, slots: c.slots.filter((s) => s.weekday === today + 1) } : c,
  );
  const periods = timetable(shown).filter((p) => onAdd || p.days.some((d) => d.length));
  if (!periods.length) return null;
  return (
    <>
      <WeekGrid periods={periods} today={today} onAdd={onAdd} />
      <DayList periods={periods} today={today} onAdd={onAdd} />
    </>
  );
}

function WeekGrid({ periods, today, onAdd }: Props) {
  return (
    <div className="hidden lg:block rounded-2xl bg-white p-4">
      <table className="w-full table-fixed border-collapse">
        <caption className="sr-only">Thời khóa biểu từ thứ Hai đến Chủ nhật</caption>
        <thead>
          <tr>
            <td className="w-[96px]" />
            {DAYS.map((label, d) => (
              <th
                key={label}
                scope="col"
                aria-current={d === today ? 'date' : undefined}
                className="px-1 pb-3 text-[14px] font-extrabold text-brand-ink"
              >
                <span
                  className={`block rounded-md py-2 ${d === today ? 'bg-brand text-white' : 'bg-brand-soft'}`}
                >
                  <abbr title={DAY_NAMES[d]} className="no-underline">
                    {label}
                  </abbr>
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {periods.map((p) => (
            <tr key={p.name} className="h-px border-t border-brand-sky">
              <th scope="row" className="py-3 pr-2 text-left align-top">
                <span className="block text-[15px] font-extrabold text-brand">{p.name}</span>
                <span className="text-[13px] font-normal text-body">
                  {p.start}–{p.end}
                </span>
              </th>
              {p.days.map((lessons, d) => (
                <td
                  key={d}
                  className={`h-full px-1 py-2 align-top ${d === today ? 'bg-brand-soft' : ''}`}
                >
                  <div className="flex h-full min-h-24 flex-col gap-1">
                    {lessons.map(({ item, slot }) => (
                      <ClassCard
                        key={`${item.id}-${slot.start}`}
                        c={item}
                        slot={slot}
                        teacher={!!onAdd}
                      />
                    ))}
                    {onAdd && (
                      <button
                        onClick={() => onAdd({ weekday: d + 1, start: p.start, end: p.end })}
                        aria-label={`Tạo lớp ${p.name} ${DAY_NAMES[d]}`}
                        className="min-h-11 flex-1 rounded-md text-[18px] text-brand/80 hover:bg-brand-sky hover:text-brand focus-visible:bg-brand-sky"
                      >
                        +
                      </button>
                    )}
                  </div>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DayList({ periods, today, onAdd }: Props) {
  const [day, setDay] = useState(today);
  return (
    <div className="lg:hidden rounded-2xl bg-white p-4">
      <div className="grid grid-cols-7 gap-1">
        {DAYS.map((label, d) => (
          <button
            key={label}
            onClick={() => setDay(d)}
            aria-pressed={d === day}
            aria-label={DAY_NAMES[d]}
            className={`h-11 rounded-md text-[14px] font-extrabold ${
              d === day ? 'bg-brand text-white' : 'bg-brand-soft text-brand-ink'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      <h3 className="mt-4 text-[17px] font-extrabold text-brand-ink">
        {DAY_NAMES[day]}
        {day === today && <span className="font-normal text-body"> · Hôm nay</span>}
      </h3>
      {!onAdd && !periods.some((p) => p.days[day].length) && (
        <p className="mt-2 text-[14px] text-body">Không có lịch học.</p>
      )}
      {periods.map((p) => {
        const lessons = p.days[day];
        if (!onAdd && !lessons.length) return null;
        return (
          <section key={p.name} className="mt-3 border-t border-brand-sky pt-2">
            <div className="flex items-center justify-between">
              <h4 className="text-[15px] font-extrabold text-brand">
                {p.name}{' '}
                <span className="text-[13px] font-normal text-body">
                  {p.start}–{p.end}
                </span>
              </h4>
              {onAdd && (
                <button
                  onClick={() => onAdd({ weekday: day + 1, start: p.start, end: p.end })}
                  aria-label={`Tạo lớp ${p.name} ${DAY_NAMES[day]}`}
                  className="h-10 px-2 text-[14px] font-bold text-brand"
                >
                  + Tạo lớp
                </button>
              )}
            </div>
            <div className="mt-1 grid gap-2">
              {lessons.map(({ item, slot }) => (
                <ClassCard
                  key={`${item.id}-${slot.start}`}
                  c={item}
                  slot={slot}
                  teacher={!!onAdd}
                />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function ClassCard({ c, slot, teacher }: { c: ClassSummary; slot: Slot; teacher: boolean }) {
  return (
    <Link
      href={`${teacher ? '/quan-tri/lop' : '/lop-cua-toi'}/${c.id}`}
      className={`block rounded-md p-2 text-[13px] text-brand-ink hover:ring-2 hover:ring-brand/40 ${TINTS[c.id % TINTS.length]}`}
    >
      <b className="block text-[15px] leading-snug wrap-anywhere">{c.name}</b>
      <span className="mt-1 block">
        {slot.start}–{slot.end}
      </span>
      {teacher ? `${c.member_count} học sinh` : c.visit && <b>Học ghép hôm nay</b>}
    </Link>
  );
}
