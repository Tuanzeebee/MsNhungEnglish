// Self-check for the admin's pure helpers: node admin.check.ts (run by make test-web).
import assert from 'node:assert/strict';
import type { ExamSummary } from '@/lib/api';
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

console.log('admin.check.ts: ok');
