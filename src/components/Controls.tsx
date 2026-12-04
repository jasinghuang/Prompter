import { FONT_SIZE_MIN, FONT_SIZE_MAX } from '../types';
import { SPEED_MIN, SPEED_MAX } from '../lib/speed';

interface Props {
  fontSize: number;
  speed: number;
  visible: boolean;
  onFontSizeChange: (v: number) => void;
  onSpeedChange: (v: number) => void;
}

/** 参数组：暗淡标签 + 数值胶囊 + 滑块，组内间距紧凑。
 *  宽屏两组横排 1:2（字号:速度，对齐 iOS bottomControls 轨道分配）；窄屏竖排各占全宽 */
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
  return (
    <div className={`flex min-w-0 items-center gap-1.5 ${className}`}>
      <span className="shrink-0 text-xs text-secondary">{label}</span>
      <span className="shrink-0 rounded-md bg-white/10 px-2.5 py-0.5 font-mono text-sm font-semibold tabular-nums text-white">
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
        className="range-input"
      />
    </div>
  );
}

export function Controls({ fontSize, speed, visible, onFontSizeChange, onSpeedChange }: Props) {
  return (
    <div
      inert={!visible}
      className={`absolute bottom-[calc(1rem+env(safe-area-inset-bottom))] left-[max(1rem,env(safe-area-inset-left))] right-[max(1rem,env(safe-area-inset-right))] z-50 flex flex-col gap-2.5 rounded-2xl border border-white/10 glass-bar px-4 py-3 transition-[opacity,translate,scale,background-color] duration-300 sm:flex-row sm:items-center sm:gap-4 ${
        visible ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-2 opacity-0'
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
