import type { Metadata } from 'next';
import { Suspense } from 'react';
import { DeckEditor } from './DeckEditor';

export const metadata: Metadata = { title: 'Kho từ vựng' };
// AdminShell renders this page only after it knows the user is staff, so prerender can't see it.
export const instant = false;

export default function Page({ params }: PageProps<'/quan-tri/tu-vung/[id]'>) {
  return (
    <Suspense>
      {params.then(({ id }) => (
        <DeckEditor id={Number(id) > 0 ? Number(id) : -1} />
      ))}
    </Suspense>
  );
}
