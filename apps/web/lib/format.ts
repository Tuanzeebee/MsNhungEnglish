export const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

/** 125 → "2 phút 5 giây" */
export function formatDuration(seconds: number): string {
  return `${Math.floor(seconds / 60)} phút ${seconds % 60} giây`;
}

/** 125 → "02:05" */
export function formatClock(seconds: number): string {
  const s = Math.max(0, seconds);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export function scoreColor(correct: number, total: number): string {
  const p = total ? correct / total : 0;
  return p >= 0.7 ? 'text-green-700' : p >= 0.5 ? 'text-amber-800' : 'text-red-600';
}
