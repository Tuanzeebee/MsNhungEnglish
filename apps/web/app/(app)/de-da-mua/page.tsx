import type { Metadata } from 'next';
import { AppPage } from '@/components/app/AppPage';
import { Purchases } from './Purchases';

export const metadata: Metadata = {
  title: 'Đề đã mua',
  robots: { index: false, follow: false },
};

export default function Page() {
  return (
    <AppPage title="Đề đã mua" narrow>
      <Purchases />
    </AppPage>
  );
}
