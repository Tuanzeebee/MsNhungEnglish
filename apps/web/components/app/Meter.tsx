export function Meter({ value, max, label }: { value: number; max: number; label: string }) {
  const shown = Math.min(value, max);
  return (
    <span
      className="app-meter"
      role="progressbar"
      aria-label={label}
      aria-valuenow={shown}
      aria-valuemin={0}
      aria-valuemax={max}
    >
      <i style={{ width: `${max ? (shown / max) * 100 : 0}%` }} />
    </span>
  );
}
