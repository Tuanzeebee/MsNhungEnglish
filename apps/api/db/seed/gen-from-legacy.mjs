// Regenerates db/seed/sample.json from legacy-html/assets/js/data.js (read-only).
// Usage (from apps/api): node db/seed/gen-from-legacy.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const here = path.dirname(fileURLToPath(import.meta.url));
const legacy = path.resolve(here, '../../../../legacy-html/assets/js/data.js');

// data.js declares top-level consts; expose the two we need from the sandbox.
const ctx = { localStorage: { getItem: () => null, setItem() {} } };
vm.createContext(ctx);
vm.runInContext(`${readFileSync(legacy, 'utf8')}\n;globalThis.__out = { DEFAULT_EXAMS, VOCAB_SETS };`, ctx);
const { DEFAULT_EXAMS, VOCAB_SETS } = ctx.__out;

const exams = DEFAULT_EXAMS.map((e) => ({
  title: e.title,
  skill: e.skill,
  level: e.level,
  minutes: e.minutes,
  cover: e.cover,
  sections: [
    {
      passage: e.passage ?? null,
      audio_url: null,
      questions: e.questions.map((q) => ({
        prompt: q.q,
        explanation: q.explain ?? '',
        options: q.options.map((content, i) => ({ content, is_correct: i === q.answer })),
      })),
    },
  ],
}));

const vocabSets = VOCAB_SETS.map((s) => ({
  slug: s.id,
  title: s.title,
  icon: s.id,
  words: s.words.map((w) => ({
    word: w.w,
    ipa: w.ipa,
    part_of_speech: w.t,
    meaning: w.m,
    example: w.ex,
  })),
}));

const out = {
  _note: 'Dữ liệu mẫu (sample data) ported from legacy-html/assets/js/data.js. Not real student or teacher content.',
  exams,
  vocab_sets: vocabSets,
};
writeFileSync(path.join(here, 'sample.json'), JSON.stringify(out, null, 2) + '\n');
console.log(`wrote ${exams.length} exams, ${vocabSets.length} vocab sets`);
