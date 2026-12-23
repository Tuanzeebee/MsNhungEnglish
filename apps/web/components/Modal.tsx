'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';

/** A modal dialog, open for as long as it is rendered. */
export function Modal({
  title,
  onClose,
  locked = false,
  narrow = false,
  children,
}: {
  title: string;
  onClose: () => void;
  locked?: boolean; // a request is running: Esc does not close it
  narrow?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog?.open) dialog?.showModal();
    // Next keeps the page you leave in the DOM, hidden: a dialog still open there would block the next page.
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      // "close" arrives late: ignore it when the effect has opened the dialog again (Strict Mode).
      onClose={() => !ref.current?.open && onClose()}
      onCancel={(e) => locked && e.preventDefault()}
      aria-labelledby={titleId}
      className={`m-auto w-[calc(100%-1.5rem)] ${narrow ? 'max-w-[460px]' : 'max-w-[640px]'} rounded-2xl bg-white p-5 text-left md:p-6 backdrop:bg-brand-ink/50`}
    >
      <h2 id={titleId} className="text-[20px] font-extrabold text-brand-ink wrap-anywhere">
        {title}
      </h2>
      {children}
    </dialog>
  );
}
