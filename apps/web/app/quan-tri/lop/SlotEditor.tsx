'use client';

import { DAYS, DAY_NAMES, PERIODS, type SlotGroup } from '@/lib/schedule';

const time =
  'h-10 rounded-md border border-gray-300 px-2 text-[14px] bg-white focus:outline-none focus:border-brand';

/** The error to show before saving, or ''. The server checks hours and overlaps. */
export const slotGroupError = (groups: SlotGroup[]) =>
  groups.some((g) => g.days.length === 0)
    ? 'Chọn ít nhất một thứ cho mỗi khung giờ, hoặc xoá khung giờ đó.'
    : '';

/** "Lịch học" in the class forms: each line is a set of days that share the same hours. */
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
      <legend className="text-[14px] font-bold text-brand-ink">Lịch học hằng tuần</legend>
      <div className="mt-2 grid gap-3">
        {value.map((g, i) => (
          <div key={i} className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <div className="flex gap-1">
              {DAYS.map((label, d) => {
                const on = g.days.includes(d + 1);
                return (
                  <button
                    key={label}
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
                    className={`h-10 w-10 rounded-md border text-[13px] font-bold ${
                      on
                        ? 'bg-brand border-brand text-white'
                        : 'bg-white border-gray-300 text-body hover:border-brand'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            <div className="flex items-center gap-2 text-[14px] text-body">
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
                className="h-10 px-2 text-[13px] font-bold text-danger"
              >
                Xoá
              </button>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {PERIODS.map(({ name, start, end }) => (
          <button
            key={name}
            type="button"
            onClick={() => onChange([...value, { days: [], start, end }])}
            className="h-10 rounded-md border border-dashed border-brand/40 px-3 text-[13px] font-bold text-brand hover:bg-brand-soft"
          >
            + {name} {start}–{end}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
