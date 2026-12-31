import { browserApi, errorText, type Schemas } from '@/lib/api';

/** The words of a pasted table or a .csv, complete or not, and what could not be read. */
export type Table = { words: Schemas['VocabWordInput'][]; warnings: string[] };

/** Where the AI is with a file, for the teacher. */
export function importStatus(i: Schemas['VocabImport']): string {
  const unit = /\.docx$/i.test(i.file_name) ? 'phần' : 'trang';
  switch (i.status) {
    case 'queued': // an error here says why it waits and until when
      return i.error ?? 'Đang chờ tới lượt. Máy đọc lần lượt từng file.';
    case 'running':
      return i.total
        ? `Đang đọc ${unit} ${Math.min(i.done + 1, i.total)} / ${i.total}`
        : 'Đang mở file…';
    case 'ready':
      return `Đọc xong ${i.word_count} từ, chờ cô xem`;
    default:
      return i.error ?? 'Không đọc được file.';
  }
}

export const isReading = (i: Schemas['VocabImport']): boolean =>
  i.status === 'queued' || i.status === 'running';

/** Reads a tab, comma or semicolon separated table; throws an Error with a message for the teacher. */
export async function readTable(text: string): Promise<Table> {
  const { data, error } = await browserApi
    .POST('/v1/manage/vocab-sets/parse', { body: { text } })
    .catch(() => {
      throw new Error('Không kết nối được máy chủ, vui lòng thử lại.');
    });
  if (!data) throw new Error(errorText(error));
  return {
    words: data.words,
    warnings: data.errors.map((e) => `Dòng ${e.row}: ${e.message}`),
  };
}

export async function readCsv(file: File): Promise<Table> {
  const text = await file.text();
  // Excel's plain "CSV" loses the Vietnamese letters: what is not UTF-8 decodes to U+FFFD.
  if (text.includes('\uFFFD'))
    throw new Error(
      'File không phải UTF-8 nên chữ tiếng Việt bị hỏng. Trong Excel chọn Lưu thành → CSV UTF-8 rồi chọn lại file.',
    );
  return readTable(text);
}
