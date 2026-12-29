// Self-check for schedule.ts: node --no-warnings apps/web/lib/schedule.check.ts (run by make test-web).
import assert from 'node:assert/strict';
import {
  flattenGroups,
  formGroups,
  groupSlots,
  slotText,
  timetable,
  todayIndex,
} from './schedule.ts';

const slot = (weekday: number, start: string, end: string) => ({ weekday, start, end });
const a = { name: 'A', slots: [slot(1, '18:00', '19:30'), slot(3, '18:00', '19:30')] };
const b = { name: 'B', slots: [slot(1, '18:00', '19:30'), slot(7, '12:00', '13:30')] };
const c = { name: 'C', slots: [slot(6, '17:30', '19:00'), slot(6, '08:00', '09:30')] };

const names = timetable([c, a, b, { name: 'D', slots: [] }]).map((p) => [
  p.name,
  p.days.map((lessons) => lessons.map((l) => `${l.item.name} ${l.slot.start}`)),
]);
assert.deepEqual(names, [
  ['Sáng', [[], [], [], [], [], ['C 08:00'], []]],
  ['Chiều', [[], [], [], [], [], ['C 17:30'], ['B 12:00']]],
  ['Chiều tối', [['A 18:00', 'B 18:00'], [], ['A 18:00'], [], [], [], []]],
]);
const late = { name: 'E', slots: [slot(1, '19:00', '20:00')] };
assert.deepEqual(
  timetable([late, a])[2].days[0].map((l) => l.item),
  [a, late],
);
assert.equal(timetable([]).length, 3);

assert.deepEqual(groupSlots(a.slots), [{ days: [1, 3], start: '18:00', end: '19:30' }]);
assert.deepEqual(flattenGroups(groupSlots(a.slots)), a.slots);
const mixed = [slot(2, '18:00', '21:00'), slot(4, '17:00', '18:30')];
assert.deepEqual(formGroups(mixed), [
  { days: [], start: '07:00', end: '10:00' },
  { days: [], start: '13:00', end: '16:00' },
  { days: [2], start: '18:00', end: '21:00' },
  { days: [4], start: '17:00', end: '18:30' },
]);
assert.deepEqual(flattenGroups(formGroups(mixed)), mixed);
assert.equal(slotText(c.slots), 'T7 17:30–19:00 · T7 08:00–09:30');

// 2026-12-20 is a Sunday; 17:30 UTC is already Monday in Vietnam.
assert.equal(todayIndex(new Date('2026-12-20T10:00:00Z')), 6);
assert.equal(todayIndex(new Date('2026-12-20T17:30:00Z')), 0);
