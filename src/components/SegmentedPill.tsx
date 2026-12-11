export interface SegmentedPillOption<T extends string> {
  value: T;
  label: string;
}

interface Props<T extends string> {
  value: T;
  options: SegmentedPillOption<T>[];
  onSelect: (value: T) => void;
  className?: string;
}

export function SegmentedPill<T extends string>({ value, options, onSelect, className }: Props<T>) {
  return (
    <div
      data-segmented-pill
      className={`flex items-center gap-0.5 rounded-full border border-white/[0.08] bg-surface p-0.5 ${className ?? ''}`}
    >
      {options.map(({ value: v, label }) => {
        const active = value === v;
        return (
          <button
            key={v}
            type="button"
            aria-pressed={active}
            onClick={() => onSelect(v)}
            className={`min-h-11 flex-1 whitespace-nowrap rounded-full px-3.5 text-control transition-[background-color,color,box-shadow,transform] duration-180 ease-[var(--ease-out-expo)] active:scale-[0.96] ${
              active
                ? 'bg-text-primary font-semibold text-canvas shadow-[0_1px_6px_rgba(0,0,0,0.4)]'
                : 'text-secondary hover:bg-white/[0.05] hover:text-white'
            }`}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}
