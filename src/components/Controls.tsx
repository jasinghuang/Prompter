import { Play, Timer } from 'lucide-react';
import { CountdownSeconds, FONT_SIZE_MIN, FONT_SIZE_MAX } from '../types';
import { SPEED_MIN, SPEED_MAX } from '../lib/speed';

interface Props {
  fontSize: number;
  speed: number;
  visible: boolean;
  onFontSizeChange: (v: number) => void;
  onSpeedChange: (v: number) => void;
  /** 显式开始提词按钮回调（传入时展示播放主钮） */
  onStartPlay?: () => void;
  /** 空稿件时禁用开始提词 */
  playDisabled?: boolean;
  /** 开拍倒计时秒数（0=关闭 / 3=3秒） */
  countdownSeconds?: CountdownSeconds;
  onToggleCountdown?: () => void;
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

export function Controls({
  fontSize,
  speed,
  visible,
  onFontSizeChange,
  onSpeedChange,
  onStartPlay,
  playDisabled = false,
  countdownSeconds = 0,
  onToggleCountdown,
}: Props) {
  return (
    <div
      inert={!visible}
      className={`glass-bar surface-bar absolute bottom-[calc(1rem+env(safe-area-inset-bottom))] left-[max(1rem,env(safe-area-inset-left))] right-[max(1rem,env(safe-area-inset-right))] z-50 flex flex-col gap-2.5 rounded-2xl border border-white/10 px-4 py-3 transition-[opacity,translate,scale,background-color] duration-300 sm:flex-row sm:items-center sm:gap-4 ${
        visible ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-2 opacity-0'
      }`}
    >
      {onStartPlay && (
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            disabled={playDisabled}
            onClick={onStartPlay}
            className="action-primary flex-1 sm:flex-none"
          >
            <Play size={15} className="fill-current" />
            开始提词
          </button>
          {onToggleCountdown && (
            <button
              type="button"
              aria-pressed={countdownSeconds > 0}
              aria-label={countdownSeconds > 0 ? '关闭3秒倒计时' : '开启3秒倒计时'}
              title={countdownSeconds > 0 ? '开拍前倒计时 3 秒（点击关闭）' : '开启开拍前 3 秒倒计时'}
              onClick={onToggleCountdown}
              className={`flex h-11 shrink-0 items-center gap-1 rounded-full border px-3 text-xs font-semibold tabular-nums transition-colors active:scale-[0.96] ${
                countdownSeconds > 0
                  ? 'border-accent/40 bg-accent-muted text-accent'
                  : 'border-border bg-white/5 text-secondary hover:bg-white/10 hover:text-white'
              }`}
            >
              <Timer size={14} />
              <span>3s</span>
            </button>
          )}
        </div>
      )}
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
