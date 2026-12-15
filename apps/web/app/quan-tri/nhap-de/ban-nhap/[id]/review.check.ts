// Self-check for the review screen's pure rules: node review.check.ts (run by make test-web).
import assert from 'node:assert/strict';
import { clearKind, clearOnEdit, formatTime, ownerPath, parseTime, type Flag } from './review.ts';

const q = 'sections[2].questions[0]';
const flags: Flag[] = [
  { path: q, kind: 'low_conf', message: '' },
  { path: q, kind: 'answer_mismatch', message: '' },
  { path: 'sections[2]', kind: 'missing_photo', message: '' },
  { path: '', kind: 'missing_question', message: '' },
];
assert.deepEqual(
  clearOnEdit(flags, q).map((f) => f.kind),
  ['missing_photo', 'missing_question'],
);
assert.deepEqual(
  clearKind(flags, 'sections[2]', 'missing_photo').map((f) => f.kind),
  ['low_conf', 'answer_mismatch', 'missing_question'],
);
assert.equal(ownerPath('sections[2].questions[0].options'), q);
assert.equal(ownerPath('sections[4].audio_start_ms'), 'sections[4]');
assert.equal(ownerPath('title'), '');
assert.equal(parseTime('1:05.3'), 65300);
assert.equal(parseTime('7'), 7000);
assert.equal(parseTime('1:x'), null);
assert.equal(formatTime(65300), '1:05.3');
assert.equal(formatTime(null), '');
console.log('review.check.ts: ok');
