'use client';

import { useId } from 'react';
import { Icon } from '@/components/Icon';
import { AnswerRow, area, danger, rowBtn } from '../ui';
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
    <div className="rounded-xl border border-gray-200 bg-gray-50 p-4">
      <div className="flex items-center justify-between gap-3">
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
              className="ml-1 w-20 h-11 rounded-lg border border-gray-300 bg-white px-2"
            />
          </label>
        ) : (
          <h3 className="text-[16px] font-extrabold text-brand">Câu {n}</h3>
        )}
        <button type="button" onClick={onRemove} className={danger}>
          <Icon name="trash" className="h-4 w-4" /> Xóa câu
        </button>
      </div>
      <textarea
        value={q.prompt}
        onChange={(e) => onChange({ ...q, prompt: e.target.value })}
        rows={2}
        aria-label={`Câu ${n}: nội dung câu hỏi`}
        placeholder="Nội dung câu hỏi"
        className={`${area} mt-3`}
      />
      <p className="mt-3 text-[13px] text-body">
        Bấm vào chữ cái để chọn <b className="text-green-700">đáp án đúng</b>.
      </p>
      <div className="mt-2 space-y-2">
        {q.options.map((o, k) => (
          <AnswerRow
            key={k}
            index={k}
            name={radioName}
            label={`Câu ${n}`}
            content={o.content}
            correct={o.is_correct}
            onCorrect={() => setOpt(k, { is_correct: true })}
            onContent={(content) => setOpt(k, { content })}
            onRemove={
              q.options.length > 2
                ? () => onChange({ ...q, options: q.options.filter((_, i) => i !== k) })
                : undefined
            }
          />
        ))}
      </div>
      {q.options.length < 6 && (
        <button
          type="button"
          onClick={() =>
            onChange({ ...q, options: [...q.options, { content: '', is_correct: false }] })
          }
          className={`${rowBtn} mt-3`}
        >
          <Icon name="plus" className="h-4 w-4" /> Thêm đáp án
        </button>
      )}
      <textarea
        rows={2}
        aria-label={`Câu ${n}: giải thích`}
        value={q.explanation}
        onChange={(e) => onChange({ ...q, explanation: e.target.value })}
        placeholder="Giải thích (không bắt buộc)"
        className={`${area} mt-3`}
      />
    </div>
  );
}
