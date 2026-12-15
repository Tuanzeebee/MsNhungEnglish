'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { CenterCard, ExamTopBar } from '@/components/ExamTopBar';
import { Icon } from '@/components/Icon';
import { browserApi, type AttemptResult } from '@/lib/api';
import { formatDuration, LETTERS } from '@/lib/format';

const RING = 326.7; // circumference of r=52

export function AttemptReview({ id }: { id: number }) {
  const [result, setResult] = useState<AttemptResult | null>(null);
  const [status, setStatus] = useState(0);
  const [ring, setRing] = useState(RING);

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
                className="mt-6 inline-flex h-10 px-5 items-center rounded-md bg-brand text-white font-bold text-[14px]"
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
                className="mt-6 inline-flex h-10 px-5 items-center rounded-md bg-brand text-white font-bold text-[14px]"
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
  let n = 0;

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
                <Link
                  href={`/lam-bai/${result.exam_id}`}
                  className="h-10 px-5 inline-flex items-center rounded-md border border-brand text-brand font-bold text-[14px]"
                >
                  Làm lại
                </Link>
                <Link
                  href="/phong-thi"
                  className="h-10 px-5 inline-flex items-center rounded-md bg-brand text-white font-bold text-[14px]"
                >
                  Làm đề khác
                </Link>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl shadow-sm p-6 sm:p-8">
            <h2 className="text-[20px] font-extrabold text-brand-ink">
              Xem lại bài làm & giải thích
            </h2>
            <div className="mt-5 space-y-5">
              {result.sections.map((s, si) => (
                <div key={si} className="space-y-5">
                  {s.audio_url && <audio controls src={s.audio_url} className="w-full" />}
                  {s.passage && (
                    <div className="rounded-xl bg-gray-50 p-5 whitespace-pre-line text-[15px] leading-7 text-brand-ink">
                      {s.passage}
                    </div>
                  )}
                  {s.questions.map((q) => {
                    n++;
                    return (
                      <div
                        key={q.id}
                        className={`rounded-xl border p-5 ${q.is_correct ? 'border-green-200' : 'border-red-200'}`}
                      >
                        <div className="flex items-start gap-3">
                          <span
                            className={`shrink-0 w-7 h-7 rounded-full grid place-items-center text-[13px] font-extrabold text-white ${q.is_correct ? 'bg-green-500' : 'bg-red-500'}`}
                          >
                            {n}
                          </span>
                          <p className="font-bold text-brand-ink text-[16px] whitespace-pre-line">
                            {q.prompt}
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
                                {LETTERS[k]}. {o.content}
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
