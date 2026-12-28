import type { Metadata } from 'next';
import { AppPage } from '@/components/app/AppPage';
import { Badges } from './Badges';

export const metadata: Metadata = {
  title: 'Huy hiệu của tôi',
  robots: { index: false, follow: false },
};

export default function Page() {
  return (
    <AppPage title="Huy hiệu của tôi">
      <Badges />
    </AppPage>
  );
}
