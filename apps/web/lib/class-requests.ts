import type { Schemas } from './api';

export type ClassRequest = Schemas['ClassRequest'];

export const STATUS: Record<ClassRequest['status'], { label: string; tone: string }> = {
  pending: { label: 'Đang chờ', tone: 'bg-tint-cream text-brand-ink' },
  approved: { label: 'Đã duyệt', tone: 'bg-tint-mint text-brand-ink' },
  rejected: { label: 'Bị từ chối', tone: 'bg-tint-peach text-brand-ink' },
};

/** "2026-12-20" → "20/12/2026". */
export function formatDay(day: string): string {
  const [y, m, d] = day.split('-');
  return `${d}/${m}/${y}`;
}

/** "Học ghép ngày 20/12/2026" or "Chuyển hẳn". */
export function kindText(r: Pick<ClassRequest, 'kind' | 'visit_date'>): string {
  return r.kind === 'visit' && r.visit_date
    ? `Học ghép ngày ${formatDay(r.visit_date)}`
    : 'Chuyển hẳn';
}

/** Today's date in the browser's time zone, as YYYY-MM-DD (the min of a date input). */
export function localToday(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
