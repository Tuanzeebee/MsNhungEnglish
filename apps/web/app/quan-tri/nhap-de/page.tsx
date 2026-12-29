import type { Metadata } from 'next';
import { ImportUpload } from './ImportUpload';

export const metadata: Metadata = { title: 'Nhập đề từ file' };
// AdminShell renders this page only after it knows the user is staff, so prerender can't see it.
export const instant = false;

export default function Page() {
  return <ImportUpload />;
}
