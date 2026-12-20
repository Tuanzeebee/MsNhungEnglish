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
