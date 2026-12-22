import type { Schemas } from './api';

export type Slot = Schemas['ClassSlot'];
/** One line of the timetable form: the same hours on several days. */
export type SlotGroup = { days: number[]; start: string; end: string };

/** Index 0 = Monday, matching weekday 1 of the API. */
export const DAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
export const DAY_NAMES = [
  'Thứ Hai',
  'Thứ Ba',
  'Thứ Tư',
  'Thứ Năm',
  'Thứ Sáu',
  'Thứ Bảy',
  'Chủ nhật',
];

/** The center's standard lessons, always on the teacher's timetable. A class may still use other hours. */
export const PERIODS = [
  { name: 'Sáng', until: '12:00', start: '07:00', end: '10:00' },
  { name: 'Chiều', until: '18:00', start: '13:00', end: '16:00' },
  { name: 'Chiều tối', until: '24:00', start: '18:00', end: '21:00' },
];

/** The timetable by part of the day: a row for its standard hours and for any other hours in use, with the classes of
 *  each of the 7 days. */
export function timetable<T extends { slots: Slot[] }>(classes: T[]) {
  const empty = (start: string, end: string) => ({ start, end, days: DAYS.map((): T[] => []) });
  const rows = new Map(PERIODS.map((p) => [`${p.start}-${p.end}`, empty(p.start, p.end)]));
  for (const c of classes)
    for (const s of c.slots) {
      const key = `${s.start}-${s.end}`;
      const row = rows.get(key) ?? empty(s.start, s.end);
      row.days[s.weekday - 1].push(c);
      rows.set(key, row);
    }
  const sorted = [...rows].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, row]) => row);
  return PERIODS.map((p, i) => {
    const from = i ? PERIODS[i - 1].until : '00:00';
    return { ...p, rows: sorted.filter((r) => r.start >= from && r.start < p.until) };
  });
}

/** Slots → form lines, joining the days that share the same hours. */
export function groupSlots(slots: Slot[]): SlotGroup[] {
  const groups = new Map<string, SlotGroup>();
  for (const { weekday, start, end } of slots) {
    const key = `${start}-${end}`;
    const group = groups.get(key) ?? { days: [], start, end };
    group.days.push(weekday);
    groups.set(key, group);
  }
  return [...groups.values()];
}

export const flattenGroups = (groups: SlotGroup[]): Slot[] =>
  groups.flatMap(({ days, start, end }) => days.map((weekday) => ({ weekday, start, end })));

/** "T2, T4 18:00–19:30 · T7 08:00–09:30" */
export const slotText = (slots: Slot[]) =>
  groupSlots(slots)
    .map((g) => `${g.days.map((d) => DAYS[d - 1]).join(', ')} ${g.start}–${g.end}`)
    .join(' · ');

/** Today's index in DAYS, in Vietnam whatever the device's time zone. */
export function todayIndex(now = new Date()) {
  const day = new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(now);
  return ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(day);
}
