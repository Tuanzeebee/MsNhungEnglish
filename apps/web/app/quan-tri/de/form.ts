import type { FullExam, Schemas } from '@/lib/api';

export type ExamInput = Schemas['ExamInput'];
export type SectionInput = Schemas['SectionInput'];
export type QuestionInput = Schemas['QuestionInput'];

export const SKILLS: Schemas['Skill'][] = [
  'Grammar',
  'Vocabulary',
  'Reading',
  'Listening',
  'Writing',
  'TOEIC',
];
export const LEVELS: Schemas['Level'][] = ['Cơ bản', 'Trung cấp', 'Nâng cao'];
export const COVERS: { c: Schemas['Cover']; cls: string }[] = [
  { c: 'blue', cls: 'bg-tint-blue' },
  { c: 'mint', cls: 'bg-tint-mint' },
  { c: 'peach', cls: 'bg-tint-peach' },
  { c: 'cream', cls: 'bg-tint-cream' },
];
export const input =
  'mt-1 w-full h-11 rounded-lg border border-gray-300 px-3 text-[14px] bg-white focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand/15';

export const blankQuestion = (): QuestionInput => ({
  prompt: '',
  explanation: '',
  options: [0, 1, 2, 3].map((i) => ({ content: '', is_correct: i === 0 })),
});
export const blankExam = (): ExamInput => ({
  title: '',
  skill: 'Grammar',
  level: 'Cơ bản',
  minutes: 10,
  cover: 'blue',
  visibility: 'public',
  published: true,
  price_vnd: 0,
  sections: [{ passage: '', audio_url: '', questions: [blankQuestion()] }],
});

export function toInput(e: FullExam): ExamInput {
  return {
    title: e.title,
    skill: e.skill,
    level: e.level,
    minutes: e.minutes,
    cover: e.cover,
    visibility: e.visibility,
    audio_url: e.audio_url,
    published: e.published,
    price_vnd: e.price_vnd,
    sale_blurb: e.sale_blurb,
    pdf_url: e.pdf_url,
    // Keep the TOEIC fields (from the ETS import) so saving here does not drop them.
    sections: e.sections.map((s) => ({
      passage: s.passage ?? '',
      audio_url: s.audio_url ?? '',
      part: s.part,
      image_urls: s.image_urls,
      audio_start_ms: s.audio_start_ms,
      audio_end_ms: s.audio_end_ms,
      transcript: s.transcript,
      questions: s.questions.map((q) => ({
        number: q.number,
        prompt: q.prompt,
        explanation: q.explanation,
        options: q.options.map((o) => ({ content: o.content, is_correct: o.is_correct })),
      })),
    })),
  };
}

// Empty passage/audio → null, so the API stores NULL rather than ''.
export function toPayload(f: ExamInput): ExamInput {
  return {
    ...f,
    sections: f.sections.map((s) => ({
      ...s,
      passage: s.passage?.trim() || null,
      audio_url: s.audio_url?.trim() || null,
    })),
  };
}

type FullSection = FullExam['sections'][number];

/** "Part 7 · Câu 147–149"; without a part "Nhóm 3 · Câu 5". Numbers: the book's, else the position. */
export function groupLabel(s: FullSection, index: number): string {
  const ns = s.questions.map((q) => q.number ?? q.position);
  const span = ns.length > 1 ? `${ns[0]}–${ns[ns.length - 1]}` : `${ns[0] ?? ''}`;
  return `${s.part ? `Part ${s.part}` : `Nhóm ${index + 1}`} · Câu ${span}`;
}

/**
 * Copies of the chosen groups, in the source exam's order, ready to add to a form. A group cut from the
 * test's audio (marks, no audio of its own) takes the source exam's audio, so it still plays its clip.
 */
export function copySections(src: FullExam, sectionIds: number[]): SectionInput[] {
  const chosen = new Set(sectionIds);
  return src.sections
    .filter((s) => chosen.has(s.id))
    .map((s) => ({
      passage: s.passage ?? '',
      audio_url: s.audio_url || (s.audio_start_ms != null && src.audio_url ? src.audio_url : ''),
      part: s.part,
      image_urls: [...s.image_urls],
      audio_start_ms: s.audio_start_ms,
      audio_end_ms: s.audio_end_ms,
      transcript: s.transcript,
      questions: s.questions.map((q) => ({
        number: q.number,
        prompt: q.prompt,
        explanation: q.explanation,
        options: q.options.map((o) => ({ content: o.content, is_correct: o.is_correct })),
      })),
    }));
}

/** Listening groups (Part 1–4) with no audio: a copy from a test whose audio was never cut into marks. */
export const silentListening = (sections: SectionInput[]): number =>
  sections.filter((s) => s.part != null && s.part <= 4 && !s.audio_url).length;

/** A mixed exam is numbered by position: two Tests both have a question 147. */
export function withoutNumbers(f: ExamInput): ExamInput {
  return {
    ...f,
    sections: f.sections.map((s) => ({
      ...s,
      questions: s.questions.map((q) => ({ ...q, number: undefined })),
    })),
  };
}
