import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AppPage } from '@/components/app/AppPage';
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
    <AppPage title="Giỏ hàng" narrow>
      <Suspense fallback={<div className="h-60 rounded-2xl bg-gray-100 animate-pulse" />}>
        <Content />
      </Suspense>
    </AppPage>
  );
}
