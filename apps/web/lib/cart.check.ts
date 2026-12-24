// Self-check for the cart and money helpers: node cart.check.ts (run by make test-web).
import assert from 'node:assert/strict';
import { count, EMPTY, parseCart, toggle } from './cart.ts';
import { vnd } from './shop.ts';

assert.deepEqual(parseCart(null), EMPTY);
for (const bad of ['{', 'null', '[]', '3', '{"examIds":"x"}'])
  assert.deepEqual(parseCart(bad), EMPTY);
assert.deepEqual(parseCart('{"examIds":["x",1,1,-2,1.5],"bundleIds":[3],"coupon":5}'), {
  examIds: [1],
  bundleIds: [3],
  coupon: '',
});

const one = toggle(EMPTY, 'examIds', 7);
assert.deepEqual(one.examIds, [7]);
assert.deepEqual(EMPTY.examIds, [], 'toggle must not change its input');
assert.deepEqual(toggle(one, 'examIds', 7), EMPTY);
assert.equal(count(toggle(one, 'bundleIds', 7)), 2);

assert.equal(vnd(50000), '50.000đ');
assert.equal(vnd(1250000), '1.250.000đ');
assert.equal(vnd(0), '0đ');
console.log('cart.check.ts: ok');
