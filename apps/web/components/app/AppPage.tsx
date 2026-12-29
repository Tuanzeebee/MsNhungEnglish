import type { ReactNode } from 'react';

/** A page of the web app: title, one line about it, content. */
export function AppPage({
  title,
  intro,
  narrow = false,
  children,
}: {
  title?: string;
  intro?: string;
  narrow?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="app-page">
      <div className={narrow ? 'mx-auto max-w-[860px]' : ''}>
        {title && (
          <header className="mb-4 max-w-[720px] md:mb-9">
            <h1 className="text-[28px] leading-tight font-extrabold text-brand-ink md:text-[36px]">
              {title}
            </h1>
            {intro && (
              <p className="mt-2 mb-6 text-[15px] leading-7 font-semibold text-brand-ink">
                {intro}
              </p>
            )}
          </header>
        )}
        {children}
      </div>
    </div>
  );
}
