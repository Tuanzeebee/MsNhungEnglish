'use client';

import { useState, type ReactNode } from 'react';
import { Icon } from '@/components/Icon';
import { Modal } from '@/components/Modal';
import { LETTERS } from '@/lib/format';

// Shared look of the admin pages. Every button is at least 40px high, so it is easy to hit on a phone.
const base =
  'inline-flex items-center justify-center gap-2 rounded-lg font-bold text-[14px] text-center transition-colors disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand';

export const field =
  'h-11 rounded-lg border border-gray-300 px-3 text-[14px] bg-white focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand/15';
export const area =
  'w-full rounded-lg border border-gray-300 p-3 text-[14px] text-brand-ink bg-white focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand/15';
export const card = 'rounded-2xl border border-brand-sky bg-white shadow-sm';

export const primary = `${base} min-h-11 px-5 bg-brand text-white hover:bg-brand-dark`;
export const outline = `${base} min-h-11 px-4 border border-brand/40 bg-white text-brand hover:border-brand hover:bg-brand-soft`;
export const quiet = `${base} min-h-11 px-4 border border-gray-300 bg-white text-brand-ink hover:bg-gray-50`;
/** Opens a confirmation: outlined, so it never looks like the main action. */
export const danger = `${base} min-h-10 px-3 border border-danger/30 bg-white text-danger hover:border-danger hover:bg-danger/5`;
const dangerSolid = `${base} min-h-11 px-5 bg-danger text-white hover:bg-danger/90`;

/** Smaller buttons for the rows of a list. */
export const rowBtn = `${base} min-h-10 px-3 border border-brand/30 bg-brand-soft text-brand hover:bg-brand-sky`;

type Question = {
  title: string;
  body: ReactNode;
  action: string; // the label of the button that goes ahead
  tone?: 'danger' | 'primary';
  /** Returns an error to show in the dialog, or nothing when done. */
  run: () => void | string | Promise<void | string>;
};

/**
 * Asks before anything that cannot be undone: `ask({...})` opens the dialog, `dialog` goes once in the page.
 * Never put `dialog` in markup rendered twice (table + phone list): the hidden copy would block the page.
 */
export function useConfirm() {
  const [question, setQuestion] = useState<Question | null>(null);
  return {
    ask: setQuestion,
    dialog: question && <ConfirmDialog {...question} onClose={() => setQuestion(null)} />,
  };
}

function ConfirmDialog({
  title,
  body,
  action,
  tone = 'danger',
  run,
  onClose,
}: Question & { onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function go() {
    setBusy(true);
    setError('');
    let failed: void | string;
    try {
      failed = await run();
    } catch {
      failed = 'Không kết nối được máy chủ, vui lòng thử lại.';
    }
    if (!failed) return onClose();
    setBusy(false);
    setError(failed);
  }

  return (
    <Modal title={title} onClose={onClose} locked={busy} narrow>
      <div className="mt-3 text-[15px] font-normal leading-relaxed text-body wrap-anywhere">
        {body}
      </div>
      {error && (
        <p role="alert" className="mt-3 text-[14px] font-bold text-danger">
          {error}
        </p>
      )}
      <div className="mt-6 flex flex-wrap justify-end gap-3">
        {/* First, so it has the focus when the dialog opens: Enter by accident deletes nothing. */}
        <button
          type="button"
          disabled={busy}
          // A native close gives the focus back to the button that opened the dialog.
          onClick={(e) => e.currentTarget.closest('dialog')?.close()}
          className={`${quiet} max-sm:flex-1`}
        >
          Hủy
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={go}
          className={`${tone === 'danger' ? dangerSolid : primary} max-sm:flex-1`}
        >
          {busy ? 'Đang xử lý…' : action}
        </button>
      </div>
    </Modal>
  );
}

/** One answer of a question: tap the letter to mark it correct; removing one with text in it asks first. */
export function AnswerRow({
  index,
  name,
  content,
  correct,
  lettersOnly,
  label,
  onCorrect,
  onContent,
  onRemove,
}: {
  index: number;
  name: string; // the radio group: one per question
  content: string;
  correct: boolean;
  lettersOnly?: boolean; // the answer is only printed in the book (TOEIC Part 1–2)
  label: string;
  onCorrect: () => void;
  onContent: (v: string) => void;
  onRemove?: () => void;
}) {
  const { ask, dialog } = useConfirm();
  const letter = LETTERS[index] ?? String(index + 1);

  function remove() {
    if (!onRemove) return;
    if (!content.trim()) return onRemove();
    ask({
      title: `Xóa đáp án ${letter}?`,
      body: (
        <>
          “{content}” sẽ bị xóa.
          {correct && ' Đây đang là đáp án đúng, xóa xong cô nhớ chọn lại đáp án đúng.'}
        </>
      ),
      action: 'Xóa đáp án',
      run: onRemove,
    });
  }

  return (
    <div className="flex items-center gap-2">
      <label
        title="Bấm để chọn làm đáp án đúng"
        className={`grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-full border-2 text-[15px] font-extrabold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand ${
          correct
            ? 'border-green-700 bg-green-700 text-white'
            : 'border-gray-300 bg-white text-brand-ink hover:border-green-700'
        }`}
      >
        <input
          type="radio"
          name={name}
          checked={correct}
          onChange={onCorrect}
          aria-label={`${label}: ${letter} là đáp án đúng`}
          className="sr-only"
        />
        {letter}
      </label>
      {!lettersOnly && (
        <input
          value={content}
          onChange={(e) => onContent(e.target.value)}
          aria-label={`${label}: đáp án ${letter}`}
          placeholder={`Đáp án ${letter}`}
          className={`${field} min-w-0 flex-1 text-brand-ink ${correct ? 'border-green-700! bg-tint-mint/50!' : ''}`}
        />
      )}
      {onRemove && (
        <button
          type="button"
          onClick={remove}
          aria-label={`${label}: xóa đáp án ${letter}`}
          title="Xóa đáp án này"
          className="ml-1 grid h-11 w-11 shrink-0 place-items-center rounded-lg text-gray-500 hover:bg-danger/10 hover:text-danger focus-visible:outline-2 focus-visible:outline-danger sm:ml-3"
        >
          <Icon name="trash" className="h-5 w-5" />
        </button>
      )}
      {dialog}
    </div>
  );
}
