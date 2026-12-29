import Image from 'next/image';

/** A person's photo, or a silhouette when there is none. Never use stock photos as real people. */
export function Portrait({
  bg,
  src,
  alt = '',
  hint,
}: {
  bg: string;
  src?: string;
  alt?: string;
  /** Says "Thêm ảnh" on the silhouette: for sample cards only. */
  hint?: boolean;
}) {
  return (
    <div className={`h-[240px] rounded-lg ${bg} overflow-hidden relative ${src ? '' : 'pt-4'}`}>
      {src ? (
        <Image
          src={src}
          alt={alt}
          fill
          unoptimized // uploads are already small, and nothing here can resize them
          sizes="(min-width: 1024px) 364px, 85vw"
          className="object-cover object-[center_25%]"
        />
      ) : (
        <svg
          viewBox="0 0 200 190"
          className="h-full mx-auto text-brand-ink/15"
          fill="currentColor"
          aria-hidden="true"
        >
          <circle cx="100" cy="72" r="34" />
          <path d="M30 190c4-46 34-70 70-70s66 24 70 70z" />
        </svg>
      )}
      {hint && !src && (
        <span className="absolute bottom-2 right-2 text-[12px] font-semibold text-brand-ink/80 bg-white/80 rounded px-1.5 py-0.5">
          Thêm ảnh
        </span>
      )}
    </div>
  );
}
