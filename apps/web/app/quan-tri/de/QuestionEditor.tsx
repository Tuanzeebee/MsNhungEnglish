'use client';

import { useId } from 'react';
import { LETTERS } from '@/lib/format';
import type { QuestionInput } from './form';

export function QuestionEditor({
  n,
  q,
  numbered,
  onChange,
  onRemove,
}: {
  n: number;
  q: QuestionInput;
  numbered: boolean; // the exam uses the book's question numbers
  onChange: (q: QuestionInput) => void;
  onRemove: () => void;
}) {
  const radioName = useId();
  const setOpt = (k: number, patch: Partial<QuestionInput['options'][number]>) =>
    onChange({
      ...q,
      options: q.options.map((o, i) =>
        i === k ? { ...o, ...patch } : patch.is_correct ? { ...o, is_correct: false } : o,
      ),
    });
  return (
    <div className="rounded-lg bg-gray-50 p-4">
      <div className="flex items-center justify-between">
        {numbered ? (
          <label className="text-[13px] font-bold text-brand">
            Số câu{' '}
            <input
              type="number"
              min={1}
              max={200}
              value={q.number ?? ''}
              onChange={(e) =>
                onChange({ ...q, number: e.target.value ? Number(e.target.value) : null })
              }
              className="ml-1 w-20 h-8 rounded-md border border-gray-300 bg-white px-2"
            />
          </label>
        ) : (
          <p className="text-[13px] font-bold text-brand">Câu {n}</p>
        )}
        <button onClick={onRemove} className="text-[12px] font-bold text-red-600">
          Xóa câu
        </button>
      </div>
      <textarea
        value={q.prompt}
        onChange={(e) => onChange({ ...q, prompt: e.target.value })}
        rows={2}
        placeholder="Nội dung câu hỏi"
        className="mt-2 w-full rounded-md border border-gray-300 p-2 text-[14px] bg-white"
      />
      <div className="mt-2 space-y-2">
        {q.options.map((o, k) => (
          <div key={k} className="flex items-center gap-2">
            <input
              type="radio"
              name={radioName}
              checked={o.is_correct}
              onChange={() => setOpt(k, { is_correct: true })}
              aria-label={`Đáp án đúng ${LETTERS[k]}`}
              className="w-4 h-4 accent-green-600"
            />
            <span className="w-5 text-[13px] font-bold text-brand-ink">{LETTERS[k]}.</span>
            <input
              value={o.content}
              onChange={(e) => setOpt(k, { content: e.target.value })}
              className="flex-1 h-9 rounded-md border border-gray-300 px-2 text-[14px] bg-white"
            />
            {q.options.length > 2 && (
              <button
                onClick={() => onChange({ ...q, options: q.options.filter((_, i) => i !== k) })}
                aria-label="Xóa đáp án"
                className="text-gray-400 hover:text-red-600 px-1"
              >
                ✕
              </button>
            )}
          </div>
        ))}
      </div>
      {q.options.length < 6 && (
        <button
          onClick={() =>
            onChange({ ...q, options: [...q.options, { content: '', is_correct: false }] })
          }
          className="mt-2 text-[12px] font-bold text-brand"
        >
          + Thêm đáp án
        </button>
      )}
      <input
        value={q.explanation}
        onChange={(e) => onChange({ ...q, explanation: e.target.value })}
        placeholder="Giải thích (không bắt buộc)"
        className="mt-2 w-full h-9 rounded-md border border-gray-300 px-2 text-[13px] bg-white"
      />
    </div>
  );
}
