import type { ExamSummary, Schemas } from '@/lib/api';

export type ExamFilter = {
  q: string;
  skill: Schemas['Skill'] | 'all';
  status: 'all' | 'published' | 'draft';
};

/** Lower case without accents, so "de so 1" finds "Đề số 1". NFD does not split "đ", hence the replace. */
export function normalize(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ')
    .trim();
}

export function filterExams(exams: ExamSummary[], f: ExamFilter): ExamSummary[] {
  const q = normalize(f.q);
  return exams.filter(
    (e) =>
      (f.skill === 'all' || e.skill === f.skill) &&
      (f.status === 'all' || e.published === (f.status === 'published')) &&
      (!q || normalize(e.title).includes(q)),
  );
}
