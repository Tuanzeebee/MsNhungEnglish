import { LEVELS, type Level } from '@/lib/levels';

/** Chips "Tất cả · A2 · B1 …" for the levels that `items` have; nothing when there is nothing to choose between. */
export function LevelFilter({
  items,
  value,
  onChange,
}: {
  items: { level: Level }[];
  value: Level;
  onChange: (level: Level) => void;
}) {
  const used = LEVELS.filter((l) => items.some((i) => i.level === l));
  // While a level is picked the chips stay, or there would be no way back to the rest.
  if (!value && (!used.length || (used.length === 1 && items.every((i) => i.level)))) return null;
  return (
    <div role="group" aria-label="Lọc theo trình độ" className="flex flex-wrap gap-2">
      {(['', ...used] as Level[]).map((l) => (
        <button
          key={l}
          type="button"
          aria-pressed={value === l}
          onClick={() => onChange(l)}
          className={`min-h-11 rounded-lg border-2 px-3.5 text-[15px] font-bold ${value === l ? 'border-brand bg-brand text-white' : 'border-gray-200 bg-white text-brand-ink hover:border-brand/50'}`}
        >
          {l || 'Tất cả'}
        </button>
      ))}
    </div>
  );
}

export function LevelBadge({ level }: { level: Level }) {
  return level ? (
    <span className="inline-block rounded-full border border-brand/30 bg-brand-sky px-2.5 py-0.5 align-middle text-[13px] font-bold text-brand-ink">
      {level}
    </span>
  ) : null;
}
