'use client';

import { useEffect, useRef, useState } from 'react';
import { errorMessage } from '@msnhung/api-client';
import { browserApi, type ExamSummary, type FullExam } from '@/lib/api';
import { copySections, groupLabel, input, type SectionInput } from './form';

/** Pick groups of questions from another exam and copy them into the one being edited. */
export function SourcePicker({
  exams,
  excludeId,
  onAdd,
  onClose,
}: {
  exams: ExamSummary[];
  excludeId: number | null;
  onAdd: (sections: SectionInput[], from: string) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [source, setSource] = useState<FullExam | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const latest = useRef(0); // the newest choice: an older exam that answers late is ignored

  // No close() on cleanup: it fires "close", which would unmount the picker again (React runs effects
  // twice in development). An open dialog removed from the page is gone anyway.
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);

  async function choose(id: number) {
    const mine = ++latest.current;
    setSource(null);
    setPicked(new Set());
    setError('');
    if (!id) return setLoading(false);
    setLoading(true);
    const { data, error } = await browserApi
      .GET('/v1/manage/exams/{id}', { params: { path: { id } } })
      .catch(() => ({ data: undefined, error: undefined }));
    if (mine !== latest.current) return;
    setLoading(false);
    if (!data)
      return setError(error ? errorMessage(error) : 'Không tải được đề, vui lòng thử lại.');
    setSource(data);
  }

  const toggle = (id: number) =>
    setPicked((p) => {
      const n = new Set(p);
      if (!n.delete(id)) n.add(id);
      return n;
    });
  const parts = [...new Set((source?.sections ?? []).map((s) => s.part).filter((p) => p != null))];
  const pickPart = (part: number) =>
    setPicked(
      (p) =>
        new Set([
          ...p,
          ...(source?.sections ?? []).filter((s) => s.part === part).map((s) => s.id),
        ]),
    );

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby="source-title"
      className="m-0 sm:m-auto w-full h-full max-w-none max-h-none sm:h-auto sm:max-h-[85vh] sm:max-w-[720px] sm:rounded-2xl bg-white p-0 backdrop:bg-brand-ink/50"
    >
      <div className="flex h-full flex-col sm:max-h-[85vh]">
        <div className="flex items-center justify-between gap-3 border-b border-gray-200 px-5 py-4">
          <h2 id="source-title" className="text-[18px] font-extrabold text-brand-ink">
            Lấy câu từ đề có sẵn
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="text-[14px] font-bold text-body hover:text-brand"
          >
            Đóng
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">
          <label className="block">
            <span className="text-[13px] font-bold text-brand-ink">Đề nguồn</span>
            <select
              defaultValue=""
              onChange={(e) => choose(Number(e.target.value))}
              className={input}
            >
              <option value="">Chọn một đề…</option>
              {exams
                .filter((e) => e.id !== excludeId)
                .map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.title} ({e.question_count} câu)
                  </option>
                ))}
            </select>
          </label>
          {loading && <p className="mt-4 text-[14px] text-body">Đang tải đề…</p>}
          {error && (
            <p role="alert" className="mt-4 text-[14px] font-semibold text-red-600">
              {error}
            </p>
          )}
          {source && (
            <>
              {parts.length > 0 && (
                <div className="mt-4 flex flex-wrap gap-2">
                  {parts.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => pickPart(p)}
                      className="h-8 px-3 rounded-md border border-brand text-brand text-[13px] font-bold hover:bg-brand-soft"
                    >
                      Chọn cả Part {p}
                    </button>
                  ))}
                </div>
              )}
              <ul className="mt-4 space-y-2">
                {source.sections.map((s, i) => (
                  <li key={s.id}>
                    <label className="flex gap-3 rounded-lg border border-gray-200 p-3 cursor-pointer hover:border-brand/50">
                      <input
                        type="checkbox"
                        checked={picked.has(s.id)}
                        onChange={() => toggle(s.id)}
                        className="mt-1 w-4 h-4 shrink-0 accent-brand"
                      />
                      <span className="min-w-0">
                        <span className="block text-[14px] font-bold text-brand-ink">
                          {groupLabel(s, i)}
                        </span>
                        <span className="block text-[13px] text-body truncate">
                          {(s.passage || s.questions[0]?.prompt || '').slice(0, 80)}
                        </span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        <div className="border-t border-gray-200 px-5 py-4">
          <button
            type="button"
            disabled={!source || picked.size === 0}
            onClick={() => source && onAdd(copySections(source, [...picked]), source.title)}
            className="w-full h-11 rounded-md bg-brand text-white font-extrabold hover:bg-brand-dark disabled:opacity-50"
          >
            Thêm {picked.size} nhóm vào đề
          </button>
        </div>
      </div>
    </dialog>
  );
}
