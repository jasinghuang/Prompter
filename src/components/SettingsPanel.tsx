import type { CSSProperties, ReactNode } from 'react';
import {
  Settings,
  X,
  Type,
  AlignJustify,
  FlipHorizontal,
  Gauge,
  MoveHorizontal,
  Move,
  AlignLeft,
  AlignCenter,
  AlignRight,
} from 'lucide-react';
import {
  TeleprompterSettings,
  TextAlign,
  FONT_SIZE_MIN,
  FONT_SIZE_MAX,
  LETTER_SPACING_MIN,
  LETTER_SPACING_MAX,
  LINE_HEIGHT_MIN,
  LINE_HEIGHT_MAX,
  PADDING_MIN,
  PADDING_MAX,
} from '../types';
import { SPEED_MIN, SPEED_MAX } from '../lib/speed';
import { Toggle } from './Toggle';
import { Dialog } from './Dialog';

interface Props {
  open: boolean;
  notice?: ReactNode;
  settings: TeleprompterSettings;
  onChange: (patch: Partial<TeleprompterSettings>) => void;
  onClose: () => void;
}

function Slider({
  label,
  icon,
  value,
  min,
  max,
  step,
  suffix,
  onChange,
}: {
  label: string;
  icon: React.ReactNode;
  value: number;
  min: number;
  max: number;
  step: number;
  suffix?: string;
  onChange: (v: number) => void;
}) {
  const dec = () => onChange(Math.max(min, +(value - step).toFixed(step < 1 ? 2 : 0)));
  const inc = () => onChange(Math.min(max, +(value + step).toFixed(step < 1 ? 2 : 0)));
  const pct = max > min ? `${Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100))}%` : '0%';

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-sm">
        <span className="flex items-center gap-2">
          <span className="text-text-muted">{icon}</span>
          <span className="text-sm font-semibold text-white">{label}</span>
        </span>
        <span className="rounded-md border border-white/[0.06] bg-white/[0.05] px-2 py-0.5 font-mono text-xs font-medium tabular-nums text-white/95">
          {value}
          {suffix}
        </span>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={dec}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/[0.07] bg-white/[0.04] text-sm font-medium text-secondary transition-[background-color,border-color,color,transform] duration-150 hover:border-white/[0.14] hover:bg-white/[0.09] hover:text-white active:scale-[0.94]"
          aria-label={`减小${label}`}
        >
          −
        </button>
        <input
          type="range"
          aria-label={label}
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(parseFloat(e.target.value))}
          style={{ '--range-pct': pct } as CSSProperties}
          className="range-input"
        />
        <button
          type="button"
          onClick={inc}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/[0.07] bg-white/[0.04] text-sm font-medium text-secondary transition-[background-color,border-color,color,transform] duration-150 hover:border-white/[0.14] hover:bg-white/[0.09] hover:text-white active:scale-[0.94]"
          aria-label={`增大${label}`}
        >
          +
        </button>
      </div>
    </div>
  );
}

const ALIGN_OPTIONS: { value: TextAlign; Icon: typeof AlignLeft; label: string }[] = [
  { value: 'left', Icon: AlignLeft, label: '左对齐' },
  { value: 'center', Icon: AlignCenter, label: '居中对齐' },
  { value: 'right', Icon: AlignRight, label: '右对齐' },
];

