// Self-check for the exam runner's pure rules: node runner.check.ts (run by make test-web).
import assert from 'node:assert/strict';
import {
  belongsTo,
  clearProgress,
  isExpired,
  keepKnown,
  loadProgress,
  saveProgress,
  type Progress,
} from './progress.ts';
import { hasListening, screenOfSection, sectionAt, toScreens, type Section } from './screens.ts';

let nextId = 1;
const section = (part: number | null, count: number) =>
  ({
    id: nextId++,
    part,
    questions: Array.from({ length: count }, () => ({ id: nextId++ })),
  }) as unknown as Section;
const sizes = (sections: Section[], parts: number[] = []) =>
  toScreens(sections, parts).map((s) => s.questions.length);

assert.deepEqual(sizes([section(7, 3)]), [3]);
assert.deepEqual(sizes([section(3, 3)]), [3]);
assert.deepEqual(sizes([section(5, 3)]), [1, 1, 1]);
assert.deepEqual(sizes([section(null, 2)]), [1, 1]);
assert.deepEqual(sizes([section(3, 3), section(5, 2), section(7, 4)], [5]), [1, 1]);
assert.deepEqual(sizes([section(6, 0), section(1, 1)]), [1]);
const exam = [section(1, 1), section(5, 2), section(7, 4)];
assert.equal(screenOfSection(toScreens(exam, []), exam[2].id), 3);
assert.equal(screenOfSection(toScreens(exam, [5]), exam[2].id), -1);
assert.equal(hasListening(exam), true);
assert.equal(hasListening(exam.slice(1)), false);

const marked = [
  { ...section(1, 1), audio_start_ms: 5000 },
  { ...section(2, 1), audio_start_ms: 9000 },
  section(5, 1), // Reading has no mark
];
assert.equal(sectionAt(marked, 4999), null);
assert.equal(sectionAt(marked, 5000), marked[0]);
assert.equal(sectionAt(marked, 60_000), marked[1]);

// Saved work
const memory = new Map<string, string>();
const store = {
  getItem: (k: string) => memory.get(k) ?? null,
  setItem: (k: string, v: string) => void memory.set(k, v),
  removeItem: (k: string) => void memory.delete(k),
};
const fails = () => {
  throw new Error('blocked');
};
const blocked = { getItem: fails, setItem: fails, removeItem: fails };
const saved: Progress = {
  v: 1,
  userId: 7,
  attemptId: 42,
  mode: 'practice',
  parts: [3, 5],
  deadline: 1_000_000,
  answers: { 11: 111, 12: 121 },
  flags: [12, 13],
  screen: 4,
  audioAt: 61.5,
};
saveProgress(store, 1, saved);
saveProgress(store, 2, { ...saved, attemptId: 43 });
assert.deepEqual(loadProgress(store, 1), saved);
assert.equal(loadProgress(store, 2)?.attemptId, 43);
clearProgress(store, 1);
assert.equal(loadProgress(store, 1), null);
assert.equal(loadProgress(store, 2)?.attemptId, 43);
for (const bad of ['{', 'null', '[]', JSON.stringify({ ...saved, v: 2 }), '{"v":1}']) {
  store.setItem('msnhung.attempt.9', bad);
  assert.equal(loadProgress(store, 9), null, bad);
}
assert.equal(loadProgress(blocked, 1), null);
saveProgress(blocked, 1, saved);
clearProgress(blocked, 1);

assert.equal(belongsTo(saved, 7), true);
assert.equal(belongsTo(saved, 8), false);
assert.equal(isExpired(saved, saved.deadline + 120_000), false);
assert.equal(isExpired(saved, saved.deadline + 120_001), true);
const kept = keepKnown(saved, new Set([12]));
assert.deepEqual([kept.answers, kept.flags, kept.attemptId], [{ 12: 121 }, [12], 42]);
console.log('runner.check.ts: ok');
