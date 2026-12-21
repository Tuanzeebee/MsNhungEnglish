'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Icon } from '@/components/Icon';
import { browserApi, type VocabSet } from '@/lib/api';

type Word = VocabSet['words'][number];
type Mode = 'card' | 'list' | 'quiz';
const LOCAL_KEY = 'mne_known_words';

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
  const [known, setKnown] = useState<Set<number>>(new Set());
  const [signedIn, setSignedIn] = useState(false);
  // Marking waits for the saved list: a mark made before it arrives would be overwritten (or go to the wrong store).
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    browserApi.GET('/v1/me/known-words').then(({ data }) => {
      setLoaded(true);
      if (data) {
        setSignedIn(true);
        setKnown(new Set(data.word_ids));
      } else {
        try {
          setKnown(new Set(JSON.parse(localStorage.getItem(LOCAL_KEY) ?? '[]')));
        } catch {}
      }
    });
  }, []);

  const toggle = useCallback(
    (id: number, on: boolean) => {
      if (!loaded) return;
      setKnown((prev) => {
        const next = new Set(prev);
        if (on) next.add(id);
        else next.delete(id);
        const word_ids = [...next];
        if (signedIn) browserApi.PUT('/v1/me/known-words', { body: { word_ids } });
        else localStorage.setItem(LOCAL_KEY, JSON.stringify(word_ids));
        return next;
      });
    },
    [signedIn, loaded],
  );

  return { known, toggle, loaded };
}

export function VocabTrainer({ sets }: { sets: VocabSet[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const slug = useSearchParams().get('set');
  const set = sets.find((s) => s.slug === slug) ?? sets[0];
  const [mode, setMode] = useState<Mode>('card');
  const { known, toggle } = useKnownWords();

  if (!set) return <p className="text-center text-body">Chưa có bộ từ vựng nào.</p>;
  const knownCount = set.words.filter((w) => known.has(w.id)).length;

  return (
    <>
      {sets.length > 1 && (
        <div className="flex gap-3 overflow-x-auto no-scrollbar pb-1">
          {sets.map((s) => (
            <button
              key={s.id}
              onClick={() => router.replace(`${pathname}?set=${s.slug}`, { scroll: false })}
              className={`shrink-0 flex items-center gap-3 rounded-xl border-2 px-4 py-3 ${s.id === set.id ? 'border-brand bg-brand-soft' : 'border-gray-200 hover:border-brand/50'}`}
            >
              <span className="w-10 h-10 rounded-lg bg-brand-sky text-brand grid place-items-center">
                <Icon name={s.icon} />
              </span>
              <span className="text-left">
                <b className="block text-[15px] text-brand-ink">{s.title}</b>
                <span className="text-[12px] text-body">{s.words.length} từ</span>
              </span>
            </button>
          ))}
        </div>
      )}

      <div className="mt-8 flex flex-wrap items-center justify-between gap-4">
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
              className={`flex-1 sm:flex-none whitespace-nowrap px-3 sm:px-4 h-9 rounded-md text-[14px] font-bold ${mode === m ? 'bg-brand text-white' : 'text-brand-ink hover:bg-brand-soft'}`}
            >
              <span className="inline-flex items-center gap-1.5">
                <Icon name={icon} className="w-4 h-4" strokeWidth={1.9} />
                {label}
              </span>
            </button>
          ))}
        </div>
        <div className="flex items-center gap-3 min-w-[240px]">
          <div className="flex-1 h-2.5 rounded-full bg-brand-sky overflow-hidden">
            <div
              className="h-full bg-brand rounded-full transition-all"
              style={{ width: `${(knownCount / set.words.length) * 100}%` }}
            />
          </div>
          <span className="text-[13px] font-bold text-brand-ink whitespace-nowrap">
            Đã thuộc {knownCount}/{set.words.length}
          </span>
        </div>
      </div>

      {mode === 'card' && (
        <Flashcards key={set.id} words={set.words} known={known} toggle={toggle} />
      )}
      {mode === 'list' && <WordList words={set.words} known={known} toggle={toggle} />}
      {mode === 'quiz' && (
        <Quiz key={set.id} words={set.words} onCorrect={(id) => toggle(id, true)} />
      )}
    </>
  );
}

type KnownProps = { words: Word[]; known: Set<number>; toggle: (id: number, on: boolean) => void };

