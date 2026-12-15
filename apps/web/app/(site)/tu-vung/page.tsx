import type { Metadata } from 'next';
import { Suspense } from 'react';
import { SectionTitle } from '@/components/SectionTitle';
import { getVocabSets } from '@/lib/data';
import { VocabTrainer } from './VocabTrainer';

export const metadata: Metadata = {
  title: 'Học từ vựng mỗi ngày',
  description:
    'Flashcard từ vựng tiếng Anh theo chủ đề: phiên âm, ví dụ, phát âm và bài kiểm tra nhanh.',
  alternates: { canonical: '/tu-vung' },
};

async function Trainer() {
  return <VocabTrainer sets={await getVocabSets()} />;
}

export default function VocabPage() {
  return (
    <>
      <section className="bg-brand-soft px-4 py-12 md:py-14">
        <div className="mx-auto max-w-[820px] text-center">
          <SectionTitle as="h1">Học từ vựng mỗi ngày</SectionTitle>
          <p className="mt-4 text-[15px] leading-7 text-brand-ink font-semibold">
            Chọn chủ đề, lật thẻ để xem nghĩa, nghe phát âm và đánh dấu từ đã thuộc. Cuối mỗi chủ đề
            có bài kiểm tra nhanh.
          </p>
        </div>
      </section>
      <section className="px-4 py-10">
        <div className="mx-auto max-w-site">
          <Suspense fallback={<div className="h-[420px] rounded-lg bg-gray-50 animate-pulse" />}>
            <Trainer />
          </Suspense>
        </div>
      </section>
    </>
  );
}
