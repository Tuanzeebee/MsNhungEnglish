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
  'mt-1 w-full h-10 rounded-md border border-gray-300 px-3 text-[14px] bg-white focus:outline-none focus:border-brand';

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
