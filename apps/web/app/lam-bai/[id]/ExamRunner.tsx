'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { errorMessage } from '@msnhung/api-client';
import { ClipPlayer } from '@/components/ClipPlayer';
import { CenterCard, ExamTopBar } from '@/components/ExamTopBar';
import { Icon } from '@/components/Icon';
import { SectionMedia } from '@/components/SectionMedia';
import { browserApi, type PublicExam } from '@/lib/api';
import { formatClock } from '@/lib/format';
import { ExamIntro } from './ExamIntro';
import {
  belongsTo,
  clearProgress,
  isExpired,
  keepKnown,
  loadProgress,
  saveProgress,
  type Progress,
} from './progress';
import { QuestionCard, questionAnchor } from './QuestionCard';
import { QuestionPalette } from './QuestionPalette';
import { screenOfSection, sectionAt, toScreens } from './screens';
import type { Mode } from './ToeicModePicker';

type Phase = 'loading' | 'missing' | 'failed' | 'intro' | 'running' | 'submitting';
type Attempt = Pick<Progress, 'attemptId' | 'mode' | 'parts' | 'deadline'>;

const NO_ATTEMPT: Attempt = { attemptId: 0, mode: 'exam', parts: [], deadline: 0 };
const SAVE_AUDIO_MS = 5000;

/**
 * Next keeps a page you leave alive but hidden (cacheComponents), state included. A new key per visit
 * makes "Làm lại" start clean instead of with the last answers and a spent submit.
 */
export function ExamRunner({ id }: { id: number }) {
  const [visit, setVisit] = useState(0);
  useEffect(() => () => setVisit((v) => v + 1), []);
  return <Runner key={visit} id={id} />;
}

