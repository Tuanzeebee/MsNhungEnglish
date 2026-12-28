import { useEffect, useRef } from 'react';
import type { Screen } from './screens';

/** Every question number, split by TOEIC part. The outlined ones are on screen now. */
export function QuestionPalette({
  screens,
  current,
  answers,
  flags,
  onGo,
}: {
  screens: Screen[];
  current: number;
  answers: Record<number, number>;
  flags: Set<number>;
  onGo: (screen: number, questionId: number) => void;
}) {
  const groups = new Map<number | null, { id: number; number: number; screen: number }[]>();
  screens.forEach((s, screen) => {
    const part = s.section.part ?? null;
    const list = groups.get(part) ?? [];
    list.push(...s.questions.map((q) => ({ id: q.id, number: q.number, screen })));
    groups.set(part, list);
  });

  // On wide screens the list scrolls by itself: keep the current numbers in view. Set by hand,
  // because scrollIntoView would also move the page.
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    const now = el?.querySelector<HTMLElement>('[aria-current]');
    if (!el || !now) return;
    const top = now.getBoundingClientRect().top - el.getBoundingClientRect().top;
    if (top < 0 || top > el.clientHeight - 60) el.scrollTop += top - el.clientHeight / 2;
  }, [current]);

  return (
    <div
      ref={box}
      className="-mx-1 mt-3 space-y-3 p-1 lg:max-h-[calc(100vh-20rem)] lg:overflow-y-auto"
    >
      {[...groups].map(([part, items]) => (
        <div key={part ?? 0}>
          {part != null && <p className="mb-1.5 text-[12px] font-bold text-body">Part {part}</p>}
          <div className="grid grid-cols-6 sm:grid-cols-10 lg:grid-cols-5 gap-2">
            {items.map((x) => {
              const cls = flags.has(x.id)
                ? 'bg-amber-400 text-solid border-amber-400'
                : answers[x.id]
                  ? 'bg-brand text-white border-brand'
                  : 'border-gray-300 text-brand-ink';
              return (
                <button
                  key={x.id}
                  onClick={() => onGo(x.screen, x.id)}
                  aria-label={`Câu ${x.number}`}
                  aria-current={x.screen === current || undefined}
                  className={`h-11 rounded-md border text-[13px] font-bold ${cls} ${x.screen === current ? 'ring-2 ring-offset-1 ring-brand' : ''}`}
                >
                  {x.number}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
