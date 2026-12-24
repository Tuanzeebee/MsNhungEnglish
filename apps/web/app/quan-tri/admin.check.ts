// Self-check for the admin's pure helpers: node admin.check.ts (run by make test-web).
import assert from 'node:assert/strict';
import type { ExamSummary, FullExam } from '@/lib/api';
import {
  copySections,
  groupLabel,
  silentListening,
  toInput,
  toPayload,
  withoutNumbers,
  type ExamInput,
} from './de/form.ts';
import { filterExams, normalize } from './list.ts';

// --- list.ts ---
assert.equal(normalize('  Đề  Số 1 '), 'de so 1');
assert.equal(normalize('ĐÁP ÁN'), 'dap an');

const ex = (id: number, title: string, skill: string, published: boolean) =>
  ({ id, title, skill, published }) as ExamSummary;
const exams = [
  ex(4, 'Đề số 2 – Thì hiện tại', 'Grammar', true),
  ex(3, 'Đề ETS 2023 – Test 3', 'TOEIC', true),
  ex(2, 'Đề số 1 – Từ vựng', 'Vocabulary', false),
  ex(1, 'TOEIC luyện Part 5', 'TOEIC', false),
];
const ids = (xs: ExamSummary[]) => xs.map((e) => e.id);
const all = { q: '', skill: 'all', status: 'all' } as const;

assert.deepEqual(ids(filterExams(exams, all)), [4, 3, 2, 1]);
assert.deepEqual(ids(filterExams(exams, { ...all, q: 'de so' })), [4, 2]);
assert.deepEqual(ids(filterExams(exams, { ...all, q: 'TỪ VỰNG' })), [2]);
assert.deepEqual(ids(filterExams(exams, { ...all, skill: 'TOEIC' })), [3, 1]);
assert.deepEqual(ids(filterExams(exams, { ...all, status: 'draft' })), [2, 1]);
assert.deepEqual(ids(filterExams(exams, { ...all, status: 'published' })), [4, 3]);
assert.deepEqual(ids(filterExams(exams, { q: 'toeic', skill: 'TOEIC', status: 'draft' })), [1]);
assert.deepEqual(ids(filterExams(exams, { ...all, q: 'khong co' })), []);

// --- de/form.ts: copying groups from another exam ---
const opt = (id: number, ok: boolean) => ({ id, content: `opt ${id}`, is_correct: ok });
const q = (id: number, number: number | null, prompt = `Q${id}`) => ({
  id,
  position: id,
  number,
  prompt,
  explanation: `Giải thích ${id}`,
  options: [
    opt(id * 10, false),
    opt(id * 10 + 1, true),
    opt(id * 10 + 2, false),
    opt(id * 10 + 3, false),
  ],
});
const media = {
  image_urls: [] as string[],
  audio_start_ms: null,
  audio_end_ms: null,
  transcript: '',
};
const src = {
  id: 3,
  title: 'Test 3',
  audio_url: 'https://x/test3.mp3',
  sections: [
    {
      id: 31,
      part: 1,
      passage: null,
      audio_url: null,
      ...media,
      audio_start_ms: 0,
      audio_end_ms: 4000,
      questions: [q(1, 1, '')],
    },
    {
      id: 33,
      part: 3,
      passage: null,
      audio_url: null,
      ...media,
      audio_start_ms: 9000,
      audio_end_ms: 20000,
      transcript: 'M: Hi',
      questions: [q(32, 32), q(33, 33), q(34, 34)],
    },
    {
      id: 34,
      part: 4,
      passage: null,
      audio_url: 'https://x/own.mp3',
      ...media,
      audio_start_ms: 1,
      audio_end_ms: 2,
      questions: [q(71, 71)],
    },
    {
      id: 37,
      part: 7,
      passage: 'Welcome e-mail',
      audio_url: null,
      ...media,
      image_urls: ['https://x/p7.jpg'],
      questions: [q(147, 147), q(148, 148), q(149, 149)],
    },
    { id: 50, part: null, passage: null, audio_url: null, ...media, questions: [q(5, null)] },
  ],
} as unknown as FullExam;
const before = structuredClone(src);

const [p1, p3, p4, p7] = copySections(src, [37, 31, 33, 34]); // returned in the source's order
assert.deepEqual([p1.part, p3.part, p4.part, p7.part], [1, 3, 4, 7]);
assert.equal(p1.questions[0].prompt, ''); // Part 1 keeps its part, so its empty prompt stays valid
assert.equal(p3.audio_url, 'https://x/test3.mp3'); // marks without own audio: the source exam's audio
assert.deepEqual([p3.audio_start_ms, p3.audio_end_ms, p3.transcript], [9000, 20000, 'M: Hi']);
assert.equal(p4.audio_url, 'https://x/own.mp3'); // own audio kept
assert.deepEqual([p7.passage, p7.image_urls], ['Welcome e-mail', ['https://x/p7.jpg']]);
assert.deepEqual(p7.questions[1], {
  number: 148,
  prompt: 'Q148',
  explanation: 'Giải thích 148',
  options: [
    { content: 'opt 1480', is_correct: false },
    { content: 'opt 1481', is_correct: true },
    { content: 'opt 1482', is_correct: false },
    { content: 'opt 1483', is_correct: false },
  ],
});
p7.questions[0].prompt = 'changed';
p7.image_urls!.push('https://x/new.jpg');
assert.deepEqual(src, before); // a copy: editing it leaves the source alone

const form = {
  title: 'Mix',
  sections: [{ questions: [{ number: 101, prompt: 'a', explanation: '', options: [] }] }, p7],
} as unknown as ExamInput;
const plain = withoutNumbers(form);
assert.ok(plain.sections.every((s) => s.questions.every((x) => x.number == null)));
assert.equal(plain.sections[1].questions[1].prompt, 'Q148');
assert.equal(plain.title, 'Mix');

assert.equal(groupLabel(src.sections[3], 3), 'Part 7 · Câu 147–149');
assert.equal(groupLabel(src.sections[1], 1), 'Part 3 · Câu 32–34');
assert.equal(groupLabel(src.sections[0], 0), 'Part 1 · Câu 1');
assert.equal(groupLabel(src.sections[4], 4), 'Nhóm 5 · Câu 5');

// A copied Part 1–4 group that ends up with no audio is counted, so the teacher is told.
const sec = (part: number | null, audio_url: string) => ({ part, audio_url, questions: [] });
assert.equal(
  silentListening([sec(2, ''), sec(3, 'https://x/a.mp3'), sec(5, ''), sec(null, ''), sec(4, '')]),
  2,
);
assert.equal(
  silentListening(
    copySections(
      src,
      src.sections.map((s) => s.id),
    ),
  ),
  0,
);

console.log('admin.check.ts: ok');

// --- de/form.ts: saving an exam for sale must not lose its price or PDF ---
const sale = { price_vnd: 50000, sale_blurb: 'Mô tả', pdf_url: 'http://s3/private/a.pdf' };
const resaved = toPayload(toInput({ ...src, ...sale } as unknown as FullExam));
assert.deepEqual(
  { price_vnd: resaved.price_vnd, sale_blurb: resaved.sale_blurb, pdf_url: resaved.pdf_url },
  sale,
);
