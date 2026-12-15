// Section heading with the star decoration (.title-spark), as in legacy-html.
export function SectionTitle({
  children,
  as: Tag = 'h2',
  className = 'text-center',
}: {
  children: React.ReactNode;
  as?: 'h1' | 'h2';
  className?: string;
}) {
  return (
    <Tag className={`text-[30px] sm:text-[38px] font-extrabold text-brand-ink ${className}`}>
      <span className="title-spark">{children}</span>
    </Tag>
  );
}
