export function Logo({ light = false }: { light?: boolean }) {
  return (
    <span className="flex items-center gap-2 select-none">
      <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true">
        <rect
          x="1"
          y="1"
          width="38"
          height="38"
          rx="11"
          className={light ? 'fill-white/12' : 'fill-brand'}
        />
        <path
          d="M12 28V12l14 16V12"
          fill="none"
          stroke="#fff"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="31" cy="30" r="3" className="fill-brand-accent" />
      </svg>
      <span className="leading-none">
        <span
          className={`block text-[17px] font-extrabold tracking-tight ${light ? 'text-white' : 'text-brand'}`}
        >
          Ms.Nhung
        </span>
        <span
          className={`block text-[10px] font-bold tracking-[0.28em] ${light ? 'text-white' : 'text-brand-ink'}`}
        >
          ENGLISH
        </span>
      </span>
    </span>
  );
}
