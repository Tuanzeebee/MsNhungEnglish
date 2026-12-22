// Self-check for lib/ranges.ts: node --no-warnings apps/web/lib/ranges.check.ts (run by make test-web).
import assert from 'node:assert/strict';
import { nextRange, ranges, reviewChoices, withNext } from './ranges.ts';

assert.deepEqual(ranges(45, 20), [
  { from: 1, to: 20 },
  { from: 21, to: 40 },
  { from: 41, to: 45 },
]);
assert.deepEqual(ranges(40, 20), [
  { from: 1, to: 20 },
  { from: 21, to: 40 },
]);
assert.deepEqual(ranges(0, 20), []);
assert.deepEqual(nextRange(0, 20, 1200), { from: 1, to: 20 });
assert.deepEqual(nextRange(0, 30, 1200), { from: 1, to: 30 });
assert.deepEqual(nextRange(20, 20, 1200), { from: 21, to: 40 });
assert.deepEqual(nextRange(40, 20, 45), { from: 41, to: 45 });
assert.equal(nextRange(45, 20, 45), null);
assert.equal(nextRange(0, 20, 0), null);
// Next stretch on the 20-word grid: the chips stay as they are.
assert.deepEqual(withNext(ranges(45, 20), { from: 21, to: 40 }), ranges(45, 20));
assert.deepEqual(withNext(ranges(45, 20), null), ranges(45, 20));
// Off the grid (a 15-word session, a fixed mark): the exact next stretch gets its own chip, in order.
assert.deepEqual(withNext(ranges(60, 20), { from: 36, to: 55 }), [
  { from: 1, to: 20 },
  { from: 21, to: 40 },
  { from: 36, to: 55 },
  { from: 41, to: 60 },
]);

const check = (from: number, to: number, kind: string) => ({ from, to, kind });
assert.deepEqual(reviewChoices(0, []), { last: null, all: null });
assert.deepEqual(reviewChoices(20, [check(1, 20, 'normal')]), {
  last: { from: 1, to: 20 },
  all: null,
});
assert.deepEqual(
  reviewChoices(40, [check(1, 40, 'makeup'), check(21, 40, 'normal'), check(1, 20, 'normal')]),
  { last: { from: 21, to: 40 }, all: { from: 1, to: 40 } },
);
assert.deepEqual(reviewChoices(35, []), { last: null, all: { from: 1, to: 35 } }); // mark set by hand
console.log('ranges.check.ts: ok');
