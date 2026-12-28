'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { clipOf, type Clip } from '@/components/clip';
import { ClipPlayer } from '@/components/ClipPlayer';
import { CenterCard, ExamTopBar } from '@/components/ExamTopBar';
import { Icon } from '@/components/Icon';
import { SectionMedia } from '@/components/SectionMedia';
import { browserApi, type AttemptResult } from '@/lib/api';
import { formatDuration, LETTERS } from '@/lib/format';

const RING = 326.7; // circumference of r=52

// TOEIC: parts 1-4 are Listening, 5-7 Reading.
function sumParts(scores: AttemptResult['part_scores'], from: number, to: number) {
  const inRange = scores.filter((p) => p.part >= from && p.part <= to);
  return {
    correct: inRange.reduce((n, p) => n + p.correct, 0),
    total: inRange.reduce((n, p) => n + p.total, 0),
  };
}

export function AttemptReview({ id }: { id: number }) {
  const [result, setResult] = useState<AttemptResult | null>(null);
  const [status, setStatus] = useState(0);
  const [ring, setRing] = useState(RING);
  const [onlyWrong, setOnlyWrong] = useState(false);
  const [part, setPart] = useState(0); // 0: every part

  useEffect(() => {
    browserApi.GET('/v1/attempts/{id}', { params: { path: { id } } }).then(({ data, response }) => {
      setStatus(response.status);
      if (!data) return;
      setResult(data);
      document.title = `Kết quả: ${data.exam_title} - Ms.Nhung English`;
      requestAnimationFrame(() =>
        setRing(RING * (1 - (data.total ? data.correct / data.total : 0))),
      );
    });
  }, [id]);

  if (!status)
    return (
      <>
        <ExamTopBar title="" />
        <main className="flex-1 px-4 py-8">
          <div className="mx-auto max-w-[860px] h-[260px] rounded-2xl bg-white/70 animate-pulse" />
        </main>
      </>
    );

  if (!result)
    return (
      <>
        <ExamTopBar title="" />
        <main className="flex-1 px-4 py-8">
          {status === 401 ? (
            <CenterCard
              icon={<Icon name="help" className="w-7 h-7" />}
              title="Đăng nhập để xem kết quả."
            >
              <Link
                href={`/dang-nhap?next=/ket-qua/${id}`}
                className="mt-6 inline-flex h-11 px-5 items-center rounded-md bg-brand text-white font-bold text-[14px]"
              >
                Đăng nhập
              </Link>
            </CenterCard>
          ) : (
            <CenterCard
              icon={<Icon name="search" className="w-7 h-7" />}
              title="Không tìm thấy kết quả bài làm."
            >
              <Link
                href="/phong-thi"
                className="mt-6 inline-flex h-11 px-5 items-center rounded-md bg-brand text-white font-bold text-[14px]"
              >
                Về phòng thi
              </Link>
            </CenterCard>
          )}
        </main>
      </>
    );

  const { correct, total } = result;
  const pct = total ? correct / total : 0;
  const sections = result.sections
    .filter((s) => !part || s.part === part)
    .map((s) => ({ ...s, questions: s.questions.filter((q) => !onlyWrong || !q.is_correct) }))
    .filter((s) => s.questions.length > 0);

  return (
    <>
      <ExamTopBar title={result.exam_title} />
      <main className="flex-1 px-4 py-8">
        <section className="mx-auto max-w-[860px] space-y-6">
          <div className="bg-white rounded-2xl shadow-sm p-6 sm:p-10 flex flex-col sm:flex-row items-center gap-8">
            <div className="relative w-40 h-40 shrink-0">
              <svg viewBox="0 0 120 120" className="w-full h-full -rotate-90" aria-hidden="true">
                <circle
                  cx="60"
                  cy="60"
                  r="52"
                  fill="none"
                  className="stroke-brand-sky"
                  strokeWidth="12"
                />
                <circle
                  cx="60"
                  cy="60"
                  r="52"
                  fill="none"
                  className="stroke-brand"
                  strokeWidth="12"
                  strokeLinecap="round"
                  strokeDasharray={RING}
                  strokeDashoffset={ring}
                  style={{ transition: 'stroke-dashoffset 1s' }}
                />
              </svg>
              <div className="absolute inset-0 grid place-items-center text-center">
                <div>
                  <p className="text-[34px] font-black text-brand leading-none">
                    {correct}/{total}
                  </p>
                  <p className="text-[12px] text-body mt-1">câu đúng</p>
                </div>
              </div>
            </div>
            <div className="flex-1 text-center sm:text-left">
              {result.student_name ? (
                <p className="text-[26px] font-extrabold text-brand-ink">
                  Bài làm của {result.student_name}
                </p>
              ) : (
                <>
                  <p className="text-[26px] font-extrabold text-brand-ink">
                    {pct >= 0.8
                      ? 'Xuất sắc!'
                      : pct >= 0.6
                        ? 'Làm tốt lắm!'
                        : pct >= 0.4
                          ? 'Cố lên nhé!'
                          : 'Cần ôn thêm'}
                  </p>
                  <p className="mt-2 text-body text-[15px]">
                    {pct >= 0.8
                      ? 'Bạn nắm rất chắc phần này. Thử đề khó hơn nhé!'
                      : 'Xem lại giải thích bên dưới, ghi chú những câu sai và làm lại sau 1-2 ngày.'}
                  </p>
                </>
              )}
              <div className="mt-4 flex flex-wrap justify-center sm:justify-start gap-x-6 gap-y-1 text-[14px] text-brand-ink">
                <span className="inline-flex items-center gap-1.5">
                  <Icon name="timer" className="w-4 h-4" strokeWidth={1.9} />
                  Thời gian: <b>{formatDuration(result.duration_seconds)}</b>
                </span>
                <span className="inline-flex items-center gap-1.5 text-green-700">
                  <Icon name="checkCircle" className="w-4 h-4" strokeWidth={1.9} />
                  Đúng: <b>{correct}</b>
                </span>
                <span className="inline-flex items-center gap-1.5 text-red-600">
                  <Icon name="xCircle" className="w-4 h-4" strokeWidth={1.9} />
                  Sai/bỏ trống: <b>{total - correct}</b>
                </span>
              </div>
              <div className="mt-6 flex flex-wrap justify-center sm:justify-start gap-3">
                {result.student_name ? (
                  <Link
                    href={`/quan-tri/ket-qua/${result.exam_id}`}
                    className="h-11 px-5 inline-flex items-center rounded-md border border-brand text-brand font-bold text-[14px]"
                  >
                    ← Kết quả của đề
                  </Link>
                ) : (
                  <>
                    <Link
                      href={`/lam-bai/${result.exam_id}`}
                      className="h-11 px-5 inline-flex items-center rounded-md border border-brand text-brand font-bold text-[14px]"
                    >
                      Làm lại
                    </Link>
                    <Link
                      href="/phong-thi"
                      className="h-11 px-5 inline-flex items-center rounded-md bg-brand text-white font-bold text-[14px]"
                    >
                      Làm đề khác
                    </Link>
                  </>
                )}
              </div>
            </div>
          </div>

          {result.part_scores.length > 0 && (
            <div className="bg-white rounded-2xl shadow-sm p-6 sm:p-8">
              <h2 className="text-[20px] font-extrabold text-brand-ink">Kết quả theo Part</h2>
              <div className="mt-4 grid grid-cols-2 gap-3">
                {(
                  [
                    ['Listening', sumParts(result.part_scores, 1, 4)],
                    ['Reading', sumParts(result.part_scores, 5, 7)],
                  ] as const
                )
                  .filter(([, s]) => s.total > 0)
                  .map(([label, s]) => (
                    <div key={label} className="rounded-xl bg-brand-soft p-4 text-center">
                      <p className="text-[24px] font-extrabold text-brand">
                        {s.correct}/{s.total}
                      </p>
                      <p className="text-[13px] text-brand-ink font-semibold">{label}</p>
                    </div>
                  ))}
              </div>
              <table className="mt-4 w-full text-[14px] text-brand-ink">
                <thead>
                  <tr className="text-left text-body">
                    <th className="py-2 font-semibold">Part</th>
                    <th className="py-2 font-semibold text-right">Đúng</th>
                  </tr>
                </thead>
                <tbody>
                  {result.part_scores.map((p) => (
                    <tr key={p.part} className="border-t border-gray-100">
                      <td className="py-2 font-bold">Part {p.part}</td>
                      <td className="py-2 text-right tabular-nums">
                        {p.correct}/{p.total}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-3 text-[12px] text-body">
                Điểm quy đổi thang TOEIC sẽ có khi cô cập nhật bảng quy đổi của sách.
              </p>
            </div>
          )}

          <div className="bg-white rounded-2xl shadow-sm p-6 sm:p-8">
            <h2 className="text-[20px] font-extrabold text-brand-ink">
              Xem lại bài làm & giải thích
            </h2>
            {result.locked && (
              <p className="mt-4 text-[14px] text-body">
                Đề này hiện là đề bán. Mua đề để xem lại câu hỏi và lời giải.{' '}
                <Link href="/de-chon-loc" className="font-bold text-brand underline">
                  Xem đề chọn lọc
                </Link>
              </p>
            )}
            <div
              className={`mt-4 flex flex-wrap items-center gap-2 text-[14px] ${result.locked ? 'hidden' : ''}`}
            >
              {(
                [
                  [false, `Tất cả (${total})`],
                  [true, `Chỉ câu sai (${total - correct})`],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={label}
                  type="button"
                  aria-pressed={onlyWrong === value}
                  onClick={() => setOnlyWrong(value)}
                  className={`h-11 px-4 rounded-md border font-bold ${onlyWrong === value ? 'border-brand bg-brand text-white' : 'border-gray-300 text-brand-ink'}`}
                >
                  {label}
                </button>
              ))}
              {result.part_scores.length > 1 && (
                <select
                  aria-label="Lọc theo Part"
                  value={part}
                  onChange={(e) => setPart(Number(e.target.value))}
                  className="h-11 rounded-md border border-gray-300 bg-white px-3 font-semibold text-brand-ink"
                >
                  <option value={0}>Mọi Part</option>
                  {result.part_scores.map((p) => (
                    <option key={p.part} value={p.part}>
                      Part {p.part}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <div className="mt-5 space-y-5">
              {!result.locked && sections.length === 0 && (
                <p className="text-[14px] text-body">
                  {result.sections.length
                    ? 'Không có câu nào sai trong phần này.'
                    : 'Đề không còn nữa nên không xem lại được từng câu.'}
                </p>
              )}
              {sections.map((s) => (
                <div key={s.questions[0].id} className="space-y-5">
                  {s.audio_url && !clipOf(s, result.exam_audio_url, true) && (
                    <audio controls src={s.audio_url} className="w-full" />
                  )}
                  <SectionClip clip={clipOf(s, result.exam_audio_url, true)} />
                  {(s.passage || s.image_urls.length > 0) && (
                    <div className="rounded-xl bg-gray-50 p-5">
                      <SectionMedia section={s} />
                    </div>
                  )}
                  {s.transcript && (
                    <details className="rounded-xl border border-gray-200 bg-white p-4">
                      <summary className="cursor-pointer font-bold text-brand text-[14px]">
                        Transcript (lời thoại)
                      </summary>
                      <p className="mt-3 whitespace-pre-line text-[14px] leading-6 text-brand-ink">
                        {s.transcript}
                      </p>
                    </details>
                  )}
                  {s.questions.map((q) => {
                    return (
                      <div
                        key={q.id}
                        className={`rounded-xl border p-5 ${q.is_correct ? 'border-green-200' : 'border-red-200'}`}
                      >
                        <div className="flex items-start gap-3">
                          <span
                            className={`shrink-0 min-w-7 h-7 px-1.5 rounded-full grid place-items-center text-[13px] font-extrabold ${q.is_correct ? 'bg-green-100 text-green-800' : 'bg-red-50 text-red-700'}`}
                          >
                            {q.number}
                          </span>
                          <p className="font-bold text-brand-ink text-[16px] whitespace-pre-line">
                            {q.prompt ||
                              (s.part != null ? `Part ${s.part}: câu hỏi trong audio` : '')}
                          </p>
                        </div>
                        <div className="mt-3 grid sm:grid-cols-2 gap-2 pl-10">
                          {q.options.map((o, k) => {
                            const c =
                              o.id === q.correct_option_id
                                ? 'bg-green-50 border-green-400 text-green-800'
                                : o.id === q.chosen_option_id
                                  ? 'bg-red-50 border-red-400 text-red-700 line-through'
                                  : 'border-gray-200 text-body';
                            return (
                              <span
                                key={o.id}
                                className={`rounded-lg border px-3 py-2 text-[14px] font-semibold ${c}`}
                              >
                                {o.content === LETTERS[k]
                                  ? LETTERS[k]
                                  : `${LETTERS[k]}. ${o.content}`}
                              </span>
                            );
                          })}
                        </div>
                        {q.chosen_option_id === null && (
                          <p className="pl-10 mt-2 text-[13px] text-red-600 font-semibold">
                            Bỏ trống
                          </p>
                        )}
                        {q.explanation && (
                          <p className="mt-3 ml-10 text-[14px] bg-brand-soft rounded-lg p-3 text-brand-ink">
                            <b>Giải thích:</b> {q.explanation}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>
    </>
  );
}

function SectionClip({ clip }: { clip: Clip | null }) {
  return clip && <ClipPlayer src={clip.src} startMs={clip.start} endMs={clip.end} />;
}
