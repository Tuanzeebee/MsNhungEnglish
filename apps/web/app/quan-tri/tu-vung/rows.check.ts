// Self-check for rows.ts: node --no-warnings apps/web/app/quan-tri/tu-vung/rows.check.ts (run by make test-web).
import assert from 'node:assert/strict';
import {
  appendRows,
  badKeys,
  blankRows,
  changesOf,
  countChanges,
  isBlank,
  matchKeys,
  problems,
  oneLine,
  rowsOf,
  setCell,
  vocabFileType,
  type Saved,
} from './rows.ts';

const w = (id: number, word: string, meaning: string): Saved => ({
  id,
  word,
  meaning,
  family: '',
  part_of_speech: '',
  ipa: '',
  example: '',
});
const saved = [w(1, 'go', 'đi'), w(2, 'come', 'đến')];
const rows = rowsOf(saved);
assert.equal(countChanges(changesOf(saved, rows)), 0);

const see = rowsOf([{ word: 'see', meaning: 'thấy' }]);
const c = changesOf(saved, [{ ...rows[0]!, meaning: ' đi lại ' }, ...see, ...blankRows(2)]);
assert.deepEqual(c.update, [w(1, 'go', 'đi lại')]); // exactly the API's fields: no React key
assert.deepEqual(c.delete, [2]);
assert.deepEqual(c.add, [
  { word: 'see', meaning: 'thấy', family: '', part_of_speech: '', ipa: '', example: '' },
]);
assert.equal(countChanges(c), 3);
assert.deepEqual(changesOf(saved, [{ ...rows[0]!, word: 'go ' }, rows[1]!]).update, []); // only a trailing space

assert.equal(isBlank(blankRows(1)[0]!), true);
assert.equal(isBlank({ ...rows[0]!, word: '', meaning: '' }), false); // a stored word is never "blank"
assert.deepEqual(problems(blankRows(1)[0]!), {});
assert.deepEqual(problems(rowsOf([{ word: 'go' }])[0]!), { meaning: 'Thiếu nghĩa' });
assert.deepEqual(problems({ ...rows[0]!, word: ' ', meaning: '' }), {
  word: 'Thiếu từ',
  meaning: 'Thiếu nghĩa',
});
const long = (ch: string, n: number) => rowsOf([{ word: 'a', meaning: ch.repeat(n) }])[0]!;
assert.deepEqual(problems(long('ă', 501)), { meaning: 'Tối đa 500 ký tự' });
assert.deepEqual(problems(long('😀', 500)), {}); // counted like Go runes
assert.deepEqual([...badKeys([...rows, ...see, long('ă', 501)])].length, 1);

assert.equal(appendRows([...rows, ...blankRows(10)], [{ word: 'x', meaning: 'y' }]).length, 3);
assert.deepEqual([...matchKeys(rows, ' ĐẾN')], [rows[1]!.key]);
assert.deepEqual([...matchKeys(rows, 'GO')], [rows[0]!.key]);
assert.equal(new Set([...blankRows(5), ...rowsOf(saved)].map((r) => r.key)).size, 7);
assert.deepEqual(oneLine(w(1, 'go', 'đi \r\n lại')), w(1, 'go', 'đi lại'));

const [r] = rowsOf([{ word: 'go', meaning: 'đi', ipa: '/ɡəʊ/', ai: ['meaning', 'ipa'] }]);
assert.deepEqual(setCell(r!, 'ipa', '/goʊ/').ai, ['meaning']); // the teacher's text now, not the AI's
assert.equal(setCell(r!, 'ipa', '/goʊ/').ipa, '/goʊ/');
assert.deepEqual(setCell(r!, 'word', 'goes').ai, ['meaning', 'ipa']);
assert.equal('ai' in changesOf([], [r!]).add[0]!, false); // the API refuses unknown fields
assert.equal(vocabFileType('Unit 5.PDF'), 'application/pdf');
assert.match(vocabFileType('unit.docx')!, /wordprocessingml/);
assert.equal(vocabFileType('unit.doc'), null);
assert.equal(vocabFileType('pdf'), null);
console.log('rows.check.ts: ok');
