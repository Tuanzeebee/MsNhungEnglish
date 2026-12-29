import Link from 'next/link';
import { Icon } from './Icon';

// Compact top bar for the exam and result screens (legacy lam-bai.html).
export function ExamTopBar({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <header className="sticky top-0 z-40 bg-white shadow-[0_1px_3px_rgba(0,0,0,.08)]">
      <div className="mx-auto max-w-site px-4 h-14 flex items-center gap-4">
        <Link
          href="/phong-thi"
          className="text-brand-ink font-bold text-[15px] inline-flex min-h-11 min-w-11 items-center gap-1 shrink-0"
          aria-label="Về phòng thi"
        >
          <Icon name="arrowLeft" className="h-5 w-5" />{' '}
          <span className="hidden sm:inline">Phòng thi</span>
        </Link>
        <p className="flex-1 text-center font-extrabold text-brand-ink truncate">{title}</p>
        <div className="flex items-center gap-2 shrink-0 min-w-[40px]">{children}</div>
      </div>
    </header>
  );
}

export function CenterCard({
  icon,
  title,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <section className="mx-auto max-w-[520px] bg-white rounded-2xl p-10 text-center">
      <div className="mx-auto w-14 h-14 rounded-full bg-brand-sky text-brand grid place-items-center">
        {icon}
      </div>
      <p className="mt-4 font-bold text-brand-ink">{title}</p>
      {children}
    </section>
  );
}
