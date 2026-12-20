// Self-check for lib/ranges.ts: node --no-warnings apps/web/lib/ranges.check.ts (run by make test-web).
import assert from 'node:assert/strict';
import { nextRange, ranges } from './ranges.ts';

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
console.log('ranges.check.ts: ok');
