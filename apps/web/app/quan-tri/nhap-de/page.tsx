import type { Metadata } from 'next';
import { ImportUpload } from './ImportUpload';

export const metadata: Metadata = { title: 'Nhập đề ETS' };

export default function Page() {
  return <ImportUpload />;
}
