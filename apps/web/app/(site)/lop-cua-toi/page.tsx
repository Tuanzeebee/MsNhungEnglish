import type { Metadata } from 'next';
import { SectionTitle } from '@/components/SectionTitle';
import { MyClasses } from './MyClasses';

export const metadata: Metadata = {
  title: 'Lớp của tôi',
  robots: { index: false, follow: false },
};

export default function Page() {
  return (
    <>
      <section className="bg-brand-soft px-4 py-12 md:py-14">
        <div className="mx-auto max-w-[820px] text-center">
          <SectionTitle as="h1">Lớp của tôi</SectionTitle>
          <p className="mt-4 text-[15px] leading-7 text-brand-ink font-semibold">
            Học flashcard từ vựng của lớp theo từng đoạn, ôn trước đoạn cô sắp kiểm tra.
          </p>
        </div>
      </section>
      <section className="px-4 py-10">
        <div className="mx-auto max-w-site">
          <MyClasses />
        </div>
      </section>
    </>
  );
}
