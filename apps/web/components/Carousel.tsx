'use client';

import { Children, useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from './Icon';

const EVERY = 10_000; // ms between automatic moves
const button =
  'grid h-10 w-10 place-items-center rounded-full border border-brand text-brand bg-white hover:bg-brand-soft';

/** A row of cards to swipe (3 / 2 / 1 at a time). Moves one card every 10 seconds, back to the start at the end. */
export function Carousel({ label, children }: { label: string; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLUListElement>(null);
  const [scrollable, setScrollable] = useState(false);
  const [paused, setPaused] = useState(false);
  const [touched, setTouched] = useState(0); // a move by hand restarts the 10 seconds

  function move(dir: 1 | -1) {
    const el = track.current;
    if (!el) return;
    const [a, b] = el.children as unknown as HTMLElement[];
    const step = b ? b.offsetLeft - a.offsetLeft : el.clientWidth;
    const end = el.scrollWidth - el.clientWidth;
    const atEdge = dir > 0 ? el.scrollLeft >= end - 8 : el.scrollLeft <= 8;
    const left = atEdge ? (dir > 0 ? 0 : end) : el.scrollLeft + dir * step;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollTo({ left, behavior: still ? 'auto' : 'smooth' });
  }

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const measure = () => setScrollable(el.scrollWidth > el.clientWidth + 8);
    const seen = new ResizeObserver(measure);
    seen.observe(el);
    return () => seen.disconnect();
  }, []);

  useEffect(() => {
    if (paused || !scrollable) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const canHover = window.matchMedia('(hover: hover)').matches; // on a phone :hover sticks after a tap
    const t = setInterval(() => {
      const el = root.current;
      // Not while someone reads a card or uses the keyboard here.
      if (document.hidden || !el || el.querySelector(':focus-visible')) return;
      if (canHover && el.matches(':hover')) return;
      move(1);
    }, EVERY);
    return () => clearInterval(t);
  }, [paused, scrollable, touched]);

  function byHand(dir: 1 | -1) {
    move(dir);
    setTouched((n) => n + 1);
  }

  return (
    <div ref={root} role="group" aria-roledescription="carousel" aria-label={label}>
      <ul
        ref={track}
        onTouchStart={() => setTouched((n) => n + 1)}
        className="relative flex gap-6 overflow-x-auto snap-x snap-mandatory [scrollbar-width:none]"
      >
        {Children.map(children, (card) => (
          <li className="shrink-0 snap-start basis-[85%] sm:basis-[calc((100%-24px)/2)] lg:basis-[calc((100%-48px)/3)]">
            {card}
          </li>
        ))}
      </ul>
      {scrollable && (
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
