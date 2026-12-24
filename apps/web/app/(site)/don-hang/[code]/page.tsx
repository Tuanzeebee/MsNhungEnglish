import type { Metadata } from 'next';
import { Suspense } from 'react';
import { OrderView } from './OrderView';

export const metadata: Metadata = {
  title: 'Đơn hàng',
  robots: { index: false, follow: false },
};
// A per-student page under the site layout, whose Header reads usePathname(): render it per request.
export const instant = false;

export default function Page({ params }: PageProps<'/don-hang/[code]'>) {
  return (
    <section className="min-h-[60vh] px-4 py-10 md:py-14">
      <div className="mx-auto max-w-[860px]">
        <Suspense>
          {params.then(({ code }) => (
            <OrderView key={code} code={code} />
          ))}
        </Suspense>
      </div>
    </section>
  );
}
