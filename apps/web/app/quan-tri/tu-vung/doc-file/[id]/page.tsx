import type { Metadata } from 'next';
import { Suspense } from 'react';
import { FileResult } from './FileResult';

export const metadata: Metadata = { title: 'AI đọc từ vựng' };
// AdminShell renders this page only after it knows the user is staff, so prerender can't see it.
export const instant = false;

export default function Page({ params }: PageProps<'/quan-tri/tu-vung/doc-file/[id]'>) {
  return (
    <Suspense>
      {params.then(({ id }) => (
        <FileResult id={Number(id) > 0 ? Number(id) : -1} />
      ))}
    </Suspense>
  );
}
