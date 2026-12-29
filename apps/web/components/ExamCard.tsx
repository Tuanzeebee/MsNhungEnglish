import Image from 'next/image';
import Link from 'next/link';
import type { ExamSummary } from '@/lib/api';
import { COVER_IMG, IMG } from '@/lib/images';
import { Icon } from './Icon';

// Colored band per skill (tokens: --color-skill-*).
export const SKILL_BAND: Record<string, string> = {
  Grammar: 'bg-skill-grammar',
  Reading: 'bg-skill-reading',
  Listening: 'bg-skill-listening',
  Vocabulary: 'bg-skill-vocabulary',
  Writing: 'bg-skill-writing',
  TOEIC: 'bg-skill-toeic',
};

export function ExamCard({ exam }: { exam: ExamSummary }) {
  return (
    <article className="group bg-white rounded-lg border border-gray-200 hover:border-brand hover:shadow-md transition flex flex-col overflow-hidden">
      <div className="relative h-[130px] overflow-hidden">
        <Image
          src={IMG[COVER_IMG[exam.cover] ?? 'manHeadphones']}
          alt=""
          fill
          sizes="(min-width: 1024px) 270px, (min-width: 640px) 50vw, 100vw"
          className="object-cover group-hover:scale-105 transition duration-500"
        />
        <span className="absolute top-0 right-0 bg-white text-brand text-[13px] font-extrabold rounded-bl-md px-2 py-1">
          Ms.Nhung · {exam.skill}
        </span>
        <span
          className={`absolute bottom-0 inset-x-0 ${SKILL_BAND[exam.skill] ?? 'bg-brand'} text-white text-center text-[15px] font-extrabold tracking-wider py-1`}
        >
          ĐỀ THI THỬ
        </span>
      </div>
      <div className="p-4 flex-1 flex flex-col">
        <h3 className="text-[17px] font-bold leading-snug text-brand-ink line-clamp-2 sm:min-h-[46px]">
          {exam.title}
        </h3>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[14px] text-body">
          <span className="inline-flex items-center gap-1">
            <Icon name="clock" className="w-3.5 h-3.5" strokeWidth={2} />
            {exam.minutes} phút
          </span>
          <span className="inline-flex items-center gap-1">
            <Icon name="help" className="w-3.5 h-3.5" strokeWidth={2} />
            {exam.question_count} câu hỏi
          </span>
        </div>
        {exam.attempt_count > 0 && (
          <p className="mt-1.5 text-[14px] text-body inline-flex items-center gap-1">
            <Icon name="cap" className="w-3.5 h-3.5" strokeWidth={2} />
            {exam.attempt_count.toLocaleString('vi-VN')} lượt đã làm
          </p>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          <span className="inline-block bg-brand-sky text-brand text-[13px] font-semibold rounded px-2 py-1">
            {exam.skill}
          </span>
          <span className="inline-block bg-gray-100 text-body text-[13px] font-semibold rounded px-2 py-1">
            {exam.level}
          </span>
          {exam.is_sample && (
            <span
              className="inline-block bg-tint-cream text-tint-cream-ink text-[13px] font-semibold rounded px-2 py-1"
              title="Dữ liệu mẫu"
            >
              Đề mẫu
            </span>
          )}
        </div>
        <Link
          href={`/lam-bai/${exam.id}`}
          className="mt-auto pt-4 text-[15px] font-bold text-brand inline-flex items-center gap-1 group-hover:gap-2 transition-all"
        >
          Vào thi ngay <span>›</span>
        </Link>
      </div>
    </article>
  );
}
