/** An unfinished attempt kept in this browser, so a reload does not lose the answers. */
export type Progress = {
  v: 1;
  userId: number;
  attemptId: number;
  mode: 'exam' | 'practice';
  parts: number[];
  deadline: number; // local clock, ms
  answers: Record<number, number>; // question id → option id
  flags: number[];
  screen: number;
  audioAt: number; // seconds into the exam audio
};

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Same as attempt.Grace in the API: how long after the deadline a submit is still accepted. */
export const GRACE_MS = 120_000;

const key = (examId: number) => `msnhung.attempt.${examId}`;

// Storage can be blocked or full: the student then simply works without a saved copy.
export function saveProgress(store: Store, examId: number, p: Progress): void {
  try {
    store.setItem(key(examId), JSON.stringify(p));
  } catch {}
}

export function clearProgress(store: Store, examId: number): void {
  try {
    store.removeItem(key(examId));
  } catch {}
}

export function loadProgress(store: Store, examId: number): Progress | null {
  try {
    const p = JSON.parse(store.getItem(key(examId)) ?? 'null') as Partial<Progress> | null;
    const valid =
      p?.v === 1 &&
      [p.userId, p.attemptId, p.deadline, p.screen, p.audioAt].every(Number.isFinite) &&
      (p.mode === 'exam' || p.mode === 'practice') &&
      Array.isArray(p.parts) &&
      Array.isArray(p.flags) &&
      typeof p.answers === 'object' &&
      p.answers !== null;
    return valid ? (p as Progress) : null;
  } catch {
    return null;
  }
}

export function belongsTo(p: Progress, userId: number): boolean {
  return p.userId === userId;
}

export function isExpired(p: Progress, now: number): boolean {
  return now > p.deadline + GRACE_MS;
}

/** Drops answers and flags of questions that are no longer in the exam. */
export function keepKnown(p: Progress, questionIds: Set<number>): Progress {
  return {
    ...p,
    answers: Object.fromEntries(
      Object.entries(p.answers).filter(([id]) => questionIds.has(Number(id))),
    ),
    flags: p.flags.filter((id) => questionIds.has(id)),
  };
}
