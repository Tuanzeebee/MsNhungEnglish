'use client';

import type { Box, Question } from './review';

const LETTERS = 'ABCD';
const field = 'w-full rounded-md border border-gray-300 px-3 py-2 text-[14px] text-brand-ink';

/** The question's area of the page scan, scaled to `width` (no natural size needed: CSS transform). */
export function PageSnippet({ url, box, width = 360 }: { url: string; box: Box; width?: number }) {
  const s = width / Math.max(box[2], 1);
  return (
    <div
      className="relative overflow-hidden rounded border border-gray-200 bg-white"
      style={{ width, height: box[3] * s }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- natural-size page scan, cropped by CSS */}
      <img
        src={url}
        alt="Vùng câu hỏi trên ảnh trang gốc"
        className="absolute max-w-none origin-top-left"
        style={{ left: -box[0] * s, top: -box[1] * s, transform: `scale(${s})` }}
      />
    </div>
  );
}

/** Edits one question: number in the book, prompt (not Part 1–2), option texts, the correct option, the explanation. */
export function QuestionEditor({
  label,
  part,
  question,
  numbered,
  onChange,
}: {
  label: string;
  part: number | null | undefined;
  question: Question;
  numbered: boolean; // the book's question numbers are known
  onChange: (q: Question) => void;
}) {
  const lettersOnly = part === 1 || part === 2;
  const set = (patch: Partial<Question>) => onChange({ ...question, ...patch });
  const setOption = (i: number, patch: Partial<Question['options'][number]>) =>
    set({ options: question.options.map((o, k) => (k === i ? { ...o, ...patch } : o)) });

  return (
    <fieldset className="space-y-2 min-w-0 flex-1">
      <legend className="text-[14px] font-extrabold text-brand-ink">{label}</legend>
      {numbered && (
        <label className="block text-[13px] text-body">
          Số câu{' '}
          <input
            type="number"
            min={1}
            max={200}
            value={question.number ?? ''}
            onChange={(e) => set({ number: e.target.value ? Number(e.target.value) : null })}
            className="ml-1 w-20 h-8 rounded-md border border-gray-300 px-2 text-brand-ink"
          />
        </label>
      )}
      {!lettersOnly && (
        <textarea
          aria-label={`${label}: đề bài`}
          className={field}
          rows={2}
          value={question.prompt}
          onChange={(e) => set({ prompt: e.target.value })}
        />
      )}
      <div className="space-y-1">
        {question.options.map((o, i) => (
          <div key={i} className="flex items-center gap-2">
            <label className="flex items-center gap-1 text-[14px] font-bold text-brand-ink shrink-0">
              <input
                type="radio"
                name={`${label}-correct`}
                checked={o.is_correct}
                onChange={() =>
                  set({ options: question.options.map((x, k) => ({ ...x, is_correct: k === i })) })
                }
              />
              {LETTERS[i] ?? i + 1}
              <span className="sr-only">là đáp án đúng</span>
            </label>
            {!lettersOnly && (
              <input
                aria-label={`${label}: lựa chọn ${LETTERS[i] ?? i + 1}`}
                className={field}
                value={o.content}
                onChange={(e) => setOption(i, { content: e.target.value })}
              />
            )}
            {!lettersOnly && question.options.length > 2 && (
              <button
                type="button"
                aria-label={`Xoá lựa chọn ${LETTERS[i] ?? i + 1}`}
                onClick={() => set({ options: question.options.filter((_, k) => k !== i) })}
                className="h-8 px-2 rounded-md text-[13px] text-body hover:text-red-600"
              >
                ✕
              </button>
            )}
          </div>
        ))}
        {!lettersOnly && question.options.length < 4 && (
          <button
            type="button"
            onClick={() =>
              set({ options: [...question.options, { content: '', is_correct: false }] })
            }
            className="text-[13px] font-bold text-brand"
          >
            + Thêm lựa chọn
          </button>
        )}
      </div>
      <textarea
        aria-label={`${label}: lời giải`}
        placeholder="Lời giải (không bắt buộc)"
        className={field}
        rows={1}
        value={question.explanation}
        onChange={(e) => set({ explanation: e.target.value })}
      />
    </fieldset>
  );
}
