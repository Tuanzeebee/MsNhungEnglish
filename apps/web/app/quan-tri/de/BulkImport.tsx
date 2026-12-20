'use client';

import { useState } from 'react';
import { errorMessage } from '@msnhung/api-client';
import { browserApi, type Schemas } from '@/lib/api';
import type { ExamInput, QuestionInput } from './form';

// Paste questions from Word. The server parses them (dry_run) so the rules match `make import-exam`.
export function BulkImport({
  meta,
  passage,
  onAdd,
}: {
  meta: ExamInput;
  passage: string;
  onAdd: (qs: QuestionInput[]) => void;
}) {
  const [text, setText] = useState('');
  const [preview, setPreview] = useState<Schemas['ImportResponse'] | null>(null);
  const [error, setError] = useState('');

  async function check() {
    setError('');
    const { data, error } = await browserApi.POST('/v1/exams/import', {
      body: {
        title: meta.title || 'Nháp',
        skill: meta.skill,
        level: meta.level,
        minutes: meta.minutes || 10,
        passage: passage || null,
        text,
        dry_run: true,
      },
    });
    if (!data) return setError(errorMessage(error));
    setPreview(data);
  }

  return (
    <details className="mt-4 rounded-xl border border-brand/30 bg-brand-soft">
      <summary className="cursor-pointer px-4 py-3 font-bold text-brand">
        Nhập nhanh nhiều câu (dán từ Word)
      </summary>
      <div className="px-4 pb-4">
        <p className="text-[13px] text-body">
          Mỗi câu cách nhau 1 dòng trống. Đánh dấu <b>*</b> trước đáp án đúng. Dòng &quot;Giải
          thích:&quot; không bắt buộc.
        </p>
        <textarea
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setPreview(null);
          }}
          rows={9}
          className="mt-2 w-full rounded-md border border-gray-300 p-3 text-[13px] font-mono bg-white"
          placeholder={
            '1. She ___ to school every day.\nA. go\n*B. goes\nC. going\nD. gone\nGiải thích: Chủ ngữ số ít → goes.\n\n2. I have lived here ___ 2019.\nA. for\n*B. since\nC. in\nD. from'
          }
        />
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={check}
            disabled={!text.trim()}
            className="h-9 px-4 rounded-md border border-brand text-brand bg-white font-bold text-[13px] disabled:opacity-50"
          >
            Kiểm tra
          </button>
          {preview && preview.questions.length > 0 && (
            <button
              type="button"
              onClick={() => {
                onAdd(preview.questions);
                setText('');
                setPreview(null);
              }}
              className="h-9 px-4 rounded-md bg-brand text-white font-bold text-[13px]"
            >
              Thêm {preview.questions.length} câu vào đề
            </button>
          )}
          {error && <span className="text-[13px] font-semibold text-red-600">{error}</span>}
        </div>
        {preview && (
          <div className="mt-3 text-[13px]">
            <p className="font-semibold text-green-700">Đọc được {preview.questions.length} câu.</p>
            {preview.errors.length > 0 && (
              <ul className="mt-1 list-disc pl-5 text-red-600">
                {preview.errors.map((e) => (
                  <li key={e.block}>
                    Khối {e.block}: {e.message}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </details>
  );
}
