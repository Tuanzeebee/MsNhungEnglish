'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { browserApi, errorText, type Schemas } from '@/lib/api';
import { move, position, reset, reverse, size, type Deck } from './deck';

type View = Schemas['ClassView'] & Schemas['ClassWords'] & { deck: Schemas['ClassDeck'] };
type Kind = 'normal' | 'makeup';

const btn =
  'h-11 px-4 rounded-md border border-brand text-brand text-[15px] font-bold hover:bg-brand-soft disabled:opacity-40';

/** The teacher's in-class check: cards in order, one student after another; only "Kết thúc buổi" is saved. */
export function CheckRunner({ id }: { id: number }) {
  const params = useSearchParams();
  const [cls, setCls] = useState<View | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const setId = Number(params.get('kho')) || -1;
  useEffect(() => {
    Promise.all([
      browserApi.GET('/v1/classes/{id}', { params: { path: { id } } }),
      browserApi.GET('/v1/classes/{id}/vocab-sets/{setId}', { params: { path: { id, setId } } }),
    ])
      .then(([{ data: view }, { data: bank }]) => {
        const deck = view?.vocab_sets.find((d) => d.id === setId);
        setCls(view && bank && deck ? { ...view, ...bank, deck } : null);
      })
      .catch(() => {
        setFailed(true);
        setCls(null);
      });
  }, [id, setId]);

  if (cls === undefined)
    return <div className="m-8 h-[420px] rounded-2xl bg-white/70 animate-pulse" />;
  const from = Number(params.get('from'));
  const to = Number(params.get('to'));
  const kind: Kind = params.get('kind') === 'makeup' ? 'makeup' : 'normal';
  const total = cls?.words.length ?? 0;
  if (!cls || !(from >= 1 && to >= from && to <= total))
    return (
      <main className="mx-auto max-w-site px-4 py-8">
        <p className="font-bold text-brand-ink">
          {cls
            ? 'Đoạn từ không nằm trong kho từ này.'
            : failed
              ? 'Không tải được dữ liệu lớp, vui lòng tải lại trang.'
              : 'Lớp không còn học kho từ này.'}
        </p>
        <Link href={`/quan-tri/lop/${id}`} className="mt-4 inline-block font-bold text-brand">
          ← Về trang lớp
        </Link>
      </main>
    );
  return <Runner cls={cls} from={from} to={to} kind={kind} />;
}

