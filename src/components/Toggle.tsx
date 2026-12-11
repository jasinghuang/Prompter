import type { ReactNode } from 'react';

interface Props {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  icon?: ReactNode;
}

/**
 * 设置项开关：左 icon + 标题，右 switch。
 * 滑块用 left-0.5 锚定 + translate-x 平移，配合轻回弹曲线。
 */
export function Toggle({ checked, onChange, label, icon }: Props) {
  return (
    <div className="flex items-center justify-between border-t border-white/[0.06] pt-5">
      <div className="flex items-center gap-2">
        {icon}
        <span className="block text-sm font-semibold text-white">{label}</span>
      </div>
      <button
        type="button"
        role="switch"
        aria-label={label}
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative h-11 w-12 rounded-full before:absolute before:inset-x-0 before:top-2.5 before:h-6 before:rounded-full before:border before:transition-[background-color,border-color] before:duration-200 ${
          checked
            ? 'before:border-accent/60 before:bg-accent'
            : 'before:border-white/[0.09] before:bg-white/[0.08] hover:before:bg-white/[0.13]'
        }`}
      >
        <span
          className={`absolute left-0.5 top-3 h-5 w-5 rounded-full bg-white shadow-[0_1px_4px_rgba(0,0,0,0.4)] transition-transform duration-200 ease-[var(--ease-tactile)] ${
            checked ? 'translate-x-6' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  );
}
