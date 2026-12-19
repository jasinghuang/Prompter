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

export function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  display = String(value),
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  display?: string;
  onChange: (v: number) => void;
}) {
  return (
    <div className="slider">
      <span>{label}</span>
      <output>{display}</output>
      <input
        type="range"
        aria-label={label}
        aria-valuetext={display}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(e.target.valueAsNumber)}
        style={{ '--pct': `${(100 * (value - min)) / (max - min)}%` } as CSSProperties}
      />
    </div>
  );
}

export function Controls({ fontSize, speed, visible, onFontSizeChange, onSpeedChange }: Props) {
  return (
    <div inert={!visible} className={`transport ${visible ? '' : 'pointer-events-none'}`}>
      <Slider label="字号" value={fontSize} min={FONT_SIZE_MIN} max={FONT_SIZE_MAX} onChange={onFontSizeChange} />
      <Slider
        label="速度"
        display={`${speed} 字/分`}
        value={speed}
        min={SPEED_MIN}
        max={SPEED_MAX}
        step={5}
        onChange={onSpeedChange}
      />
    </div>
  );
}
