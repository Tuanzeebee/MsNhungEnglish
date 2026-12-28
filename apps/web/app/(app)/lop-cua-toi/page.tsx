import type { Metadata } from 'next';
import { AppPage } from '@/components/app/AppPage';
import { MyClasses } from './MyClasses';

export const metadata: Metadata = {
  title: 'Lớp của tôi',
  robots: { index: false, follow: false },
};

export default function Page() {
  return (
    <AppPage
      title="Lớp của tôi"
      intro="Xem lịch học, học từ vựng của lớp theo từng đoạn và ôn trước đoạn cô sắp kiểm tra."
    >
      <MyClasses />
    </AppPage>
  );
}
