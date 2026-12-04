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
    <div data-segmented-pill className={`flex items-center gap-0.5 rounded-full glass-button p-0.5 ${className ?? ''}`}>
      {options.map(({ value: v, label }) => (
        <button
          key={v}
          aria-pressed={value === v}
          onClick={() => onSelect(v)}
          className={`min-h-11 flex-1 whitespace-nowrap rounded-full px-3 text-control transition-colors ${
            value === v ? 'bg-white text-canvas' : 'text-secondary hover:text-white'
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
