import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AuthForm } from '@/components/AuthForm';

export const metadata: Metadata = { title: 'Đăng ký', robots: { index: false } };

export default function Page() {
  return (
    <section className="bg-brand-soft px-4 py-14 min-h-[60vh]">
      <Suspense>
        <AuthForm mode="register" />
      </Suspense>
    </section>
  );
}
