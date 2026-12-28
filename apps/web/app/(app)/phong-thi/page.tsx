import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { AttemptHistory } from '@/components/AttemptHistory';
import { AppPage } from '@/components/app/AppPage';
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
    <AppPage
      title="Phòng thi thử"
      intro="Luyện đề có đồng hồ đếm giờ, chấm điểm ngay khi nộp và xem giải thích từng câu."
    >
      <Suspense fallback={<div className="h-[420px] rounded-2xl bg-gray-100 animate-pulse" />}>
        <Exams />
      </Suspense>
      <div className="mt-14">
        <h2 className="text-[26px] font-extrabold text-brand-ink">Lịch sử làm bài của bạn</h2>
        <div className="mt-5">
          <AttemptHistory />
        </div>
      </div>

      {/* The way from the free exams to the shop */}
      <div className="mt-14 rounded-2xl bg-gradient-to-r from-brand to-brand-hero-via p-6 sm:p-8 text-white flex flex-col sm:flex-row items-center gap-6">
        <div className="flex-1">
          <h3 className="text-2xl font-extrabold">Muốn luyện thêm đề hay?</h3>
          <p className="mt-2 text-white/85 text-[14px]">
            Xem các đề cô Nhung chọn lọc để ôn khảo sát và TOEIC, có chấm điểm và lời giải từng câu.
          </p>
        </div>
        <Link
          href="/de-chon-loc"
          className="h-11 px-6 inline-flex items-center rounded-md bg-white text-brand font-bold shrink-0"
        >
          Xem đề chọn lọc
        </Link>
      </div>
    </AppPage>
  );
}
