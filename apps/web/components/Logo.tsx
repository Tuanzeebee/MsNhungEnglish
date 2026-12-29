// The logo file is brand-logos/01-n-dan-loi.svg. The N and the star keep their colors everywhere;
// the name turns white on dark backgrounds (`light`, and the Orbit theme: see globals.css).
export function Logo({
  light = false,
  className = 'h-11',
}: {
  light?: boolean;
  className?: string;
}) {
  return (
    <svg
      viewBox="20 14 860 226"
      className={`w-auto select-none ${className} ${light ? 'logo-light' : ''}`}
      aria-hidden="true"
    >
      <use href="/logo.svg#logo" />
    </svg>
  );
}
