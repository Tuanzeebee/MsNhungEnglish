// Placeholder portrait (silhouette) until real photos exist. Never use stock photos as real people.
export function Portrait({ bg }: { bg: string }) {
  return (
    <div className={`h-[200px] rounded-lg ${bg} overflow-hidden relative pt-4`}>
      <svg
        viewBox="0 0 200 190"
        className="h-full mx-auto text-brand-ink/15"
        fill="currentColor"
        aria-hidden="true"
      >
        <circle cx="100" cy="72" r="34" />
        <path d="M30 190c4-46 34-70 70-70s66 24 70 70z" />
      </svg>
      <span className="absolute bottom-2 right-2 text-[10px] font-semibold text-brand-ink/60 bg-white/70 rounded px-1.5 py-0.5">
        Thêm ảnh
      </span>
    </div>
  );
}
