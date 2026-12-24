import type { Metadata } from 'next';
import { Suspense } from 'react';
import { getShop } from '@/lib/data';
import { CartView } from './Cart';

export const metadata: Metadata = {
  title: 'Giỏ hàng',
  robots: { index: false, follow: false },
};

async function Content() {
  return <CartView shop={await getShop()} />;
}

export default function Page() {
  return (
    <section className="min-h-[60vh] px-4 py-10 md:py-14">
      <div className="mx-auto max-w-[760px]">
        <h1 className="text-[28px] font-extrabold text-brand-ink">Giỏ hàng</h1>
        <Suspense fallback={<div className="mt-6 h-60 rounded-2xl bg-gray-50 animate-pulse" />}>
          <Content />
        </Suspense>
      </div>
    </section>
  );
}
