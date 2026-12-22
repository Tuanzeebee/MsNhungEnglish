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

/** The timetable by part of the day: the lessons that start in it, for each of the 7 days, earliest first. */
export function timetable<T extends { slots: Slot[] }>(classes: T[]) {
  const lessons = classes
    .flatMap((item) => item.slots.map((slot) => ({ item, slot })))
    .sort((a, b) => (a.slot.start < b.slot.start ? -1 : a.slot.start > b.slot.start ? 1 : 0));
  return PERIODS.map((p, i) => {
    const from = i ? PERIODS[i - 1].until : '00:00';
    const inPeriod = lessons.filter(({ slot }) => slot.start >= from && slot.start < p.until);
    return { ...p, days: DAYS.map((_, d) => inPeriod.filter((l) => l.slot.weekday === d + 1)) };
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

/** The lines of the class form: always one per standard lesson (maybe without days), then the other hours. */
export function formGroups(slots: Slot[]): SlotGroup[] {
  const groups = groupSlots(slots);
  const standard = PERIODS.map(
    ({ start, end }) =>
      groups.find((g) => g.start === start && g.end === end) ?? { days: [], start, end },
  );
  return [...standard, ...groups.filter((g) => !standard.includes(g))];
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
