import type { Metadata } from 'next';
import { Purchases } from './Purchases';

export const metadata: Metadata = {
  title: 'Đề đã mua',
  robots: { index: false, follow: false },
};

export default function Page() {
  return (
    <section className="min-h-[60vh] px-4 py-10 md:py-14">
      <div className="mx-auto max-w-[860px]">
        <h1 className="text-[28px] font-extrabold text-brand-ink">Đề đã mua</h1>
        <Purchases />
      </div>
    </section>
  );
}
