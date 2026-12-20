'use client';

import { useState } from 'react';

const PARTS = [1, 2, 3, 4, 5, 6, 7];
const PART_LABEL: Record<number, string> = {
  1: 'Mô tả tranh',
  2: 'Hỏi – đáp',
  3: 'Hội thoại',
  4: 'Bài nói',
  5: 'Điền câu',
  6: 'Điền đoạn văn',
  7: 'Đọc hiểu',
};

export type Mode = 'exam' | 'practice';

/** Intro of a TOEIC exam: "Thi thật" (whole test, timed, audio once) or "Ôn luyện" (chosen parts). */
export function ToeicModePicker({
  minutes,
  total,
  available,
  listening,
  onStart,
}: {
  minutes: number;
  total: number;
  available: number[]; // parts present in this exam
  listening: boolean; // false for a Reading-only exam: nothing to hear
  onStart: (mode: Mode, parts: number[]) => void;
}) {
  const [parts, setParts] = useState<number[]>(available);
  const toggle = (p: number) =>
    setParts((cur) =>
      cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p].sort((a, b) => a - b),
    );

  return (
    <div className="mt-8 grid sm:grid-cols-2 gap-4 text-left">
      <div className="rounded-xl border-2 border-brand p-5 flex flex-col">
        <p className="text-[18px] font-extrabold text-brand-ink">Thi thật</p>
        <p className="mt-1 text-[14px] text-body">
          {total} câu · {minutes} phút
          {listening
            ? '. Audio phát một lần, không tua lại, giống phòng thi.'
            : ', có đồng hồ đếm giờ.'}
        </p>
        <div className="mt-auto pt-4">
          <button
            type="button"
            onClick={() => onStart('exam', [])}
            className="w-full h-11 rounded-md bg-brand text-white font-extrabold hover:bg-brand-dark"
          >
            Bắt đầu thi
          </button>
        </div>
      </div>
      <div className="rounded-xl border-2 border-gray-200 p-5 flex flex-col">
        <p className="text-[18px] font-extrabold text-brand-ink">Ôn luyện</p>
        <p className="mt-1 text-[14px] text-body">
          Không giới hạn giờ{listening && ', nghe lại từng câu'}. Chọn Part muốn luyện:
        </p>
        <fieldset className="mt-3 grid grid-cols-2 gap-2 text-[13px] font-semibold text-brand-ink">
          <legend className="sr-only">Chọn Part</legend>
          {PARTS.filter((p) => available.includes(p)).map((p) => (
            <label key={p} className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={parts.includes(p)}
                onChange={() => toggle(p)}
                className="w-4 h-4 accent-brand"
              />
              Part {p} · {PART_LABEL[p]}
            </label>
          ))}
        </fieldset>
        <button
          type="button"
          onClick={() => onStart('practice', parts)}
          disabled={parts.length === 0}
          className="mt-4 h-11 rounded-md border-2 border-brand text-brand font-extrabold hover:bg-brand-soft disabled:opacity-40"
        >
          Bắt đầu ôn luyện
        </button>
      </div>
    </div>
  );
}
