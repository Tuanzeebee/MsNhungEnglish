'use client';

import { Children, useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from './Icon';

const EVERY = 10_000; // ms between automatic moves
const button =
  'grid h-10 w-10 place-items-center rounded-full border border-brand text-brand bg-white hover:bg-brand-soft';

/** Width of one card with its gap. */
function stepOf(el: HTMLElement) {
  const [a, b] = el.children as unknown as HTMLElement[];
  return b ? b.offsetLeft - a.offsetLeft : 0;
}

/** On the repeated cards: jump to the same place among the real ones. */
function rewind(el: HTMLElement, count: number) {
  const round = stepOf(el) * count;
  if (el.children.length > count && el.scrollLeft >= round - 8)
    el.scrollTo({ left: el.scrollLeft - round, behavior: 'instant' });
}

function move(el: HTMLElement, count: number, dir: 1 | -1) {
  rewind(el, count);
  const step = stepOf(el);
  if (dir < 0 && el.scrollLeft <= 8) el.scrollTo({ left: step * count, behavior: 'instant' });
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.scrollTo({ left: el.scrollLeft + dir * step, behavior: still ? 'instant' : 'smooth' });
}

/**
 * A row of cards to swipe (3 / 2 / 1 at a time) that moves one card every 10 seconds and never ends: the cards
 * are repeated once after the last, and once a full round has passed the row jumps back, unseen, to the real ones.
 */
export function Carousel({ label, children }: { label: string; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLUListElement>(null);
  const [loop, setLoop] = useState(false); // off when the cards do not even fill the row
  const [paused, setPaused] = useState(false);
  const [touched, setTouched] = useState(0); // a move by hand restarts the 10 seconds
  const cards = Children.toArray(children);
  const count = cards.length;

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const measure = () => setLoop(count > 1 && stepOf(el) * count >= el.clientWidth);
    const seen = new ResizeObserver(measure);
    seen.observe(el);
    return () => seen.disconnect();
  }, [count]);

  useEffect(() => {
    if (paused || !loop) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const canHover = window.matchMedia('(hover: hover)').matches; // on a phone :hover sticks after a tap
    const t = setInterval(() => {
      const el = root.current;
      // Not while someone reads a card or uses the keyboard here.
      if (document.hidden || !el || el.querySelector(':focus-visible')) return;
      if (canHover && el.matches(':hover')) return;
      if (track.current) move(track.current, count, 1);
    }, EVERY);
    return () => clearInterval(t);
  }, [paused, loop, touched, count]);

  function byHand(dir: 1 | -1) {
    if (track.current) move(track.current, count, dir);
    setTouched((n) => n + 1);
  }

  return (
    <div ref={root} role="group" aria-roledescription="carousel" aria-label={label}>
      <ul
        ref={track}
        onTouchStart={(e) => {
          rewind(e.currentTarget, count); // so a swipe never runs out of cards
          setTouched((n) => n + 1);
        }}
        className="relative flex gap-6 overflow-x-auto snap-x snap-mandatory [scrollbar-width:none]"
      >
        {(loop ? [...cards, ...cards] : cards).map((card, i) => (
          <li
            key={i}
            inert={i >= count} // the repeat is for the eyes only
            className="shrink-0 snap-start basis-[85%] sm:basis-[calc((100%-24px)/2)] lg:basis-[calc((100%-48px)/3)]"
          >
            {card}
          </li>
        ))}
      </ul>
      {loop && (
        <div className="mt-6 flex justify-center gap-3">
          <button onClick={() => byHand(-1)} aria-label="Xem thẻ trước" className={button}>
            <Icon name="chevronRight" className="w-4 h-4 rotate-180" strokeWidth={2.5} />
          </button>
          <button
            onClick={() => setPaused(!paused)}
            aria-label={paused ? 'Chạy tự động' : 'Dừng tự chạy'}
            className={button}
          >
            <Icon name={paused ? 'play' : 'pause'} className="w-4 h-4" strokeWidth={2.5} />
          </button>
          <button onClick={() => byHand(1)} aria-label="Xem thẻ sau" className={button}>
            <Icon name="chevronRight" className="w-4 h-4" strokeWidth={2.5} />
          </button>
        </div>
      )}
    </div>
  );
}
