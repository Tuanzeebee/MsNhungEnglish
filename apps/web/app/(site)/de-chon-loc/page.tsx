import type { Metadata } from 'next';
import { Suspense } from 'react';
import { SectionTitle } from '@/components/SectionTitle';
import { getShop } from '@/lib/data';
import { Shop } from './Shop';

export const metadata: Metadata = {
  title: 'Đề chọn lọc',
  description:
    'Bộ đề do cô Nhung chọn lọc: làm bài có chấm điểm, xem lời giải từng câu ngay trên web.',
  alternates: { canonical: '/de-chon-loc' },
};

async function Exams() {
  return <Shop shop={await getShop()} />;
}

export default function Page() {
  return (
    <>
      <section className="bg-brand-soft px-4 py-12 md:py-14">
        <div className="mx-auto max-w-[820px] text-center">
          <SectionTitle as="h1">Đề chọn lọc</SectionTitle>
          <p className="mt-5 text-[15px] leading-7 text-brand-ink font-semibold">
            Những đề cô Nhung chọn kỹ để ôn khảo sát và TOEIC. Mua một lần, làm bài có chấm điểm và
            xem lời giải từng câu.
          </p>
        </div>
      </section>
      <section className="px-4 py-10 md:py-14">
        <div className="mx-auto max-w-site">
          <Suspense fallback={<div className="h-[420px] rounded-lg bg-gray-50 animate-pulse" />}>
            <Exams />
          </Suspense>
        </div>
      </section>
    </>
  );
}
