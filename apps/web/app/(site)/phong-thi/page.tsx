import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { AttemptHistory } from '@/components/AttemptHistory';
import { SectionTitle } from '@/components/SectionTitle';
import { getExams } from '@/lib/data';
import { ExamBrowser } from './ExamBrowser';

export const metadata: Metadata = {
  title: 'Phòng thi thử miễn phí',
  description:
    'Luyện đề tiếng Anh do cô Nhung biên soạn: đồng hồ đếm giờ, chấm điểm ngay và giải thích từng câu.',
  alternates: { canonical: '/phong-thi' },
};

async function Exams() {
  return <ExamBrowser exams={await getExams()} />;
}

export default function TestRoomPage() {
  return (
    <>
      <section className="relative bg-brand-soft px-4 py-14 md:py-16 overflow-hidden">
        <div className="mx-auto max-w-[820px] text-center">
          <SectionTitle as="h1">Phòng thi thử miễn phí</SectionTitle>
          <p className="mt-5 text-[15px] leading-7 text-brand-ink font-semibold">
            Không gian luyện đề trực tuyến do cô Nhung biên soạn: ngữ pháp, từ vựng, đọc hiểu và
            luyện thi. Làm bài có đồng hồ đếm giờ, chấm điểm ngay khi nộp và xem giải thích chi tiết
            từng câu để biết mình sai ở đâu.
          </p>
        </div>
      </section>

      <section className="px-4 py-10 md:py-14">
        <div className="mx-auto max-w-site">
          <Suspense fallback={<div className="h-[420px] rounded-lg bg-gray-50 animate-pulse" />}>
            <Exams />
          </Suspense>

          <div className="md:ml-[232px]">
            <div className="mt-14">
              <h2 className="text-[26px] font-extrabold text-brand-ink">Lịch sử làm bài của bạn</h2>
              <div className="mt-5">
                <AttemptHistory />
              </div>
            </div>

            {/* Phase 2 teaser: paid courses are not built yet */}
            <div className="mt-14 rounded-2xl bg-gradient-to-r from-brand to-brand-hero-via p-6 sm:p-8 text-white flex flex-col sm:flex-row items-center gap-6">
              <div className="flex-1">
                <p className="text-[13px] font-bold uppercase tracking-wider text-amber-300">
                  Sắp ra mắt
                </p>
                <h3 className="mt-1 text-2xl font-extrabold">Bộ đề & khóa học online trả phí</h3>
                <p className="mt-2 text-white/85 text-[14px]">
                  Video bài giảng, bộ đề đầy đủ và chữa bài chi tiết từ cô Nhung. Để lại số điện
                  thoại để nhận ưu đãi mở bán.
                </p>
              </div>
              <Link
                href="/#kiem-tra"
                className="h-11 px-6 inline-flex items-center rounded-md bg-white text-brand font-bold shrink-0"
              >
                Nhận thông báo
              </Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
