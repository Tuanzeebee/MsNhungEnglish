// Self-check for schedule.ts: node --no-warnings apps/web/lib/schedule.check.ts (run by make test-web).
import assert from 'node:assert/strict';
import { flattenGroups, groupSlots, slotText, timetable, todayIndex } from './schedule.ts';

const slot = (weekday: number, start: string, end: string) => ({ weekday, start, end });
const a = { name: 'A', slots: [slot(1, '18:00', '19:30'), slot(3, '18:00', '19:30')] };
const b = { name: 'B', slots: [slot(1, '18:00', '19:30'), slot(7, '12:00', '13:30')] };
const c = { name: 'C', slots: [slot(6, '17:30', '19:00'), slot(6, '08:00', '09:30')] };

const [morning, afternoon, evening] = timetable([a, b, c, { name: 'D', slots: [] }]);
assert.deepEqual(
  [morning, afternoon, evening].map((p) => [p.name, p.rows.map((r) => r.start)]),
  [
    ['Sáng', ['07:00', '08:00']],
    ['Chiều', ['12:00', '13:00', '17:30']],
    ['Chiều tối', ['18:00', '18:00']],
  ],
);
assert.deepEqual(evening.rows[0].days, [[a, b], [], [a], [], [], [], []]);
assert.deepEqual(afternoon.rows[0].days[6], [b]);
assert.deepEqual(
  timetable([]).map((p) => p.rows.map((r) => `${r.start}-${r.end}`)),
  [['07:00-10:00'], ['13:00-16:00'], ['18:00-21:00']],
);

assert.deepEqual(groupSlots(a.slots), [{ days: [1, 3], start: '18:00', end: '19:30' }]);
assert.deepEqual(flattenGroups(groupSlots(a.slots)), a.slots);
assert.equal(slotText(c.slots), 'T7 17:30–19:00 · T7 08:00–09:30');

// 2026-12-20 is a Sunday; 17:30 UTC is already Monday in Vietnam.
assert.equal(todayIndex(new Date('2026-12-20T10:00:00Z')), 6);
assert.equal(todayIndex(new Date('2026-12-20T17:30:00Z')), 0);
