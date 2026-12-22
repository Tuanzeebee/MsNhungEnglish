import type { Metadata } from 'next';
import { Suspense } from 'react';
import { SectionTitle } from '@/components/SectionTitle';
import { SAMPLE_STUDENTS, StudentCard } from '@/components/ShowcaseCards';
import { getShowcase } from '@/lib/data';

export const metadata: Metadata = {
  title: 'Thành tích học viên',
  description: 'Kết quả thi của học viên Ms.Nhung English.',
};

async function Students() {
  const real = await getShowcase('student');
  return (
    <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-10">
      {(real.length ? real : SAMPLE_STUDENTS).map((s, i) => (
        <StudentCard key={s.id} item={s} index={i} />
      ))}
    </div>
  );
}

export default function Page() {
  return (
    <>
      <section className="bg-brand-soft px-4 py-12 md:py-14">
        <div className="mx-auto max-w-[820px] text-center">
          <SectionTitle as="h1">Thành tích học viên</SectionTitle>
          <p className="mt-4 text-[15px] leading-7 text-brand-ink font-semibold">
            Nơi ghi lại kết quả của các bạn học viên trên hành trình học tiếng Anh cùng cô Nhung.
          </p>
        </div>
      </section>
      <section className="bg-white px-4 py-14 md:py-20">
        <div className="mx-auto max-w-site">
          <Suspense fallback={<div className="h-[640px] rounded-lg bg-gray-50 animate-pulse" />}>
            <Students />
          </Suspense>
        </div>
      </section>
    </>
  );
}
