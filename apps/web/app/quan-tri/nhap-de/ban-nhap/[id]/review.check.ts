// Self-check for the review screen's pure rules: node review.check.ts (run by make test-web).
import assert from 'node:assert/strict';
import {
  clearKind,
  clearOnEdit,
  formatTime,
  ownerPath,
  parseTime,
  partLabel,
  withNumbers,
  type Content,
  type Flag,
} from './review.ts';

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

// Older drafts keep the printed numbers only in sources.
const draft = (numbers: (number | undefined)[], own: (number | undefined)[] = []) =>
  ({
    exam: { sections: [{ part: 5, questions: [{ number: own[0] }, { number: own[1] }] }] },
    sources: numbers.map((number, question) => ({ section: 0, question, number })),
  }) as unknown as Content;
const numbersOf = (c: Content) => c.exam.sections[0].questions.map((x) => x.number);
assert.deepEqual(numbersOf(withNumbers(draft([131, 132]))), [131, 132]);
assert.deepEqual(numbersOf(withNumbers(draft([131, 132], [140, undefined]))), [140, 132]);
assert.deepEqual(numbersOf(withNumbers(draft([131, undefined]))), [undefined, undefined]);

// A group without a Part: TOEIC still asks the teacher, any other exam just numbers it.
assert.equal(partLabel(3, 'TOEIC', 32), 'Part 3');
assert.equal(partLabel(null, 'TOEIC', 32), 'Chưa rõ Part');
assert.equal(partLabel(null, 'Grammar', 1), 'Nhóm câu 1');
assert.equal(partLabel(undefined, 'Vocabulary', 4), 'Nhóm câu 4');

console.log('review.check.ts: ok');
