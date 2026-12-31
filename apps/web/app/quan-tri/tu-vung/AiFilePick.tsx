'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useId, useState } from 'react';
import { Icon } from '@/components/Icon';
import { browserApi, errorText } from '@/lib/api';
import { putUpload } from '@/lib/upload-image';
import { outline } from '../ui';
import { vocabFileType } from './rows';
import type { Guard } from './useUnsaved';

const MAX_MB = 20; // as in apps/ocr-worker/worker/vocab_import.py

/** What is wrong with a picked file, or ''. */
function problem(file: File): string {
  if (/\.doc$/i.test(file.name)) return 'Mở file bằng Word rồi lưu thành .docx hoặc PDF.';
  if (!vocabFileType(file.name)) return 'Chỉ đọc được file PDF hoặc Word (.docx).';
  if (file.size === 0) return 'File trống.';
  if (file.size > MAX_MB << 20) return `File lớn hơn ${MAX_MB} MB.`;
  return '';
}

/** Hands a PDF or Word file to the AI, then opens the page that shows what it read. */
export function AiFilePick({ deckId, guard }: { deckId?: number; guard: Guard }) {
  const router = useRouter();
  const hint = useId();
  const [enabled, setEnabled] = useState(true); // until the server says otherwise; it refuses the file as well
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    browserApi
      .GET('/v1/manage/vocab-imports')
      .then(({ data }) => data && setEnabled(data.ai_enabled))
      .catch(() => {});
  }, []);

  async function send(file: File): Promise<string | void> {
    try {
      const blob = new Blob([file], { type: vocabFileType(file.name) ?? '' });
      const { key } = await putUpload(blob, false);
      const { data, error } = await browserApi.POST('/v1/manage/vocab-imports', {
        body: { file_name: file.name, key },
      });
      if (!data) return errorText(error);
      router.push(
        `/quan-tri/tu-vung/doc-file/${data.id}${deckId === undefined ? '' : `?kho=${deckId}`}`,
      );
    } catch (e) {
      // putUpload throws a message for the teacher; a TypeError is the browser's "Failed to fetch".
      return e instanceof TypeError
        ? 'Không kết nối được máy chủ, vui lòng thử lại.'
        : (e as Error).message;
    }
  }

  async function pick(file: File) {
    const wrong = problem(file);
    setError(wrong);
    if (wrong) return;
    setBusy(true);
    setError((await guard(() => send(file))) ?? '');
    setBusy(false);
  }

  return (
    <div className="max-w-full">
      <label
        className={`${outline} has-[:focus-visible]:outline-2 ${enabled && !busy ? 'cursor-pointer' : 'cursor-not-allowed opacity-50'}`}
      >
        <Icon name="doc" className="h-4 w-4" />
        {busy ? 'Đang tải lên…' : 'PDF / Word bằng AI'}
        <input
          type="file"
          accept=".pdf,.docx,.doc"
          className="sr-only"
          disabled={!enabled || busy}
          aria-describedby={hint}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = ''; // so the same file can be picked again after a correction
            if (file) void pick(file);
          }}
        />
      </label>
      <p id={hint} className="mt-1 text-[12px] text-body">
        {enabled
          ? 'Nội dung file được gửi cho OpenAI để đọc.'
          : 'Chưa cài khóa AI, nhờ kỹ thuật thêm.'}
      </p>
      {error && (
        <p role="alert" className="mt-1 text-[13px] font-bold text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
