import type { CSSProperties } from 'react';
import { FONT_SIZE_MIN, FONT_SIZE_MAX } from '../types';
import { SPEED_MIN, SPEED_MAX } from '../lib/speed';

interface Props {
  fontSize: number;
  speed: number;
  visible: boolean;
  onFontSizeChange: (v: number) => void;
  onSpeedChange: (v: number) => void;
}

/** 参数组：暗淡标签 + 等宽数值胶囊 + 流金进度滑块，宽屏 1:2 比例排布 */
function ParamGroup({
  label,
  value,
  min,
  max,
  step,
  className = '',
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  className?: string;
  onChange: (v: number) => void;
}) {
  const pct = max > min ? `${Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100))}%` : '0%';
  return (
    <div className={`flex min-w-0 items-center gap-2 ${className}`}>
      <span className="shrink-0 text-xs font-medium tracking-wide text-secondary">{label}</span>
      <span className="min-w-[2.75rem] shrink-0 rounded-lg border border-white/[0.07] bg-white/[0.07] px-2 py-0.5 text-center font-mono text-sm font-semibold tabular-nums text-white">
        {value}
      </span>
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseInt(e.target.value, 10))}
        style={{ '--range-pct': pct } as CSSProperties}
        className="range-input"
      />
    </div>
  );
}

export function Controls({
  fontSize,
  speed,
  visible,
  onFontSizeChange,
  onSpeedChange,
}: Props) {
  return (
    <div
      inert={!visible}
      className={`glass-bar surface-dock absolute bottom-[calc(1rem+env(safe-area-inset-bottom))] left-[max(1rem,env(safe-area-inset-left))] right-[max(1rem,env(safe-area-inset-right))] z-50 mx-auto flex max-w-3xl flex-col gap-2 rounded-2xl border border-white/[0.09] px-4 py-2.5 transition-[opacity,transform] duration-300 ease-[var(--ease-out-expo)] sm:flex-row sm:items-center sm:gap-6 sm:px-5 ${
        visible ? 'translate-y-0 scale-100 opacity-100' : 'pointer-events-none translate-y-3 scale-[0.98] opacity-0'
      }`}
    >
      <ParamGroup
        label="字号"
        value={fontSize}
        min={FONT_SIZE_MIN}
        max={FONT_SIZE_MAX}
        step={2}
        className="sm:flex-1"
        onChange={onFontSizeChange}
      />
      <ParamGroup
        label="速度"
        value={speed}
        min={SPEED_MIN}
        max={SPEED_MAX}
        step={10}
        className="sm:flex-[2]"
        onChange={onSpeedChange}
      />
    </div>
  );
}
