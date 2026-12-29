/** A stretch of a class's word bank, by word number (1-based, both ends included). */
export type Range = { from: number; to: number };

/** The word bank cut into stretches of `size` words: 1–20, 21–40, …; the last one may be shorter. */
export function ranges(total: number, size: number): Range[] {
  const out: Range[] = [];
  for (let from = 1; from <= total; from += size)
    out.push({ from, to: Math.min(from + size - 1, total) });
  return out;
}

/** The words the next normal check covers, or null once the class has checked every word. */
export function nextRange(progress: number, size: number, total: number): Range | null {
  if (progress >= total) return null;
  return { from: progress + 1, to: Math.min(progress + size, total) };
}

/** The chips a student picks from: the grid, plus the exact next stretch when it is off the grid (e.g. 36–55). */
export function withNext(all: Range[], next: Range | null): Range[] {
  if (!next || all.some((r) => r.from === next.from && r.to === next.to)) return all;
  return [...all, next].sort((a, b) => a.from - b.from || a.to - b.to);
}

/** One-tap reviews: the last normal check (`sessions` is newest first) and everything up to the mark. */
export function reviewChoices(progress: number, sessions: (Range & { kind: string })[]) {
  const s = sessions.find((x) => x.kind === 'normal');
  const last = s ? { from: s.from, to: s.to } : null;
  const all = progress > 0 ? { from: 1, to: progress } : null;
  // After the first check the two are the same words: show one.
  return { last, all: all && last?.from === 1 && last.to === all.to ? null : all };
}
