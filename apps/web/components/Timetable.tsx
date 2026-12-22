'use client';

import Link from 'next/link';
import { Fragment, useState } from 'react';
import type { Schemas } from '@/lib/api';
import { DAYS, DAY_NAMES, timetable, todayIndex, type SlotGroup } from '@/lib/schedule';

type ClassSummary = Schemas['ClassSummary'];
type OnAdd = (group: SlotGroup) => void;

// A class keeps its color all week, so its lessons are easy to spot.
const TINTS = ['bg-tint-blue', 'bg-tint-mint', 'bg-tint-peach', 'bg-tint-cream'];

/** The week's classes: a Monday–Sunday grid on wide screens, one day at a time on small ones.
 *  With onAdd it is the teacher's: free cells create a class. Without, a student's: only hours that have a class. */
export function Timetable({ classes, onAdd }: { classes: ClassSummary[]; onAdd?: OnAdd }) {
  const [today] = useState(() => todayIndex());
  // A visit is for today only, not for every lesson of that class.
  const shown = classes.map((c) =>
    c.visit ? { ...c, slots: c.slots.filter((s) => s.weekday === today + 1) } : c,
  );
  const periods = timetable(shown)
    .map((p) => ({ ...p, rows: p.rows.filter((r) => onAdd || r.days.some((d) => d.length)) }))
    .filter((p) => p.rows.length);
  if (!periods.length) return null;
  return (
    <>
      <WeekGrid periods={periods} today={today} onAdd={onAdd} />
      <DayList periods={periods} today={today} onAdd={onAdd} />
    </>
  );
}

type Props = {
  periods: ReturnType<typeof timetable<ClassSummary>>;
  today: number;
  onAdd?: OnAdd;
};

function WeekGrid({ periods, today, onAdd }: Props) {
  return (
    <div className="hidden lg:block rounded-2xl bg-white p-4">
      <table className="w-full table-fixed border-collapse">
        <caption className="sr-only">Thời khóa biểu từ thứ Hai đến Chủ nhật</caption>
        <thead>
          <tr>
            <th scope="col" className="w-[92px] pb-3 text-left text-[13px] font-bold text-body">
              Khung giờ
            </th>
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
            <Fragment key={p.name}>
              <tr>
                <th
                  colSpan={8}
                  scope="colgroup"
                  className="border-t border-brand-sky pt-3 pb-1 text-left text-[15px] font-extrabold text-brand"
                >
                  {p.name}
                </th>
              </tr>
              {p.rows.map((row) => (
                <tr key={`${row.start}-${row.end}`} className="h-px">
                  <th
                    scope="row"
                    className="py-1 pr-2 text-left align-top text-[13px] font-bold text-brand-ink"
                  >
                    {row.start}
                    <span className="block font-normal text-body">đến {row.end}</span>
                  </th>
                  {row.days.map((list, d) => (
                    <td
                      key={d}
                      className={`h-full p-1 align-top ${d === today ? 'bg-brand-soft' : ''}`}
                    >
                      {list.length ? (
                        <div className="grid gap-1">
                          {list.map((c) => (
                            <ClassCard key={c.id} c={c} teacher={!!onAdd} />
                          ))}
                        </div>
                      ) : onAdd ? (
                        <button
                          onClick={() => onAdd({ days: [d + 1], start: row.start, end: row.end })}
                          aria-label={`Tạo lớp ${DAY_NAMES[d]} ${row.start}–${row.end}`}
                          className="h-full min-h-14 w-full rounded-md border border-dashed border-brand/20 text-[18px] text-brand/50 hover:border-brand hover:bg-brand-soft hover:text-brand"
                        >
                          +
                        </button>
                      ) : null}
                    </td>
                  ))}
                </tr>
              ))}
            </Fragment>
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
      <h2 className="mt-4 text-[17px] font-extrabold text-brand-ink">
        {DAY_NAMES[day]}
        {day === today && <span className="font-normal text-body"> · Hôm nay</span>}
      </h2>
      {!onAdd && !periods.some((p) => p.rows.some((r) => r.days[day].length)) && (
        <p className="mt-2 text-[14px] text-body">Không có lịch học.</p>
      )}
      {periods.map((p) => {
        const rows = p.rows.filter((r) => r.days[day].length);
        if (!onAdd && !rows.length) return null;
        return (
          <section key={p.name} className="mt-3 border-t border-brand-sky pt-2">
            <div className="flex items-center justify-between">
              <h3 className="text-[15px] font-extrabold text-brand">{p.name}</h3>
              {onAdd && (
                <button
                  onClick={() => onAdd({ days: [day + 1], start: p.start, end: p.end })}
                  aria-label={`Tạo lớp buổi ${p.name.toLowerCase()} ${DAY_NAMES[day]}`}
                  className="h-10 px-2 text-[14px] font-bold text-brand"
                >
                  + Tạo lớp
                </button>
              )}
            </div>
            {rows.length === 0 && (
              <p className="text-[13px] text-body">
                {p.start}–{p.end} · Chưa có lớp
              </p>
            )}
            {rows.map((r) => (
              <div key={`${r.start}-${r.end}`} className="mt-2 grid grid-cols-[56px_1fr] gap-2">
                <p className="pt-2 text-[13px] font-bold text-brand-ink">
                  {r.start}
                  <span className="block font-normal text-body">{r.end}</span>
                </p>
                <div className="grid gap-2">
                  {r.days[day].map((c) => (
                    <ClassCard key={c.id} c={c} teacher={!!onAdd} />
                  ))}
                </div>
              </div>
            ))}
          </section>
        );
      })}
    </div>
  );
}

function ClassCard({ c, teacher }: { c: ClassSummary; teacher: boolean }) {
  return (
    <Link
      href={`${teacher ? '/quan-tri/lop' : '/lop-cua-toi'}/${c.id}`}
      className={`block rounded-md p-2 hover:ring-2 hover:ring-brand/40 ${TINTS[c.id % TINTS.length]}`}
    >
      <b className="block text-[14px] leading-snug text-brand-ink wrap-anywhere">{c.name}</b>
      <span className="mt-1 block text-[12px] text-brand-ink">
        {teacher ? `${c.member_count} học sinh` : c.visit && <b>Học ghép hôm nay</b>}
        <span className="block">
          Từ {c.progress}/{c.word_count}
        </span>
      </span>
    </Link>
  );
}
