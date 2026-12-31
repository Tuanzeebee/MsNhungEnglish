'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSession } from '@/components/app/Session';
import { Icon } from '@/components/Icon';
import { LevelBadge, LevelFilter } from '@/components/LevelFilter';
import { browserApi, type VocabSet } from '@/lib/api';
import type { Level } from '@/lib/levels';

type Word = VocabSet['words'][number];
type Mode = 'card' | 'list' | 'quiz';
const LOCAL_KEY = 'mne_known_words';
const PART: Record<string, string> = {
  n: 'danh từ',
  v: 'động từ',
  adj: 'tính từ',
  adv: 'trạng từ',
};

function speak(text: string) {
  if (!('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'en-US';
  u.rate = 0.9;
  speechSynthesis.speak(u);
}

const shuffle = <T,>(a: T[]) => [...a].sort(() => Math.random() - 0.5);

// Known words: saved to the account when signed in (PUT /v1/me/known-words), else in localStorage.
function useKnownWords() {
  const { refresh } = useSession();
  const [known, setKnown] = useState<Set<number>>(new Set());
  const [error, setError] = useState('');
  const store = useRef<{
    ids: Set<number>;
    // Marking waits for the saved list: a mark made before it arrives would be overwritten (or go to the wrong store).
    to: 'account' | 'browser' | null;
    // Each save sends the whole list, so they go one after another: the newest list must arrive last.
    saving: Promise<unknown>;
  }>({ ids: new Set(), to: null, saving: Promise.resolve() });

  useEffect(() => {
    browserApi
      .GET('/v1/me/known-words')
      .then(({ data, response }) => {
        const s = store.current;
        if (data) {
          s.to = 'account';
          s.ids = new Set(data.word_ids);
        } else if (response.status === 401) {
          s.to = 'browser';
          try {
            s.ids = new Set(JSON.parse(localStorage.getItem(LOCAL_KEY) ?? '[]'));
          } catch {}
        } else throw new Error();
        setKnown(s.ids);
      })
      .catch(() =>
        setError('Chưa tải được từ đã thuộc. Bạn tải lại trang để lưu được kết quả nhé.'),
      );
  }, []);

  const toggle = useCallback(
    (id: number, on: boolean) => {
      const s = store.current;
      if (!s.to || s.ids.has(id) === on) return;
      const next = new Set(s.ids);
      if (on) next.add(id);
      else next.delete(id);
      s.ids = next;
      setKnown(next);
      if (s.to === 'browser') {
        localStorage.setItem(LOCAL_KEY, JSON.stringify([...next]));
        return;
      }
      s.saving = s.saving
        .then(() => {
          if (s.ids !== next) return true; // a newer list is waiting
          return browserApi
            .PUT('/v1/me/known-words', { body: { word_ids: [...next] } })
            .then(({ response }) => response.ok);
        })
        .catch(() => false)
        .then((ok) => {
          setError(ok ? '' : 'Chưa lưu được từ vừa đánh dấu. Bạn kiểm tra mạng nhé.');
          if (ok && s.ids === next) refresh(); // XP, streak and tasks in the menu
        });
    },
    [refresh],
  );

  return { known, toggle, error };
}

export function VocabTrainer({ sets }: { sets: VocabSet[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const slug = useSearchParams().get('set');
  const [level, setLevel] = useState<Level>('');
  const shown = sets.filter((s) => !level || s.level === level);
  const set = shown.find((s) => s.slug === slug) ?? shown[0];
  const [mode, setMode] = useState<Mode>('card');
  const { known, toggle, error } = useKnownWords();

  if (!set) return <p className="text-center text-body">Chưa có bộ từ vựng nào.</p>;
  const knownCount = set.words.filter((w) => known.has(w.id)).length;

  return (
    <>
      {sets.length > 1 && (
        <div className="mb-4 empty:hidden">
          <LevelFilter items={sets} value={level} onChange={setLevel} />
        </div>
      )}
      {sets.length > 1 && (
        <div className="flex gap-3 overflow-x-auto no-scrollbar pb-1">
          {shown.map((s) => (
            <button
              key={s.id}
              onClick={() => router.replace(`${pathname}?set=${s.slug}`, { scroll: false })}
              className={`shrink-0 flex items-center gap-3 rounded-xl border-2 px-3 py-2 sm:px-4 sm:py-3 ${s.id === set.id ? 'border-brand bg-brand-sky' : 'border-gray-200 bg-white hover:border-brand/50'}`}
            >
              <span className="w-10 h-10 rounded-lg bg-brand-sky text-brand grid place-items-center">
                <Icon name={s.icon} />
              </span>
              <span className="text-left">
                <b className="block text-[15px] text-brand-ink">{s.title}</b>
                <span className="text-[13px] text-body">
                  {s.words.length} từ <LevelBadge level={s.level} />
                </span>
              </span>
            </button>
          ))}
        </div>
      )}

      <div className="mt-4 sm:mt-8 flex flex-wrap items-center justify-between gap-4">
        <div className="flex w-full sm:w-auto sm:inline-flex rounded-lg border border-gray-200 p-1 bg-white">
          {(
            [
              ['card', 'Flashcard', 'cards'],
              ['list', 'Danh sách', 'list'],
              ['quiz', 'Kiểm tra', 'checkCircle'],
            ] as const
          ).map(([m, label, icon]) => (
            <button
              key={m}
              onClick={() => setMode(m)}
              aria-pressed={mode === m}
              className={`flex-1 sm:flex-none whitespace-nowrap px-1.5 sm:px-4 h-11 rounded-md text-[15px] font-bold ${mode === m ? 'bg-brand text-white' : 'text-brand-ink hover:bg-brand-soft'}`}
            >
              <span className="inline-flex items-center gap-1.5">
                <Icon name={icon} className="w-4 h-4" strokeWidth={1.9} />
                {label}
              </span>
            </button>
          ))}
        </div>
        <div
          className={`${mode === 'card' ? 'hidden sm:flex' : 'flex'} items-center gap-3 min-w-[240px]`}
        >
          <div className="flex-1 h-2.5 rounded-full bg-brand-sky overflow-hidden">
            <div
              className="h-full bg-brand rounded-full transition-all"
              style={{ width: `${(knownCount / set.words.length) * 100}%` }}
            />
          </div>
          <span className="text-[14px] font-bold text-brand-ink whitespace-nowrap">
            Đã thuộc {knownCount}/{set.words.length}
          </span>
        </div>
      </div>

      {error && (
        <p role="alert" className="mt-4 text-[15px] font-bold text-danger">
          {error}
        </p>
      )}

      {mode === 'card' && (
        <Flashcards
          key={set.id}
          words={set.words}
          known={known}
          toggle={toggle}
          onQuiz={() => setMode('quiz')}
        />
      )}
      {mode === 'list' && <WordList words={set.words} known={known} toggle={toggle} />}
      {mode === 'quiz' && (
        <Quiz key={set.id} words={set.words} onCorrect={(id) => toggle(id, true)} />
      )}
    </>
  );
}

type KnownProps = { words: Word[]; known: Set<number>; toggle: (id: number, on: boolean) => void };

type Turn = { word: Word; knew: boolean; wasKnown: boolean };

/** One round through the cards. Each is sorted into "Cần ôn" or "Đã nhớ"; the first group can be studied again. */
function Flashcards({ words, known, toggle, onQuiz }: KnownProps & { onQuiz: () => void }) {
  const [queue, setQueue] = useState(words);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [flipped, setFlipped] = useState(false);
  const w = queue[turns.length] as Word | undefined;

  const start = (cards: Word[]) => {
    setQueue(cards);
    setTurns([]);
    setFlipped(false);
  };
  const rate = useCallback(
    (knew: boolean) => {
      if (!w) return;
      setTurns((t) => [...t, { word: w, knew, wasKnown: known.has(w.id) }]);
      setFlipped(false);
      toggle(w.id, knew);
    },
    [w, known, toggle],
  );
  const undo = () => {
    const last = turns.at(-1);
    if (!last) return;
    setTurns(turns.slice(0, -1));
    setFlipped(false);
    toggle(last.word.id, last.wasKnown);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.altKey || e.ctrlKey || e.metaKey || e.repeat) return;
      if (el.closest('input, textarea, select, [role=dialog]')) return;
      if (e.key === 'ArrowRight') rate(true);
      if (e.key === 'ArrowLeft') rate(false);
      // Space on a focused button already presses it.
      if (e.key === ' ' && w && !el.closest('button, a')) {
        e.preventDefault();
        setFlipped((f) => !f);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [rate, w]);

  // Swipe: right = known, left = again. The click that ends a swipe must not flip the card.
  const from = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  const swipe = {
    onPointerDown: (e: React.PointerEvent) => {
      swiped.current = false;
      from.current = e.isPrimary && e.button === 0 ? { x: e.clientX, y: e.clientY } : null;
      if (from.current) e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerCancel: () => {
      from.current = null;
    },
    onPointerUp: (e: React.PointerEvent) => {
      if (!from.current) return;
      const dx = e.clientX - from.current.x;
      const dy = e.clientY - from.current.y;
      from.current = null;
      if (Math.abs(dx) <= 60 || Math.abs(dx) <= 1.6 * Math.abs(dy)) return;
      swiped.current = true;
      rate(dx > 0);
    },
  };

  if (!w) {
    const again = turns.filter((t) => !t.knew).map((t) => t.word);
    return (
      <div className="mt-8 mx-auto max-w-[640px] rounded-2xl border border-gray-200 bg-white p-8 text-center">
        <Icon
          name={again.length ? 'flag' : 'trophy'}
          className="mx-auto h-12 w-12 text-brand"
          strokeWidth={1.7}
        />
        <h2 className="mt-3 text-[26px] font-extrabold text-brand-ink">
          {again.length ? 'Xong một lượt!' : 'Bạn nhớ hết rồi!'}
        </h2>
        <p className="mt-1 text-[15px] text-body">
          Đã nhớ {turns.length - again.length}/{turns.length} từ
        </p>
        {again.length > 0 && (
          <p className="mt-3 text-[15px] font-bold text-brand-ink" lang="en">
            {again.map((a) => a.word).join(' · ')}
          </p>
        )}
        <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
          <button
            onClick={() => start(words)}
            className="h-12 rounded-md border border-gray-300 px-6 font-bold text-brand-ink hover:border-brand"
          >
            Học lại cả bộ
          </button>
          {again.length ? (
            <button
              onClick={() => start(again)}
              className="h-12 rounded-md bg-brand px-6 font-bold text-white hover:bg-brand-dark"
            >
              Ôn lại {again.length} từ
            </button>
          ) : (
            <button
              onClick={onQuiz}
              className="h-12 rounded-md bg-brand px-6 font-bold text-white hover:bg-brand-dark"
            >
              Làm bài kiểm tra
            </button>
          )}
        </div>
      </div>
    );
  }

  const face =
    'flip-face rounded-2xl border border-gray-200 bg-white shadow-lg grid place-items-center text-center px-6 py-14';
  const hint = (
    <span className="absolute inset-x-0 bottom-5 inline-flex items-center justify-center gap-1.5 text-[14px] font-bold text-body">
      <Icon name="rotate" className="h-4 w-4" /> {flipped ? 'Lật lại' : 'Lật thẻ xem nghĩa'}
    </span>
  );
  return (
    <div className="mt-2 sm:mt-6 max-w-[620px] mx-auto">
      <div className="mb-1 sm:mb-3 flex items-center justify-between text-[15px] font-bold text-body">
        <span>
          Thẻ {turns.length + 1} / {queue.length}
          <span className="sm:hidden">
            {' '}
            · Đã thuộc {words.filter((x) => known.has(x.id)).length}
          </span>
        </span>
        <button
          onClick={() => start(shuffle(queue))}
          className="inline-flex h-11 items-center gap-2 rounded-md px-3 text-brand-ink hover:bg-brand-soft"
        >
          <Icon name="shuffle" className="h-4 w-4" /> Trộn thẻ
        </button>
      </div>
      <div className="relative">
        {/* A new element per card: the next word must not show its meaning while turning back. */}
        <button
          key={turns.length}
          type="button"
          {...swipe}
          onClick={() => {
            if (!swiped.current) setFlipped((f) => !f);
          }}
          className={`flip block w-full touch-pan-y select-none ${flipped ? 'is-flipped' : ''}`}
          aria-label={
            flipped ? `${w.word}: ${w.meaning}. Bấm để lật lại` : `${w.word}. Bấm để lật xem nghĩa`
          }
        >
          <span className="flip-inner block h-[290px] sm:h-[380px]">
            <span className={face}>
              <span>
                <span
                  className="block font-display text-[42px] leading-tight font-extrabold text-brand-ink sm:text-[54px] wrap-anywhere"
                  lang="en"
                >
                  {w.word}
                </span>
                <span className="mt-2 block text-[19px] text-body">{w.ipa}</span>
              </span>
              {hint}
            </span>
            <span className={`${face} flip-back`}>
              <span>
                <span className="block text-[20px] font-extrabold text-brand" lang="en">
                  {w.word}
                </span>
                <span className="mt-1 block font-display text-[30px] leading-tight font-extrabold text-brand-ink sm:text-[36px]">
                  {w.meaning}
                </span>
                {w.family && (
                  <span className="mt-2 block text-[15px] text-body">Họ của từ: {w.family}</span>
                )}
                {w.example && (
                  <span className="mt-4 block text-[16px] italic text-body">“{w.example}”</span>
                )}
              </span>
              {hint}
            </span>
          </span>
        </button>
        <span className="absolute top-4 left-4 rounded-lg bg-brand-sky px-3 py-1 text-[14px] font-bold text-brand-ink">
          {PART[w.part_of_speech] ?? w.part_of_speech}
        </span>
        <button
          onClick={() => speak(w.word)}
          aria-label={`Nghe phát âm ${w.word}`}
          className="absolute top-3 right-3 grid h-12 w-12 place-items-center rounded-full bg-brand-sky text-brand"
        >
          <Icon name="speaker" className="h-5 w-5" />
        </button>
      </div>
      <div className="mt-5 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
        <button
          onClick={() => rate(false)}
          className="inline-flex h-14 items-center justify-center gap-2 rounded-xl border border-brand-accent/40 bg-tint-peach text-[16px] font-extrabold text-brand-accent"
        >
          <Icon name="rotate" className="h-5 w-5" /> Cần ôn
        </button>
        <button
          onClick={undo}
          disabled={!turns.length}
          aria-label="Quay lại thẻ trước"
          title="Quay lại thẻ trước"
          className="grid h-12 w-12 place-items-center rounded-full border border-gray-300 bg-white text-brand-ink disabled:opacity-40"
        >
          <Icon name="undo" className="h-5 w-5" />
        </button>
        <button
          onClick={() => rate(true)}
          className="inline-flex h-14 items-center justify-center gap-2 rounded-xl bg-brand text-[16px] font-extrabold text-white hover:bg-brand-dark"
        >
          <Icon name="check" className="h-5 w-5" strokeWidth={2.6} /> Đã nhớ
        </button>
      </div>
      <p className="mt-4 text-center text-[14px] font-semibold text-body">
        <span className="lg:hidden">Vuốt trái để ôn lại, vuốt phải nếu đã nhớ</span>
        <span className="hidden lg:inline">
          Phím <b>←</b> Cần ôn · <b>Space</b> Lật thẻ · <b>→</b> Đã nhớ
        </span>
      </p>
    </div>
  );
}

function WordList({ words, known, toggle }: KnownProps) {
  return (
    <div className="mt-8 overflow-x-auto rounded-xl border border-gray-200 bg-white">
      <table className="w-full text-[15px]">
        <thead className="bg-brand-soft text-left text-brand-ink">
          <tr>
            <th className="p-3">Từ</th>
            <th className="p-3">Phiên âm</th>
            <th className="p-3">Nghĩa</th>
            <th className="p-3 hidden md:table-cell">Ví dụ</th>
            <th className="p-3 text-center">Thuộc</th>
          </tr>
        </thead>
        <tbody>
          {words.map((w) => (
            <tr key={w.id} className="border-t border-gray-100">
              <td className="p-3">
                <button
                  onClick={() => speak(w.word)}
                  className="min-h-11 font-extrabold text-brand inline-flex items-center gap-1.5"
                >
                  <Icon name="speaker" className="w-4 h-4" strokeWidth={1.9} />
                  {w.word}
                </button>
              </td>
              <td className="p-3 text-body">{w.ipa}</td>
              <td className="p-3 font-semibold text-brand-ink">
                ({w.part_of_speech}) {w.meaning}
              </td>
              <td className="p-3 text-body italic hidden md:table-cell">{w.example}</td>
              <td className="p-3 text-center">
                <input
                  type="checkbox"
                  aria-label={`Đã thuộc ${w.word}`}
                  checked={known.has(w.id)}
                  onChange={(e) => toggle(w.id, e.target.checked)}
                  className="w-6 h-6 accent-brand"
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Quiz({ words, onCorrect }: { words: Word[]; onCorrect: (id: number) => void }) {
  const [round, setRound] = useState(0);
  const quiz = useMemo(
    () =>
      shuffle(words).map((w) => ({
        w,
        opts: shuffle([
          w.meaning,
          ...shuffle(words.filter((x) => x.id !== w.id))
            .slice(0, 3)
            .map((x) => x.meaning),
        ]),
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [words, round],
  );
  const [qi, setQi] = useState(0);
  const [score, setScore] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);

  if (qi >= quiz.length)
    return (
      <div className="mt-8 max-w-[640px] mx-auto rounded-2xl border border-gray-200 bg-white p-10 text-center">
        <div className="mx-auto w-16 h-16 rounded-full bg-brand-sky text-brand grid place-items-center">
          <Icon name="trophy" className="w-8 h-8" strokeWidth={1.9} />
        </div>
        <p className="mt-3 text-[26px] font-extrabold text-brand-ink">
          Bạn đúng {score}/{quiz.length} từ
        </p>
        <button
          onClick={() => {
            setRound((r) => r + 1);
            setQi(0);
            setScore(0);
            setPicked(null);
          }}
          className="mt-6 h-11 px-6 rounded-md bg-brand text-white font-bold"
        >
          Làm lại
        </button>
      </div>
    );

  const q = quiz[qi];
  return (
    <div className="mt-8 max-w-[640px] mx-auto">
      <p className="text-[14px] font-bold text-brand">
        Câu {qi + 1}/{quiz.length} · Đúng {score}
      </p>
      <div className="mt-3 rounded-2xl bg-white border border-gray-200 p-6 text-center">
        <p className="text-[15px] text-body">Nghĩa của từ</p>
        <p className="mt-1 text-[36px] font-extrabold text-brand-ink">{q.w.word}</p>
        <p className="text-body">{q.w.ipa}</p>
      </div>
      <div className="mt-5 grid sm:grid-cols-2 gap-3">
        {q.opts.map((o, k) => {
          let c = 'border-gray-200 bg-white hover:border-brand/60 text-brand-ink';
          if (picked !== null)
            c =
              o === q.w.meaning
                ? 'border-green-500 bg-green-50 text-green-800'
                : o === picked
                  ? 'border-red-400 bg-red-50 text-red-700'
                  : 'border-gray-200 bg-white text-body';
          return (
            <button
              key={k}
              disabled={picked !== null}
              onClick={() => {
                if (o === q.w.meaning) {
                  setScore((s) => s + 1);
                  onCorrect(q.w.id);
                }
                speak(q.w.word);
                setPicked(o);
              }}
              className={`rounded-xl border-2 min-h-14 px-4 py-3 text-left font-semibold ${c}`}
            >
              {o}
            </button>
          );
        })}
      </div>
      {picked !== null && (
        <div className="mt-5 text-right">
          <button
            onClick={() => {
              setQi((x) => x + 1);
              setPicked(null);
            }}
            className="h-12 px-6 rounded-md bg-brand text-white font-bold text-[15px]"
          >
            Tiếp ›
          </button>
        </div>
      )}
    </div>
  );
}
