import Link from 'next/link';
import { Footer } from '@/components/Footer';
import { Header } from '@/components/Header';

export default function NotFound() {
  return (
    <>
      <Header />
      <main className="bg-brand-soft px-4 py-20 text-center">
        <p className="text-[64px] font-black text-brand leading-none">404</p>
        <p className="mt-4 text-[18px] font-bold text-brand-ink">Không tìm thấy trang bạn cần.</p>
        <Link
          href="/"
          className="mt-6 inline-flex h-11 px-6 items-center rounded-md bg-brand text-white font-bold"
        >
          Về trang chủ
        </Link>
      </main>
      <Footer />
    </>
  );
}
