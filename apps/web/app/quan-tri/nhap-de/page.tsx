import type { Metadata } from 'next';
import { Header } from '@/components/Header';
import { StaffOnly } from '../StaffOnly';
import { ImportUpload } from './ImportUpload';

export const metadata: Metadata = {
  title: 'Nhập đề ETS',
  robots: { index: false, follow: false },
};

export default function Page() {
  return (
    <div className="bg-brand-soft min-h-screen">
      <Header />
      <StaffOnly next="/quan-tri/nhap-de">
        <ImportUpload />
      </StaffOnly>
    </div>
  );
}
