'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { errorMessage } from '@msnhung/api-client';
import { ClipPlayer } from '@/components/ClipPlayer';
import { CenterCard, ExamTopBar } from '@/components/ExamTopBar';
import { Icon } from '@/components/Icon';
import { SectionMedia } from '@/components/SectionMedia';
import { browserApi, type PublicExam } from '@/lib/api';
import { formatClock, LETTERS } from '@/lib/format';
import { COVER_IMG, IMG } from '@/lib/images';
import { type Mode, ToeicModePicker } from './ToeicModePicker';

// Parts 1-2 print no question: it is in the audio.
const NO_PROMPT: Record<number, string> = {
  1: 'Nghe và chọn câu mô tả đúng nhất bức ảnh.',
  2: 'Nghe câu hỏi và chọn câu trả lời phù hợp nhất.',
};

type Phase = 'loading' | 'missing' | 'failed' | 'intro' | 'running' | 'submitting';

export function ExamRunner({ id }: { id: number }) {
  const router = useRouter();
  const [exam, setExam] = useState<PublicExam | null>(null);
  const [phase, setPhase] = useState<Phase>('loading');
  const [error, setError] = useState('');
  const [needLogin, setNeedLogin] = useState(false);
  const [attemptId, setAttemptId] = useState(0);
  const [deadline, setDeadline] = useState(0); // local ms timestamp
  const [now, setNow] = useState(0);
  const [cur, setCur] = useState(0);
  const [answers, setAnswers] = useState<Record<number, number>>({}); // question id → option id
  const [flags, setFlags] = useState<Set<number>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const [mode, setMode] = useState<Mode>('exam');
  const [parts, setParts] = useState<number[]>([]); // practice: chosen TOEIC parts
  const [listening, setListening] = useState(false); // exam-mode audio playing
  const examAudio = useRef<HTMLAudioElement | null>(null);
  const audioSection = useRef(-1); // section the exam audio is in (to follow it once per section)
  const submitted = useRef(false);
  const nextAutoSubmit = useRef(0); // backoff for auto-submit retries after the deadline

  useEffect(() => {
    const failed = () => {
      setError('Không tải được đề thi, vui lòng tải lại trang.');
      setPhase('failed');
    };
    browserApi
      .GET('/v1/exams/{id}', { params: { path: { id } } })
      .then(({ data, response }) => {
        if (!data) return response.status === 404 ? setPhase('missing') : failed();
        setExam(data);
        setPhase('intro');
        document.title = `${data.title} - Ms.Nhung English`;
      })
      .catch(failed);
  }, [id]);

  // Questions in order, each with its section (passage / audio). Practice keeps the chosen parts.
  const questions = useMemo(
    () =>
      exam?.sections
        .filter((s) => !parts.length || (s.part != null && parts.includes(s.part)))
        .flatMap((s) => s.questions.map((q) => ({ ...q, section: s }))) ?? [],
    [exam, parts],
  );
  const isToeic = exam?.skill === 'TOEIC';
  const followAudio = isToeic && mode === 'exam' && !!exam?.audio_url;

  async function start(m: Mode = 'exam', p: number[] = []) {
    setError('');
    const { data, error, response } = await browserApi.POST('/v1/exams/{id}/attempts', {
      params: { path: { id } },
      body: isToeic ? { mode: m, parts: m === 'practice' ? p : [] } : undefined,
    });
    if (response.status === 401) return setNeedLogin(true);
    if (!data) return setError(errorMessage(error));
    // Server decides the deadline; keep the same duration on the local clock to ignore clock skew.
    const ms = Date.parse(data.deadline_at) - Date.parse(data.started_at);
    setMode(m);
    setParts(m === 'practice' ? p : []);
    setAttemptId(data.id);
    setDeadline(Date.now() + ms);
    setNow(Date.now());
    setPhase('running');
    // Created and played inside the click that started the attempt, so autoplay is allowed.
    if (isToeic && m === 'exam' && exam?.audio_url) {
      examAudio.current = new Audio(exam.audio_url);
      examAudio.current.play().catch(() => {});
    }
  }

  // Exam mode: jump to the first question of the section the audio has reached. Only on a section
  // change, so the student can still look at other questions while the audio plays.
  // ponytail: seeking is blocked only in the UI (backlog: chặn tua audio).
  const onAudioTime = useRef(() => {});
  useEffect(() => {
    onAudioTime.current = () => {
      const t = (examAudio.current?.currentTime ?? 0) * 1000;
      let si = -1;
      exam?.sections.forEach((s, i) => {
        if (s.audio_start_ms != null && s.audio_start_ms <= t) si = i;
      });
      if (si === audioSection.current || si < 0 || !exam) return;
      audioSection.current = si;
      const first = questions.findIndex((x) => x.section.id === exam.sections[si].id);
      if (first >= 0) setCur(first);
    };
  }, [exam, questions]);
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
    if (code === 'time_expired' || code === 'exam_changed') {
      setError(errorMessage(error));
      return setPhase('failed'); // final: retrying can't succeed
    }
    if (error && code !== 'conflict') return retryLater(errorMessage(error));
    router.push(`/ket-qua/${attemptId}`);
  }, [answers, attemptId, router]);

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
            <Link
              href="/phong-thi"
              className="mt-6 inline-flex h-10 px-5 items-center rounded-md bg-brand text-white font-bold text-[14px]"
            >
              Về phòng thi
            </Link>
          </CenterCard>
        </main>
      </>
    );

  const total = questions.length;
  const done = Object.keys(answers).length;

  if (phase === 'intro')
    return (
      <>
        <ExamTopBar title={exam.title} />
        <main className="flex-1 px-4 py-8">
          <section className="mx-auto max-w-[640px] bg-white rounded-2xl shadow-sm overflow-hidden text-center">
            <div className="relative h-[170px]">
              <Image
                src={IMG[COVER_IMG[exam.cover] ?? 'manHeadphones']}
                alt=""
                fill
                sizes="640px"
                className="object-cover"
                priority
              />
              <div className="absolute inset-0 bg-gradient-to-t from-white via-white/10 to-transparent" />
            </div>
            <div className="px-6 pb-8 sm:px-10 sm:pb-10 -mt-6 relative">
              <span className="inline-block bg-brand-sky text-brand text-[12px] font-bold rounded px-2 py-1">
                {exam.skill}
              </span>
              {exam.is_sample && (
                <span className="ml-2 inline-block bg-tint-cream text-tint-cream-ink text-[12px] font-bold rounded px-2 py-1">
                  Đề mẫu
                </span>
              )}
              <h1 className="mt-3 text-[26px] sm:text-[30px] font-extrabold text-brand-ink leading-tight">
                {exam.title}
              </h1>
              <div className="mt-6 grid grid-cols-3 gap-3 text-brand-ink">
                {[
                  [total, 'câu hỏi'],
                  [exam.minutes, 'phút'],
                  [exam.level, 'trình độ'],
                ].map(([v, l]) => (
                  <div key={l} className="rounded-xl bg-brand-soft p-4">
                    <p className="text-[20px] sm:text-[24px] font-extrabold text-brand">{v}</p>
                    <p className="text-[13px]">{l}</p>
                  </div>
                ))}
              </div>
              {!isToeic && (
                <ul className="mt-6 text-left text-[14px] text-body space-y-2 bg-gray-50 rounded-xl p-4">
                  <li>
                    • Đồng hồ bắt đầu chạy khi bấm <b>Bắt đầu làm bài</b>, hết giờ bài sẽ tự nộp.
                  </li>
                  <li>
                    • Có thể chuyển qua lại giữa các câu và <b>đánh dấu</b> câu chưa chắc để xem
                    lại.
                  </li>
                  <li>• Nộp bài xong sẽ có điểm ngay và giải thích chi tiết từng câu.</li>
                </ul>
              )}
              {needLogin ? (
                <div className="mt-8 rounded-xl bg-brand-soft p-4">
                  <p className="text-[14px] font-semibold text-brand-ink">
                    Đăng nhập (miễn phí) để làm bài và lưu kết quả.
                  </p>
                  <div className="mt-3 flex justify-center gap-3">
                    <Link
                      href={`/dang-nhap?next=/lam-bai/${id}`}
                      className="h-10 px-5 inline-flex items-center rounded-md bg-brand text-white font-bold text-[14px]"
                    >
                      Đăng nhập
                    </Link>
                    <Link
                      href={`/dang-ky?next=/lam-bai/${id}`}
                      className="h-10 px-5 inline-flex items-center rounded-md border border-brand text-brand font-bold text-[14px]"
                    >
                      Đăng ký
                    </Link>
                  </div>
                </div>
              ) : isToeic ? (
                <ToeicModePicker
                  minutes={exam.minutes}
                  total={total}
                  available={[
                    ...new Set(exam.sections.flatMap((s) => (s.part != null ? [s.part] : []))),
                  ].sort((a, b) => a - b)}
                  onStart={start}
                />
              ) : (
                <button
                  onClick={() => start()}
                  className="mt-8 h-12 px-8 rounded-md bg-brand text-white font-extrabold hover:bg-brand-dark"
                >
                  Bắt đầu làm bài
                </button>
              )}
              {error && (
                <p role="alert" className="mt-4 text-[13px] font-semibold text-red-600">
                  {error}
                </p>
              )}
            </div>
          </section>
        </main>
      </>
    );

  const q = questions[cur];
  // Practice: replay this section's slice of the exam audio.
  const clip =
    isToeic &&
    mode === 'practice' &&
    exam.audio_url &&
    q.section.audio_start_ms != null &&
    q.section.audio_end_ms != null
      ? { src: exam.audio_url, start: q.section.audio_start_ms, end: q.section.audio_end_ms }
      : null;
  const toggleFlag = () =>
    setFlags((f) => {
      const n = new Set(f);
      if (n.has(q.id)) n.delete(q.id);
      else n.add(q.id);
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
        <section className="mx-auto max-w-site grid lg:grid-cols-[1fr_280px] gap-6 items-start">
          <div className="space-y-5">
            {(q.section.passage ||
              q.section.audio_url ||
              q.section.image_urls.length > 0 ||
              clip) && (
              <div className="bg-white rounded-2xl p-6 shadow-sm space-y-4">
                {q.section.audio_url && (
                  <audio controls src={q.section.audio_url} className="w-full" />
                )}
                {clip && (
                  <ClipPlayer
                    key={q.section.id}
                    src={clip.src}
                    startMs={clip.start}
                    endMs={clip.end}
                  />
                )}
                <SectionMedia section={q.section} />
              </div>
            )}
            <div className="bg-white rounded-2xl p-6 sm:p-8 shadow-sm">
              <div className="flex items-center justify-between">
                <p className="text-[14px] font-bold text-brand">
                  Câu {cur + 1}/{total}
                </p>
                <button
                  onClick={toggleFlag}
                  className={`text-[13px] font-bold rounded-md px-3 py-1.5 border ${flags.has(q.id) ? 'bg-amber-400 border-amber-400 text-white' : 'border-gray-300 text-body'}`}
                >
                  <span className="inline-flex items-center gap-1">
                    <Icon name="flag" className="w-3.5 h-3.5" strokeWidth={1.9} />
                    Đánh dấu
                  </span>
                </button>
              </div>
              <h2 className="mt-4 text-[20px] font-bold text-brand-ink leading-snug whitespace-pre-line">
                {q.prompt || (q.section.part != null && NO_PROMPT[q.section.part]) || ''}
              </h2>
              <div
                role="radiogroup"
                className={
                  q.options.every((o, k) => o.content === LETTERS[k])
                    ? 'mt-6 grid grid-cols-4 gap-3' // letter-only options (TOEIC Part 1-2)
                    : 'mt-6 space-y-3'
                }
              >
                {q.options.map((o, k) => {
                  const on = answers[q.id] === o.id;
                  return (
                    <button
                      key={o.id}
                      role="radio"
                      aria-checked={on}
                      onClick={() => setAnswers((a) => ({ ...a, [q.id]: o.id }))}
                      className={`w-full text-left flex items-center gap-3 rounded-xl border-2 px-4 py-3 transition ${on ? 'border-brand bg-brand-soft' : 'border-gray-200 hover:border-brand/50'}`}
                    >
                      <span
                        className={`w-8 h-8 shrink-0 rounded-full grid place-items-center font-extrabold text-[14px] ${on ? 'bg-brand text-white' : 'bg-gray-100 text-brand-ink'}`}
                      >
                        {LETTERS[k]}
                      </span>
                      {o.content !== LETTERS[k] && (
                        <span className="text-[16px] text-brand-ink font-semibold">
                          {o.content}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              <div className="mt-8 flex justify-between">
                <button
                  onClick={() => setCur(cur - 1)}
                  disabled={cur === 0}
                  className="h-10 px-5 rounded-md border border-brand text-brand font-bold text-[14px] disabled:opacity-40"
                >
                  ‹ Câu trước
                </button>
                <button
                  onClick={() => (cur < total - 1 ? setCur(cur + 1) : setConfirming(true))}
                  className="h-10 px-5 rounded-md bg-brand text-white font-bold text-[14px] hover:bg-brand-dark"
                >
                  {cur === total - 1 ? 'Nộp bài' : 'Câu tiếp ›'}
                </button>
              </div>
              {error && (
                <p role="alert" className="mt-4 text-[13px] font-semibold text-red-600">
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
            <div className="mt-4 grid grid-cols-6 lg:grid-cols-5 gap-2">
              {questions.map((x, i) => {
                const cls = flags.has(x.id)
                  ? 'bg-amber-400 text-white border-amber-400'
                  : answers[x.id]
                    ? 'bg-brand text-white border-brand'
                    : 'border-gray-300 text-brand-ink';
                return (
                  <button
                    key={x.id}
                    onClick={() => setCur(i)}
                    aria-label={`Câu ${i + 1}`}
                    className={`h-9 rounded-md border text-[13px] font-bold ${cls} ${i === cur ? 'ring-2 ring-offset-1 ring-brand' : ''}`}
                  >
                    {i + 1}
                  </button>
                );
              })}
            </div>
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