function Flashcards({ words, known, toggle }: KnownProps) {
  const [i, setI] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const w = words[i];
  const go = useCallback(
    (d: number) => {
      setFlipped(false);
      setI((x) => (x + d + words.length) % words.length);
    },
    [words.length],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, select')) return;
      if (e.key === 'ArrowRight') go(1);
      if (e.key === 'ArrowLeft') go(-1);
      if (e.key === ' ') {
        e.preventDefault();
        setFlipped((f) => !f);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [go]);

  const isKnown = known.has(w.id);
  return (
    <div className="mt-8 max-w-[560px] mx-auto">
      <button
        type="button"
        onClick={() => setFlipped((f) => !f)}
        className={`flip block w-full select-none ${flipped ? 'is-flipped' : ''}`}
        title="Bấm để lật thẻ"
        aria-label={`Thẻ ${w.word}, bấm để lật`}
      >
        <div className="flip-inner h-[300px]">
          <div className="flip-face rounded-2xl bg-gradient-to-br from-brand to-brand-hero-via text-white shadow-lg grid place-items-center text-center p-6">
            <div>
              <p className="text-[40px] sm:text-[48px] font-extrabold">{w.word}</p>
              <p className="mt-1 text-white/80 text-lg">{w.ipa}</p>
              <p className="mt-6 text-white/60 text-[13px]">Bấm để xem nghĩa ↻</p>
            </div>
          </div>
          <div className="flip-face flip-back rounded-2xl bg-white border-2 border-brand shadow-lg grid place-items-center text-center p-6">
            <div>
              <p className="text-[13px] font-bold text-brand uppercase">{w.part_of_speech}</p>
              <p className="mt-1 text-[30px] font-extrabold text-brand-ink">{w.meaning}</p>
              {w.family && <p className="mt-2 text-[14px] text-body">Họ của từ: {w.family}</p>}
              {w.example && <p className="mt-4 text-[16px] italic text-body">“{w.example}”</p>}
            </div>
          </div>
        </div>
      </button>
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <button
          onClick={() => go(-1)}
          aria-label="Thẻ trước"
          className="w-11 h-11 rounded-full border border-brand text-brand font-black text-lg"
        >
          ‹
        </button>
        <button
          onClick={() => speak(w.word)}
          className="h-11 px-4 rounded-full bg-brand-sky text-brand font-bold text-[14px]"
        >
          <span className="inline-flex items-center gap-1.5">
            <Icon name="speaker" className="w-4 h-4" strokeWidth={1.9} />
            Nghe
          </span>
        </button>
        <span className="text-[14px] font-bold text-brand-ink whitespace-nowrap">
          {i + 1} / {words.length}
        </span>
        <button
          onClick={() => toggle(w.id, !isKnown)}
          className={`order-last sm:order-none w-full sm:w-auto h-11 px-4 rounded-full font-bold text-[14px] border ${isKnown ? 'bg-green-500 border-green-500 text-white' : 'border-gray-300 text-brand-ink'}`}
        >
          {isKnown ? 'Đã thuộc ✓' : 'Đánh dấu đã thuộc'}
        </button>
        <button
          onClick={() => go(1)}
          aria-label="Thẻ sau"
          className="w-11 h-11 rounded-full bg-brand text-white font-black text-lg"
        >
          ›
        </button>
      </div>
    </div>
  );
}

function WordList({ words, known, toggle }: KnownProps) {
  return (
    <div className="mt-8 overflow-x-auto rounded-xl border border-gray-200">
      <table className="w-full text-[14px]">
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
                  className="font-extrabold text-brand inline-flex items-center gap-1.5"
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
                  className="w-4 h-4 accent-brand"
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
      <div className="mt-8 max-w-[640px] mx-auto rounded-2xl bg-brand-soft p-10 text-center">
        <div className="mx-auto w-16 h-16 rounded-full bg-white text-brand grid place-items-center shadow">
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
      <p className="text-[13px] font-bold text-brand">
        Câu {qi + 1}/{quiz.length} · Đúng {score}
      </p>
      <div className="mt-3 rounded-2xl bg-white border border-gray-200 p-6 text-center">
        <p className="text-[14px] text-body">Nghĩa của từ</p>
        <p className="mt-1 text-[36px] font-extrabold text-brand-ink">{q.w.word}</p>
        <p className="text-body">{q.w.ipa}</p>
      </div>
      <div className="mt-5 grid sm:grid-cols-2 gap-3">
        {q.opts.map((o, k) => {
          let c = 'border-gray-200 hover:border-brand/60 text-brand-ink';
          if (picked !== null)
            c =
              o === q.w.meaning
                ? 'border-green-500 bg-green-50 text-green-800'
                : o === picked
                  ? 'border-red-400 bg-red-50 text-red-700'
                  : 'border-gray-200 text-body opacity-60';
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
              className={`rounded-xl border-2 px-4 py-3 text-left font-semibold ${c}`}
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
            className="h-10 px-5 rounded-md bg-brand text-white font-bold text-[14px]"
          >
            Tiếp ›
          </button>
        </div>
      )}
    </div>
  );
}
