// The rows of the word grid, without React: rows.check.ts runs this file in plain Node.

export type FieldKey = 'word' | 'meaning' | 'family' | 'part_of_speech' | 'ipa' | 'example';
type Fields = Record<FieldKey, string>;

export const FIELDS: { key: FieldKey; label: string }[] = [
  { key: 'word', label: 'Từ' },
  { key: 'meaning', label: 'Nghĩa' },
  { key: 'family', label: 'Họ của từ' },
  { key: 'part_of_speech', label: 'Từ loại' },
  { key: 'ipa', label: 'Phiên âm' },
  { key: 'example', label: 'Ví dụ' },
];

const MAX_CELL = 500; // characters, as in internal/vocab/parse.go

/**
 * A row being edited. `key` is its React key; `id` is set when the word is already in the bank; `ai` names the cells
 * the AI wrote because the file had nothing there.
 */
export type Row = Fields & { key: number; id?: number; ai?: FieldKey[] };
/** A word as the server has it. */
export type Saved = Fields & { id: number };
export type Changes = { update: Saved[]; delete: number[]; add: Fields[] };
type Words = (Partial<Fields> & { id?: number; ai?: FieldKey[] })[];

let nextKey = -1; // new rows count down; a stored word keeps its id, so a filter survives a save

function pick(get: (key: FieldKey) => string): Fields {
  return Object.fromEntries(FIELDS.map(({ key }) => [key, get(key)])) as Fields;
}
const trimmed = (row: Fields): Fields => pick((k) => row[k].trim());

/** An <input> drops line breaks and glues the words around them: older banks may have some, so make them spaces. */
export const oneLine = <T extends Fields>(w: T): T => ({
  ...w,
  ...pick((k) => w[k].replace(/\s*[\r\n]+\s*/g, ' ')),
});

export const rowsOf = (words: Words): Row[] =>
  words.map((w) => ({
    ...pick((k) => w[k] ?? ''),
    key: w.id ?? nextKey--,
    ...(w.id === undefined ? {} : { id: w.id }),
    ...(w.ai?.length ? { ai: w.ai } : {}),
  }));

export const blankRows = (n: number): Row[] => rowsOf(Array.from({ length: n }, () => ({})));

/** The row with one cell typed over: that cell is the teacher's now, not the AI's. */
export const setCell = (row: Row, field: FieldKey, value: string): Row => ({
  ...row,
  [field]: value,
  ...(row.ai && { ai: row.ai.filter((f) => f !== field) }),
});

/** Nothing typed yet. A stored word that was emptied is not blank: it has to be deleted on purpose. */
export const isBlank = (row: Row): boolean =>
  row.id === undefined && FIELDS.every(({ key }) => row[key].trim() === '');

/** What stops a row from being saved, by field; the server checks the same. */
export function problems(row: Row): Partial<Fields> {
  if (isBlank(row)) return {};
  const found: Partial<Fields> = {};
  for (const { key } of FIELDS)
    if ([...row[key].trim()].length > MAX_CELL) found[key] = `Tối đa ${MAX_CELL} ký tự`;
  if (row.word.trim() === '') found.word = 'Thiếu từ';
  if (row.meaning.trim() === '') found.meaning = 'Thiếu nghĩa';
  return found;
}

export const badKeys = (rows: Row[]): Set<number> =>
  new Set(rows.filter((r) => Object.keys(problems(r)).length > 0).map((r) => r.key));

const fold = (s: string) => s.normalize('NFC').toLowerCase();

/** The rows whose word or meaning contains the query. */
export function matchKeys(rows: Row[], query: string): Set<number> {
  const q = fold(query.trim());
  return new Set(
    rows.filter((r) => fold(r.word).includes(q) || fold(r.meaning).includes(q)).map((r) => r.key),
  );
}

/** What one save sends to the server. */
export function changesOf(saved: Saved[], rows: Row[]): Changes {
  const before = new Map(saved.map((w) => [w.id, w]));
  const changes: Changes = { update: [], delete: [], add: [] };
  for (const row of rows) {
    if (isBlank(row)) continue;
    const now = trimmed(row);
    if (row.id === undefined) {
      changes.add.push(now);
      continue;
    }
    const old = before.get(row.id);
    before.delete(row.id);
    if (!old || FIELDS.some(({ key }) => old[key] !== now[key]))
      changes.update.push({ id: row.id, ...now });
  }
  changes.delete = [...before.keys()];
  return changes;
}

export const countChanges = (c: Changes): number =>
  c.update.length + c.delete.length + c.add.length;

/** Adds words after the last row with something in it. */
export function appendRows(rows: Row[], words: Words): Row[] {
  return [...rows.slice(0, rows.findLastIndex((r) => !isBlank(r)) + 1), ...rowsOf(words)];
}

const FILE_TYPES = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

/** The type of a file the AI can read, or null. By name: without Office installed the browser knows no .docx. */
export function vocabFileType(name: string): (typeof FILE_TYPES)[keyof typeof FILE_TYPES] | null {
  const ext = /\.(pdf|docx)$/i.exec(name)?.[1]?.toLowerCase();
  return ext ? FILE_TYPES[ext as keyof typeof FILE_TYPES] : null;
}
