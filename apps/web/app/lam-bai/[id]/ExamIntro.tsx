import Image from 'next/image';
import Link from 'next/link';
import type { PublicExam } from '@/lib/api';
import { formatClock } from '@/lib/format';
import { COVER_IMG, IMG } from '@/lib/images';
import type { Progress } from './progress';
import { hasListening } from './screens';
import { type Mode, ToeicModePicker } from './ToeicModePicker';

/** The exam's cover page: what it is, sign-in when needed, resume unfinished work, or start. */
export function ExamIntro({
  exam,
  needLogin,
  error,
  saved,
  onStart,
  onResume,
  onDiscard,
}: {
  exam: PublicExam;
  needLogin: boolean;
  error: string;
  saved: (Progress & { secondsLeft: number }) | null;
  onStart: (mode: Mode, parts: number[]) => void;
  onResume: () => void;
  onDiscard: () => void;
}) {
  const isToeic = exam.skill === 'TOEIC';
  const total = exam.question_count;
  return (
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
        <span className="inline-block bg-brand-sky text-brand text-[13px] font-bold rounded px-2 py-1">
          {exam.skill}
        </span>
        {exam.is_sample && (
          <span className="ml-2 inline-block bg-tint-cream text-tint-cream-ink text-[13px] font-bold rounded px-2 py-1">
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
              <p className="text-[14px]">{l}</p>
            </div>
          ))}
        </div>
        {!isToeic && (
          <ul className="mt-6 text-left text-[15px] text-body space-y-2 bg-gray-50 rounded-xl p-4">
            <li>
              • Đồng hồ bắt đầu chạy khi bấm <b>Bắt đầu làm bài</b>, hết giờ bài sẽ tự nộp.
            </li>
            <li>
              • Có thể chuyển qua lại giữa các câu và <b>đánh dấu</b> câu chưa chắc để xem lại.
            </li>
            <li>• Nộp bài xong sẽ có điểm ngay và giải thích chi tiết từng câu.</li>
          </ul>
        )}
        {needLogin ? (
          <div className="mt-8 rounded-xl bg-brand-soft p-4">
            <p className="text-[15px] font-semibold text-brand-ink">
              Đăng nhập (miễn phí) để làm bài và lưu kết quả.
            </p>
            <div className="mt-3 flex justify-center gap-3">
              <Link
                href={`/dang-nhap?next=/lam-bai/${exam.id}`}
                className="h-11 px-5 inline-flex items-center rounded-md bg-brand text-white font-bold text-[15px]"
              >
                Đăng nhập
              </Link>
              <Link
                href={`/dang-ky?next=/lam-bai/${exam.id}`}
                className="h-11 px-5 inline-flex items-center rounded-md border border-brand text-brand font-bold text-[15px]"
              >
                Đăng ký
              </Link>
            </div>
          </div>
        ) : saved ? (
          <div className="mt-8 rounded-xl border-2 border-brand p-5">
            <p className="text-[18px] font-extrabold text-brand-ink">Bạn đang làm dở</p>
            <p className="mt-1 text-[15px] text-body">
              {saved.mode === 'practice' && `Ôn luyện Part ${saved.parts.join(', ')} · `}
              Đã làm {Object.keys(saved.answers).length} câu
              {saved.mode === 'exam' && ` · còn ${formatClock(saved.secondsLeft)}`}
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={onResume}
                className="h-11 px-6 rounded-md bg-brand text-white font-extrabold hover:bg-brand-dark"
              >
                Làm tiếp
              </button>
              <button
                type="button"
                onClick={onDiscard}
                className="h-11 px-5 rounded-md border border-gray-300 text-body font-bold text-[15px]"
              >
                Bỏ, làm lại từ đầu
              </button>
            </div>
          </div>
        ) : isToeic ? (
          <ToeicModePicker
            minutes={exam.minutes}
            total={total}
            available={[
              ...new Set(exam.sections.flatMap((s) => (s.part != null ? [s.part] : []))),
            ].sort((a, b) => a - b)}
            listening={hasListening(exam.sections) && !!exam.audio_url} // a mixed exam has no audio for the whole test
            onStart={onStart}
          />
        ) : (
          <button
            onClick={() => onStart('exam', [])}
            className="mt-8 h-12 px-8 rounded-md bg-brand text-white font-extrabold hover:bg-brand-dark"
          >
            Bắt đầu làm bài
          </button>
        )}
        {error && (
          <p role="alert" className="mt-4 text-[14px] font-semibold text-red-600">
            {error}
          </p>
        )}
      </div>
    </section>
  );
}
