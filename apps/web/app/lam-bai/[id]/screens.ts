import type { PublicExam } from '@/lib/api';

export type Section = PublicExam['sections'][number];
export type Question = Section['questions'][number];
/** What the student sees at once: one question, or a whole TOEIC group sharing audio or a text. */
export type Screen = { section: Section; questions: Question[] };

const GROUPED = new Set([3, 4, 6, 7]);

/** Splits the exam into screens, in order. `parts` (practice) keeps only those parts; empty = all. */
export function toScreens(sections: Section[], parts: number[]): Screen[] {
  return sections
    .filter((s) => !parts.length || (s.part != null && parts.includes(s.part)))
    .flatMap((section) => {
      if (!section.questions.length) return [];
      return section.part != null && GROUPED.has(section.part)
        ? [{ section, questions: section.questions }]
        : section.questions.map((q) => ({ section, questions: [q] }));
    });
}

/** Index of the section's first screen, -1 when it is not part of this attempt. */
export function screenOfSection(screens: Screen[], sectionId: number): number {
  return screens.findIndex((x) => x.section.id === sectionId);
}

export function hasListening(sections: Section[]): boolean {
  return sections.some((s) => s.part != null && s.part <= 4);
}

/** The last section whose audio has started at `ms` (exam mode follows it), null before the first.
 * A section with its own file (copied from another Test) is not on the exam's audio. */
export function sectionAt(sections: Section[], ms: number): Section | null {
  return (
    sections.findLast((s) => !s.audio_url && s.audio_start_ms != null && s.audio_start_ms <= ms) ??
    null
  );
}