function Runner({ id }: { id: number }) {
  const router = useRouter();
  const [exam, setExam] = useState<PublicExam | null>(null);
  const [userId, setUserId] = useState<number | null>(null);
  const [phase, setPhase] = useState<Phase>('loading');
  const [error, setError] = useState('');
  const [needLogin, setNeedLogin] = useState(false);
  const [saved, setSaved] = useState<Progress | null>(null); // unfinished work found on load
  const [attempt, setAttempt] = useState<Attempt>(NO_ATTEMPT);
  const [now, setNow] = useState(0);
  const [cur, setCur] = useState(0); // screen index
  const [answers, setAnswers] = useState<Record<number, number>>({}); // question id → option id
  const [flags, setFlags] = useState<Set<number>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const [listening, setListening] = useState(false); // exam-mode audio playing
  const examAudio = useRef<HTMLAudioElement | null>(null);
  const audioSection = useRef<number | null>(null); // section the exam audio is in (followed once per section)
  const submitted = useRef(false);
  const nextAutoSubmit = useRef(0); // backoff for auto-submit retries after the deadline
  const { attemptId, mode, parts, deadline } = attempt;

  useEffect(() => {
    let left = false; // an abandoned load must not touch the saved work
    async function load() {
      // First /me: it refreshes an expired session, without which a members-only exam is a 404.
      const me = await browserApi.GET('/v1/me');
      const uid = me.data?.id ?? null;
      setUserId(uid);
      const { data, response } = await browserApi.GET('/v1/exams/{id}', {
        params: { path: { id } },
      });
      if (left) return;
      if (!data && response.status === 404) return setPhase('missing');
      if (!data) throw new Error('exam not loaded');
      setExam(data);
      document.title = `${data.title} - Ms.Nhung English`;

      const work = loadProgress(localStorage, id);
      if (work && uid == null) setNeedLogin(true);
      if (work && uid != null && belongsTo(work, uid)) {
        if (isExpired(work, Date.now())) {
          clearProgress(localStorage, id);
          setError('Bài làm dở lần trước đã quá giờ nộp nên không được chấm.');
        } else {
          const { response: r } = await browserApi.GET('/v1/attempts/{id}', {
            params: { path: { id: work.attemptId } },
          });
          if (left) return;
          if (r.status === 200) clearProgress(localStorage, id); // already submitted
          // No screen left: the teacher removed the Part being practised.
          if (r.status === 409 && toScreens(data.sections, work.parts).length > 0) {
            const ids = data.sections.flatMap((s) => s.questions.map((q) => q.id));
            setSaved(keepKnown(work, new Set(ids)));
          }
        }
      }
      setNow(Date.now());
      setPhase('intro');
    }
    load().catch(() => {
      setError('Không tải được đề thi, vui lòng tải lại trang.');
      setPhase('failed');
    });
    return () => {
      left = true;
    };
  }, [id]);

  const screens = useMemo(() => (exam ? toScreens(exam.sections, parts) : []), [exam, parts]);
  const isToeic = exam?.skill === 'TOEIC';
  const followAudio = isToeic && mode === 'exam' && !!exam?.audio_url;

  // Runs inside the click that starts or resumes, so the browser allows the audio to play.
  function begin(a: Attempt, audioAt: number) {
    setError('');
    setSaved(null);
    setAttempt(a);
    setNow(Date.now());
    setPhase('running');
    if (isToeic && a.mode === 'exam' && exam?.audio_url) {
      const audio = new Audio(exam.audio_url);
      audio.currentTime = audioAt;
      // Resuming in Reading must not jump back to the last listening group.
      audioSection.current = audioAt
        ? (sectionAt(exam.sections, audioAt * 1000)?.id ?? null)
        : null;
      examAudio.current = audio;
      audio.play().catch(() => {});
    }
  }

  async function start(m: Mode, p: number[]) {
    setError('');
    const { data, error, response } = await browserApi.POST('/v1/exams/{id}/attempts', {
      params: { path: { id } },
      body: isToeic ? { mode: m, parts: p } : undefined,
    });
    if (response.status === 401) return setNeedLogin(true);
    if (!data) return setError(errorMessage(error));
    // Server decides the deadline; keep the same duration on the local clock to ignore clock skew.
    const ms = Date.parse(data.deadline_at) - Date.parse(data.started_at);
    begin({ attemptId: data.id, mode: m, parts: p, deadline: Date.now() + ms }, 0);
  }

  function resume() {
    if (!saved) return;
    setAnswers(saved.answers);
    setFlags(new Set(saved.flags));
    setCur(saved.screen);
    begin(saved, saved.audioAt);
  }

  function discard() {
    clearProgress(localStorage, id);
    setSaved(null);
  }

  /** Shows a screen from its top, or from one question of it. */
  const go = useCallback((screen: number, questionId?: number) => {
    setCur(screen);
    requestAnimationFrame(() => {
      const target = questionId && document.getElementById(questionAnchor(questionId));
      if (target) target.scrollIntoView({ block: 'start' });
      else window.scrollTo({ top: 0 });
    });
  }, []);

  // Keep a copy in this browser: on every change, and the audio position every few seconds.
  const save = useRef(() => {});
  useEffect(() => {
    save.current = () => {
      if (phase !== 'running' || userId == null) return;
      saveProgress(localStorage, id, {
        v: 1,
        userId,
        attemptId,
        mode,
        parts,
        deadline,
        answers,
        flags: [...flags],
        screen: cur,
        audioAt: examAudio.current?.currentTime ?? 0,
      });
    };
    save.current();
  }, [id, userId, phase, attemptId, mode, parts, deadline, answers, flags, cur]);
  useEffect(() => {
    if (phase !== 'running') return;
    const keep = () => save.current();
    const t = setInterval(keep, SAVE_AUDIO_MS);
    window.addEventListener('pagehide', keep);
    return () => {
      clearInterval(t);
      window.removeEventListener('pagehide', keep);
    };
  }, [phase]);

  // Exam mode: show the group the audio has reached. Only on a section change, so the student can
  // still look at other questions while the audio plays.
  // ponytail: seeking is blocked only in the UI (backlog: chặn tua audio).
  const onAudioTime = useRef(() => {});
  useEffect(() => {
    onAudioTime.current = () => {
      const section = sectionAt(exam?.sections ?? [], (examAudio.current?.currentTime ?? 0) * 1000);
      if (!section || section.id === audioSection.current) return;
      audioSection.current = section.id;
      const screen = screenOfSection(screens, section.id);
      if (screen >= 0) go(screen);
    };
  }, [exam, screens, go]);
  useEffect(() => {
    const a = examAudio.current;
    if (!a || phase !== 'running') return;
    const time = () => onAudioTime.current();
    const play = () => setListening(true);
    const pause = () => setListening(false);
    a.addEventListener('timeupdate', time);
    a.addEventListener('play', play);
    a.addEventListener('pause', pause);
    setListening(!a.paused);
    return () => {
      a.removeEventListener('timeupdate', time);
      a.removeEventListener('play', play);
      a.removeEventListener('pause', pause);
    };
  }, [phase]);
  useEffect(() => () => examAudio.current?.pause(), []); // stop the audio when leaving the page

  const submit = useCallback(async () => {
    if (submitted.current) return;
    submitted.current = true;
    setConfirming(false);
    setPhase('submitting');
    const body = {
      answers: Object.entries(answers).map(([q, o]) => ({ question_id: Number(q), option_id: o })),
    };
    const retryLater = (msg: string) => {
      submitted.current = false;
      nextAutoSubmit.current = Date.now() + 10_000;
      setPhase('running');
      setError(msg);
    };
    let error;
    try {
      ({ error } = await browserApi.POST('/v1/attempts/{id}/submit', {
        params: { path: { id: attemptId } },
        body,
      }));
    } catch {
      return retryLater('Mất kết nối. Kiểm tra mạng rồi bấm Nộp bài lại, bài làm vẫn còn nguyên.');
    }
    const code = error?.error.code;
    const final = code === 'time_expired' || code === 'exam_changed'; // retrying can't succeed
    if (error && !final && code !== 'conflict') return retryLater(errorMessage(error));
    clearProgress(localStorage, id);
    if (final) {
      setError(errorMessage(error));
      return setPhase('failed');
    }
    router.push(`/ket-qua/${attemptId}`);
  }, [answers, attemptId, id, router]);

  const left = Math.ceil((deadline - now) / 1000);
  const submitRef = useRef(submit);
  useEffect(() => {
    submitRef.current = submit;
  }, [submit]);
  // Clock tick; submits automatically when time is up.
  useEffect(() => {
    if (phase !== 'running') return;
    const t = setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= deadline && Date.now() >= nextAutoSubmit.current) submitRef.current();
    }, 1000);
    return () => clearInterval(t);
  }, [phase, deadline]);
  useEffect(() => {
    if (phase !== 'running') return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [phase]);

  if (phase === 'loading')
    return (
      <>
        <ExamTopBar title="" />
        <main className="flex-1 px-4 py-8">
          <div className="mx-auto max-w-[640px] h-[420px] rounded-2xl bg-white/70 animate-pulse" />
        </main>
      </>
    );

  if (phase === 'missing' || phase === 'failed' || !exam)
    return (
      <>
        <ExamTopBar title="" />
        <main className="flex-1 px-4 py-8">
          <CenterCard
            icon={<Icon name="search" className="w-7 h-7" strokeWidth={1.9} />}
            title={phase === 'failed' ? error : 'Không tìm thấy đề thi.'}
          >
            {phase === 'missing' && userId == null && (
              <p className="mt-2 text-[14px] text-body">
                Nếu cô gửi link này cho bạn, hãy đăng nhập rồi mở lại.
              </p>
            )}
            <div className="mt-6 flex justify-center gap-3">
              {phase === 'missing' && userId == null && (
                <Link
                  href={`/dang-nhap?next=/lam-bai/${id}`}
                  className="inline-flex h-10 px-5 items-center rounded-md border border-brand text-brand font-bold text-[14px]"
                >
                  Đăng nhập
                </Link>
              )}
              <Link
                href="/phong-thi"
                className="inline-flex h-10 px-5 items-center rounded-md bg-brand text-white font-bold text-[14px]"
              >
                Về phòng thi
              </Link>
            </div>
          </CenterCard>
        </main>
      </>
    );

  if (phase === 'intro')
    return (
      <>
        <ExamTopBar title={exam.title} />
        <main className="flex-1 px-4 py-8">
          <ExamIntro
            exam={exam}
            needLogin={needLogin}
            error={error}
            saved={saved && { ...saved, secondsLeft: Math.ceil((saved.deadline - now) / 1000) }}
            onStart={start}
            onResume={resume}
            onDiscard={discard}
          />
        </main>
      </>
    );

  const total = screens.reduce((n, s) => n + s.questions.length, 0);
  const done = Object.keys(answers).length;
  const last = cur >= screens.length - 1;
  const { section, questions } = screens[Math.min(cur, screens.length - 1)];
  const part = section.part ?? null;
  // Practice: replay this section's slice of the exam audio.
  const clip =
    isToeic &&
    mode === 'practice' &&
    exam.audio_url &&
    section.audio_start_ms != null &&
    section.audio_end_ms != null
      ? { src: exam.audio_url, start: section.audio_start_ms, end: section.audio_end_ms }
      : null;
  const hasText = !!section.passage || section.image_urls.length > 0;
  const reading = (part === 6 || part === 7) && hasText; // text beside its questions on wide screens
  const toggleFlag = (qid: number) =>
    setFlags((f) => {
      const n = new Set(f);
      if (!n.delete(qid)) n.add(qid);
      return n;
    });

  return (
    <>
      <ExamTopBar title={exam.title}>
        {followAudio && (
          <>
            <button
              type="button"
              onClick={() =>
                listening ? examAudio.current?.pause() : examAudio.current?.play().catch(() => {})
              }
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-md bg-brand-sky text-brand font-bold text-[14px]"
            >
              <Icon name="speaker" className="w-4 h-4" strokeWidth={2} />
              {listening ? 'Tạm dừng' : 'Phát audio'}
            </button>
          </>
        )}
        {mode === 'exam' && (
          <span
            className={`inline-flex items-center gap-1.5 font-extrabold rounded-md px-3 h-9 tabular-nums ${left <= 60 ? 'bg-red-50 text-red-600' : 'bg-brand-sky text-brand'}`}
            aria-label="Thời gian còn lại"
          >
            <Icon name="timer" className="w-4 h-4" strokeWidth={2} />
            {formatClock(left)}
          </span>
        )}
        <button
          onClick={() => setConfirming(true)}
          className="h-9 px-4 rounded-md bg-brand text-white font-bold text-[14px] hover:bg-brand-dark"
        >
          Nộp bài
        </button>
      </ExamTopBar>

      <main className="flex-1 px-4 py-8">
        <section
          className={`mx-auto grid lg:grid-cols-[minmax(0,1fr)_280px] gap-6 items-start ${reading ? 'max-w-[1400px]' : 'max-w-site'}`}
        >
          <div className={reading ? 'grid gap-5 items-start xl:grid-cols-2' : 'space-y-5'}>
            {(hasText || section.audio_url || clip) && (
              <div
                key={section.id}
                className={`min-w-0 bg-white rounded-2xl p-6 shadow-sm space-y-4 ${reading ? 'xl:sticky xl:top-20 xl:max-h-[calc(100vh-6rem)] xl:overflow-y-auto' : ''}`}
              >
                {section.audio_url && <audio controls src={section.audio_url} className="w-full" />}
                {clip && <ClipPlayer src={clip.src} startMs={clip.start} endMs={clip.end} />}
                <SectionMedia section={section} />
              </div>
            )}
            <div className="min-w-0 space-y-5">
              {questions.map((q) => (
                <QuestionCard
                  key={q.id}
                  question={q}
                  part={part}
                  chosen={answers[q.id]}
                  flagged={flags.has(q.id)}
                  onChoose={(o) => setAnswers((a) => ({ ...a, [q.id]: o }))}
                  onFlag={() => toggleFlag(q.id)}
                />
              ))}
              <div className="flex justify-between">
                <button
                  onClick={() => go(cur - 1)}
                  disabled={cur === 0}
                  className="h-10 px-5 rounded-md border border-brand bg-white text-brand font-bold text-[14px] disabled:opacity-40"
                >
                  ‹ {questions.length > 1 ? 'Nhóm trước' : 'Câu trước'}
                </button>
                <button
                  onClick={() => (last ? setConfirming(true) : go(cur + 1))}
                  className="h-10 px-5 rounded-md bg-brand text-white font-bold text-[14px] hover:bg-brand-dark"
                >
                  {last ? 'Nộp bài' : questions.length > 1 ? 'Nhóm tiếp ›' : 'Câu tiếp ›'}
                </button>
              </div>
              {error && (
                <p role="alert" className="text-[13px] font-semibold text-red-600">
                  {error}
                </p>
              )}
            </div>
          </div>

          <aside className="bg-white rounded-2xl p-5 shadow-sm lg:sticky lg:top-20">
            <p className="font-extrabold text-brand-ink">Danh sách câu hỏi</p>
            <p className="text-[13px] text-body mt-1">
              Đã làm <b>{done}</b>/{total}
            </p>
            <QuestionPalette
              screens={screens}
              current={cur}
              answers={answers}
              flags={flags}
              onGo={go}
            />
            <div className="mt-4 flex flex-wrap gap-3 text-[12px] text-body">
              <span className="inline-flex items-center gap-1">
                <span className="w-3 h-3 rounded bg-brand" />
                Đã làm
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-3 h-3 rounded border border-gray-300" />
                Chưa làm
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-3 h-3 rounded bg-amber-400" />
                Đánh dấu
              </span>
            </div>
            <button
              onClick={() => setConfirming(true)}
              disabled={phase === 'submitting'}
              className="mt-5 w-full h-10 rounded-md bg-brand text-white font-bold text-[14px] hover:bg-brand-dark disabled:opacity-60"
            >
              {phase === 'submitting' ? 'Đang nộp...' : 'Nộp bài'}
            </button>
          </aside>
        </section>
      </main>

      {confirming && (
        <div
          className="fixed inset-0 z-50 bg-black/40 grid place-items-center px-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-title"
        >
          <div className="bg-white rounded-2xl p-6 max-w-[380px] w-full text-center">
            <div className="mx-auto w-14 h-14 rounded-full bg-brand-sky text-brand grid place-items-center">
              <Icon name="send" className="w-7 h-7" strokeWidth={1.9} />
            </div>
            <p id="confirm-title" className="mt-3 text-[18px] font-extrabold text-brand-ink">
              Nộp bài ngay?
            </p>
            <p className="mt-2 text-[14px] text-body">
              {total - done
                ? `Bạn còn ${total - done} câu chưa làm. Câu bỏ trống sẽ tính là sai.`
                : mode === 'practice'
                  ? 'Bạn đã làm hết các câu.'
                  : `Bạn đã làm hết các câu. Còn ${formatClock(left)} thời gian.`}
            </p>
            <div className="mt-6 flex gap-3">
              <button
                onClick={() => setConfirming(false)}
                className="flex-1 h-10 rounded-md border border-brand text-brand font-bold text-[14px]"
              >
                Làm tiếp
              </button>
              <button
                onClick={submit}
                className="flex-1 h-10 rounded-md bg-brand text-white font-bold text-[14px]"
              >
                Nộp bài
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
