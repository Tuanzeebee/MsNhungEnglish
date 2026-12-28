import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AppPage } from '@/components/app/AppPage';
import { OrderView } from './OrderView';

export const metadata: Metadata = {
  title: 'Đơn hàng',
  robots: { index: false, follow: false },
};
// A per-student page under the app layout, whose menu reads usePathname(): render it per request.
export const instant = false;

export default function Page({ params }: PageProps<'/don-hang/[code]'>) {
  return (
    <AppPage narrow>
      <Suspense>
        {params.then(({ code }) => (
          <OrderView key={code} code={code} />
        ))}
      </Suspense>
    </AppPage>
  );
}
