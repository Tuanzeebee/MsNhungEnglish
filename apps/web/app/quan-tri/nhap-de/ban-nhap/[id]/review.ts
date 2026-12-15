import type { Schemas } from '@/lib/api';

export type Draft = Schemas['ImportDraft'];
export type Content = Schemas['ImportDraftContent'];
export type Flag = Schemas['ImportFlag'];
export type Section = Schemas['SectionInput'];
export type Question = Schemas['QuestionInput'];
export type Source = Schemas['ImportSource'];
export type Box = [number, number, number, number];

export const sectionPath = (si: number) => `sections[${si}]`;
export const questionPath = (si: number, qi: number) => `sections[${si}].questions[${qi}]`;
/** DOM id for a draft path, so a 422 key can scroll to its question. */
export const anchor = (path: string) => 'p-' + path.replace(/\W+/g, '-');

/** Flags an edit of the question resolves; missing_question / missing_file need "Đã kiểm tra". */
const EDIT_KINDS = new Set<Flag['kind']>([
  'low_conf',
  'answer_mismatch',
  'answer_missing',
  'option_count',
]);

export function clearOnEdit(flags: Flag[], path: string): Flag[] {
  return flags.filter((f) => !(f.path === path && EDIT_KINDS.has(f.kind)));
}

export function clearKind(flags: Flag[], path: string, kind: Flag['kind']): Flag[] {
  return flags.filter((f) => !(f.path === path && f.kind === kind));
}

/** The question or section path a 422 details key belongs to ("sections[2].questions[0].options" → question). */
export function ownerPath(key: string): string {
  return key.match(/^sections\[\d+\](?:\.questions\[\d+\])?/)?.[0] ?? '';
}

/** "1:05.3" / "65.3" → 65300 ms; null when not a time. */
export function parseTime(s: string): number | null {
  const m = s.trim().match(/^(?:(\d+):)?(\d+(?:\.\d+)?)$/);
  if (!m) return null;
  return Math.round((Number(m[1] ?? 0) * 60 + Number(m[2])) * 1000);
}

export function formatTime(ms: number | null | undefined): string {
  if (ms == null) return '';
  const s = ms / 1000;
  return `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
}
