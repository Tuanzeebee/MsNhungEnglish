'use client';

import { Icon } from '@/components/Icon';
import { danger, rowBtn } from '../ui';
import { DAYS, DAY_NAMES, PERIODS, type SlotGroup } from '@/lib/schedule';

const time =
  'h-10 rounded-md border border-gray-300 px-2 text-[14px] bg-white focus:outline-none focus:border-brand';

/** "Lịch học" in the class form: tick days next to the standard hours; other hours get a line of their own.
 *  `value` comes from formGroups: one line per PERIODS entry first, then the other hours. */
export function SlotEditor({
  value,
  onChange,
}: {
  value: SlotGroup[];
  onChange: (groups: SlotGroup[]) => void;
}) {
  const patch = (i: number, p: Partial<SlotGroup>) =>
    onChange(value.map((g, j) => (j === i ? { ...g, ...p } : g)));

  return (
    <fieldset>
      <legend className="text-[15px] font-bold text-brand-ink">Học vào thứ mấy, buổi nào?</legend>
      <div className="mt-2 divide-y divide-brand-sky rounded-xl border border-brand-sky">
        {value.map((g, i) => {
          const period = PERIODS[i];
          const label = period ? `${period.name} ${g.start}–${g.end}` : 'Giờ khác';
          return (
            <div
              key={i}
              role="group"
              aria-label={label}
              className="grid gap-2 p-3 sm:grid-cols-[1fr_auto] sm:items-center"
            >
              {period ? (
                <p className="text-[15px] text-brand-ink">
                  <b>{period.name}</b>{' '}
                  <span className="whitespace-nowrap text-[14px] text-body sm:block">
                    {g.start}–{g.end}
                  </span>
                </p>
              ) : (
                <div className="flex flex-wrap items-center gap-1.5 text-body">
                  <input
                    type="time"
                    aria-label="Giờ bắt đầu"
                    value={g.start}
                    onChange={(e) => patch(i, { start: e.target.value })}
                    className={time}
                  />
                  –
                  <input
                    type="time"
                    aria-label="Giờ kết thúc"
                    value={g.end}
                    onChange={(e) => patch(i, { end: e.target.value })}
                    className={time}
                  />
                  <button
                    type="button"
                    onClick={() => onChange(value.filter((_, j) => j !== i))}
                    className={`${danger} ml-2`}
                  >
                    <Icon name="trash" className="h-4 w-4" /> Xóa
                  </button>
                </div>
              )}
              <div className="grid grid-cols-7 gap-1">
                {DAYS.map((day, d) => {
                  const on = g.days.includes(d + 1);
                  return (
                    <button
                      key={day}
                      type="button"
                      aria-pressed={on}
                      aria-label={DAY_NAMES[d]}
                      onClick={() =>
                        patch(i, {
                          days: on
                            ? g.days.filter((x) => x !== d + 1)
                            : [...g.days, d + 1].sort((a, b) => a - b),
                        })
                      }
                      className={`h-10 rounded-md border text-[14px] font-bold sm:w-10 ${
                        on
                          ? 'bg-brand border-brand text-white'
                          : 'bg-white border-gray-300 text-body hover:border-brand'
                      }`}
                    >
                      {day}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      <button
        type="button"
        onClick={() => onChange([...value, { days: [], start: '17:30', end: '19:00' }])}
        className={`${rowBtn} mt-2`}
      >
        <Icon name="plus" className="h-4 w-4" /> Lớp học giờ khác
      </button>
    </fieldset>
  );
}