export function SettingsPanel({ open, notice, settings, onChange, onClose }: Props) {
  if (!open) return null;

  return (
    <Dialog label="设置" onClose={onClose} drawer>
      {/* 横屏与桌面端为右侧暗房抽屉；竖屏窄屏为底部半屏抽屉，便于边调边看 */}
      <div className="settings-drawer surface-raised glass-surface relative flex h-full w-80 max-w-[86vw] flex-col border-l border-white/[0.09]">
        {/* 竖屏底部抽屉指示把手 */}
        <div aria-hidden="true" className="hidden justify-center pt-2.5 portrait:max-sm:flex">
          <span className="h-1 w-9 rounded-full bg-white/15" />
        </div>

        {/* Sticky Header */}
        <div className="shrink-0 flex items-center justify-between border-b border-white/[0.06] px-6 pb-3.5 pt-[calc(0.75rem+var(--safe-top-bar))] portrait:max-sm:pt-2.5">
          <h2 className="flex items-center gap-2 text-page-title text-white">
            <Settings size={18} className="text-accent" /> 设置
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-11 w-11 items-center justify-center rounded-full text-text-muted transition-[background-color,color,transform] duration-150 hover:bg-white/10 hover:text-white active:scale-[0.94]"
            aria-label="关闭设置"
          >
            <X size={19} />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="relative flex-1 overflow-y-auto px-6 pt-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
          <div className="space-y-5">
            {notice}
            <Slider
              label="字号"
              icon={<Type size={15} />}
              value={settings.fontSize}
              min={FONT_SIZE_MIN}
              max={FONT_SIZE_MAX}
              step={2}
              suffix="px"
              onChange={(v) => onChange({ fontSize: v })}
            />
            <Slider
              label="字间距"
              icon={<MoveHorizontal size={15} />}
              value={settings.letterSpacing}
              min={LETTER_SPACING_MIN}
              max={LETTER_SPACING_MAX}
              step={0.01}
              suffix="em"
              onChange={(v) => onChange({ letterSpacing: v })}
            />
            <Slider
              label="行距"
              icon={<AlignJustify size={15} />}
              value={settings.lineHeight}
              min={LINE_HEIGHT_MIN}
              max={LINE_HEIGHT_MAX}
              step={0.1}
              onChange={(v) => onChange({ lineHeight: v })}
            />
            <Slider
              label="两边间距"
              icon={<Move size={15} />}
              value={settings.horizontalPadding}
              min={PADDING_MIN}
              max={PADDING_MAX}
              step={1}
              suffix="%"
              onChange={(v) => onChange({ horizontalPadding: v })}
            />
            <Slider
              label="滚动速度"
              icon={<Gauge size={15} />}
              value={settings.scrollSpeed}
              min={SPEED_MIN}
              max={SPEED_MAX}
              step={10}
              suffix=" 字/分"
              onChange={(v) => onChange({ scrollSpeed: v })}
            />

            {/* 对齐方式 — 统一槽位分段器 */}
            <div className="space-y-2 border-t border-white/[0.06] pt-5">
              <span className="flex items-center gap-2">
                <AlignLeft size={15} className="text-text-muted" />
                <span className="text-sm font-semibold text-white">对齐方式</span>
              </span>
              <div className="grid grid-cols-3 gap-1 rounded-2xl border border-white/[0.07] bg-canvas/70 p-1">
                {ALIGN_OPTIONS.map(({ value, Icon, label }) => {
                  const active = settings.textAlign === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={active}
                      title={label}
                      aria-label={label}
                      onClick={() => onChange({ textAlign: value })}
                      className={`flex min-h-11 items-center justify-center rounded-xl transition-[background-color,color,box-shadow,transform] duration-180 ease-[var(--ease-out-expo)] active:scale-[0.95] ${
                        active
                          ? 'bg-accent-muted text-accent shadow-[inset_0_1px_0_rgba(212,164,50,0.25)]'
                          : 'text-secondary hover:bg-white/[0.06] hover:text-white'
                      }`}
                    >
                      <Icon size={17} />
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 镜像翻转 */}
            <Toggle
              icon={<FlipHorizontal size={15} className="text-text-muted" />}
              label="镜像翻转"
              checked={settings.mirror}
              onChange={(v) => onChange({ mirror: v })}
            />
          </div>
          {/* 底部滚动渐隐提示 */}
          <div aria-hidden="true" className="drawer-scroll-fade pointer-events-none sticky -bottom-6 -mx-6 mt-2 h-6" />
        </div>
      </div>
    </Dialog>
  );
}