function Runner({
  cls,
  from,
  to: initialTo,
  kind,
}: {
  cls: View;
  from: number;
  to: number;
  kind: Kind;
}) {
  const router = useRouter();
  const total = cls.words.length;
  const [deck, setDeck] = useState<Deck>({ from, to: initialTo, step: 0, reversed: false });
  const [started, setStarted] = useState(false);
  const [flipped, setFlipped] = useState(false);
  const [viFirst, setViFirst] = useState(false);
  const [sending, setSending] = useState(false);
  // The "Số từ" box as typed, so clearing it to type a new number does not snap to 1.
  const [count, setCount] = useState(String(initialTo - from + 1));
  const [error, setError] = useState('');
  const box = useRef<HTMLDivElement>(null);

  const go = useCallback((next: (d: Deck) => Deck) => {
    setDeck(next);
    setFlipped(false);
    setStarted(true);
  }, []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement) return;
      if (e.key === 'ArrowRight') go((d) => move(d, 1));
      else if (e.key === 'ArrowLeft') go((d) => move(d, -1));
      else if (e.key === 'r' || e.key === 'R') go(reset);
      else if (e.key === ' ') {
        e.preventDefault();
        setFlipped((f) => !f);
        setStarted(true);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go]);

  async function end() {
    setSending(true);
    setError('');
    const { error } = await browserApi.POST('/v1/manage/classes/{id}/sessions', {
      params: { path: { id: cls.id } },
      body: { vocab_set_id: cls.deck.id, from: deck.from, to: deck.to, kind },
    });
    if (error) {
      setSending(false);
      return setError(errorText(error));
    }
    router.replace(`/quan-tri/lop/${cls.id}`); // Back must not land on the finished check
  }

  const pos = position(deck);
  const w = cls.words[pos - 1];
  const front = viFirst ? w.meaning : w.word;
  const back = viFirst ? w.word : w.meaning;

  return (
    <div
      ref={box}
      className="min-h-[calc(100dvh-64px)] md:min-h-screen bg-page px-4 py-4 md:px-8 md:py-6 flex flex-col"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href={`/quan-tri/lop/${cls.id}`} className="text-[14px] font-bold text-brand">
            ← {cls.name} · {cls.deck.title}
          </Link>
          <p className="mt-1 text-[15px] font-bold text-brand-ink" aria-live="polite">
            Thẻ {deck.step + 1}/{size(deck)} · từ số {pos} ·{' '}
            {kind === 'makeup' ? 'Ôn lại' : 'Buổi thường'} · từ {deck.from} → {deck.to}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {kind === 'normal' && !started && (
            <label className="flex items-center gap-2 text-[14px] font-bold text-brand-ink">
              Số từ
              <input
                type="number"
                min={1}
                max={total - from + 1}
                value={count}
                onChange={(e) => {
                  setCount(e.target.value);
                  const n = Math.floor(Number(e.target.value));
                  if (n >= 1)
                    setDeck((d) => ({ ...d, to: Math.min(from + n - 1, total), step: 0 }));
                }}
                onBlur={() => setCount(String(deck.to - deck.from + 1))}
                className="h-11 w-20 rounded-md border border-gray-300 px-2 bg-white"
              />
            </label>
          )}
          <button
            onClick={() =>
              document.fullscreenElement
                ? document.exitFullscreen()
                : box.current?.requestFullscreen()
            }
            className={btn}
          >
            Toàn màn hình
          </button>
        </div>
      </div>

      <button
        onClick={() => {
          setFlipped((f) => !f);
          setStarted(true);
        }}
        className="mt-4 md:mt-6 flex-1 min-h-[280px] rounded-3xl border border-gray-200 bg-white px-6 py-10 flex flex-col items-center justify-center text-center"
      >
        <span className="text-[40px] md:text-[64px] font-extrabold leading-tight text-brand-ink break-words max-w-full">
          {front}
        </span>
        {flipped && (
          <span className="mt-6 block max-w-[900px]">
            <span className="block text-[28px] md:text-[40px] font-bold text-brand">{back}</span>
            <span className="mt-3 block text-[18px] md:text-[22px] text-body">
              {[w.part_of_speech, w.ipa].filter(Boolean).join(' ')}
            </span>
            {w.family && (
              <span className="mt-2 block text-[16px] md:text-[18px] text-body">
                Họ của từ: {w.family}
              </span>
            )}
            {w.example && (
              <span className="mt-2 block text-[16px] md:text-[18px] italic text-body">
                {w.example}
              </span>
            )}
          </span>
        )}
      </button>

      <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
        <button
          onClick={() => go((d) => move(d, -1))}
          disabled={deck.step === 0}
          className={btn}
          aria-label="Thẻ trước"
        >
          ←
        </button>
        <button
          onClick={() => {
            setFlipped((f) => !f);
            setStarted(true);
          }}
          className={`${btn} max-md:flex-1`}
        >
          Lật thẻ
        </button>
        <button
          onClick={() => go((d) => move(d, 1))}
          disabled={deck.step === size(deck) - 1}
          className={btn}
          aria-label="Thẻ sau"
        >
          →
        </button>
        <button
          onClick={() => {
            setViFirst((v) => !v);
            setFlipped(false);
          }}
          className={`${btn} max-md:w-full`}
        >
          {viFirst ? 'Đổi chiều: Việt → Anh' : 'Đổi chiều: Anh → Việt'}
        </button>
        <button onClick={() => go(reset)} className={`${btn} max-md:flex-1`}>
          Về thẻ đầu
        </button>
        <button onClick={() => go(reverse)} className={`${btn} max-md:flex-1`}>
          {deck.reversed ? 'Đọc xuôi' : 'Đọc ngược'}
        </button>
      </div>
      <p className="mt-3 hidden text-center text-[13px] text-body md:block">
        Phím tắt: ← → chuyển thẻ · Space lật thẻ · R về thẻ đầu
      </p>

      <div className="mt-5 flex flex-col items-center gap-2">
        <button
          onClick={end}
          disabled={sending}
          className="h-12 px-8 rounded-md bg-brand text-white font-bold text-[16px] hover:bg-brand-dark disabled:opacity-50"
        >
          {sending ? 'Đang lưu…' : 'Kết thúc buổi'}
        </button>
        {error && <p className="text-[14px] font-bold text-danger">{error}</p>}
      </div>
    </div>
  );
}
