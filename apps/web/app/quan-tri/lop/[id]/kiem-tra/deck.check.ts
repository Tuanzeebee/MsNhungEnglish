// Self-check for deck.ts: node --no-warnings "apps/web/app/quan-tri/lop/[id]/kiem-tra/deck.check.ts".
import assert from 'node:assert/strict';
import { move, position, reset, reverse, type Deck } from './deck.ts';

let d: Deck = { from: 21, to: 40, step: 0, reversed: false };
assert.equal(position(d), 21);
d = move(d, 1);
assert.equal(position(d), 22);
d = move(d, 100);
assert.equal(position(d), 40, 'stops at the last card');
d = move(d, -100);
assert.equal(position(d), 21, 'stops at the first card');
d = move(d, 5);
assert.equal(position(reset(d)), 21, 'reset goes back to the first card');

d = reverse(move(d, 3));
assert.equal(d.reversed, true);
assert.equal(position(d), 40, 'reading backwards starts at the last card');
d = move(d, 1);
assert.equal(position(d), 39);
assert.equal(position(reset(d)), 40, 'reset while reading backwards goes back to the last card');
assert.equal(position(reverse(d)), 21, 'reversing again starts from the first card');

const one: Deck = { from: 7, to: 7, step: 0, reversed: false };
assert.equal(position(move(one, 1)), 7);
console.log('deck.check.ts: ok');
