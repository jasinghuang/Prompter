import type { ReactNode } from 'react';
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
  RotateCcw,
  ScanLine,
} from 'lucide-react';
import {
  DEFAULT_SETTINGS,
  GuidePosition,
  TeleprompterSettings,
  TextAlign,
  FONT_SIZE_MIN,
  FONT_SIZE_MAX,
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

interface ScenePreset {
  id: string;
  label: string;
  patch: Pick<TeleprompterSettings, 'fontSize' | 'lineHeight' | 'horizontalPadding' | 'guidePosition' | 'mirror'>;
}

const SCENE_PRESETS: ScenePreset[] = [
  {
    id: 'landscape-tripod',
    label: '横屏支架',
    patch: { fontSize: 64, lineHeight: 1.6, horizontalPadding: 8, guidePosition: 'top', mirror: false },
  },
  {
    id: 'beamsplitter',
    label: '分光镜',
    patch: { fontSize: 72, lineHeight: 1.5, horizontalPadding: 10, guidePosition: 'center', mirror: true },
  },
  {
    id: 'handheld',
    label: '近距手持',
    patch: { fontSize: 44, lineHeight: 1.5, horizontalPadding: 6, guidePosition: 'top', mirror: false },
  },
];

const LETTER_SPACING_PRESETS: { label: string; value: number }[] = [
  { label: '紧凑', value: 0 },
  { label: '常规', value: 0.05 },
  { label: '宽松', value: 0.12 },
];

const GUIDE_POSITION_OPTIONS: { value: GuidePosition; label: string }[] = [
  { value: 'top', label: '靠上（贴镜头）' },
  { value: 'center', label: '居中（分光镜）' },
];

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

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-sm">
        <span className="flex items-center gap-2">
          <span className="text-text-muted">{icon}</span>
          <span className="text-sm font-semibold text-white">{label}</span>
        </span>
        <span className="font-mono tabular-nums text-white">
          {value}
          {suffix}
        </span>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={dec}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-white/5 text-sm text-secondary transition-colors hover:bg-white/10 hover:text-white active:scale-[0.96]"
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
          className="range-input"
        />
        <button
          type="button"
          onClick={inc}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-white/5 text-sm text-secondary transition-colors hover:bg-white/10 hover:text-white active:scale-[0.96]"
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

function isPresetActive(settings: TeleprompterSettings, preset: ScenePreset): boolean {
  const { patch } = preset;
  return (
    settings.fontSize === patch.fontSize &&
    settings.lineHeight === patch.lineHeight &&
    settings.horizontalPadding === patch.horizontalPadding &&
    settings.guidePosition === patch.guidePosition &&
    settings.mirror === patch.mirror
  );
}

function closestSpacingValue(current: number): number {
  let best = LETTER_SPACING_PRESETS[0].value;
  let minDiff = Math.abs(current - best);
  for (const opt of LETTER_SPACING_PRESETS) {
    const diff = Math.abs(current - opt.value);
    if (diff < minDiff) {
      minDiff = diff;
      best = opt.value;
    }
  }
  return best;
}

export function SettingsPanel({ open, notice, settings, onChange, onClose }: Props) {
  if (!open) return null;

  const activeSpacing = closestSpacingValue(settings.letterSpacing);

  const handleReset = () => {
    onChange({
      fontSize: DEFAULT_SETTINGS.fontSize,
      letterSpacing: DEFAULT_SETTINGS.letterSpacing,
      lineHeight: DEFAULT_SETTINGS.lineHeight,
      horizontalPadding: DEFAULT_SETTINGS.horizontalPadding,
      scrollSpeed: DEFAULT_SETTINGS.scrollSpeed,
      textAlign: DEFAULT_SETTINGS.textAlign,
      mirror: DEFAULT_SETTINGS.mirror,
      guidePosition: DEFAULT_SETTINGS.guidePosition,
      countdownSeconds: DEFAULT_SETTINGS.countdownSeconds,
    });
  };

  return (
    <Dialog label="设置" onClose={onClose} drawer>
      {/* 横屏与桌面端保持右侧抽屉（不挡左侧大片正文）；竖屏窄屏切换底部半屏抽屉方便实时预览 */}
      <div className="settings-drawer surface-raised glass-surface relative flex h-full w-80 max-w-[85vw] flex-col border-l border-white/10">
        {/* Sticky Header */}
        <div className="shrink-0 flex items-center justify-between border-b border-white/5 px-5 pb-3 pt-[calc(0.75rem+var(--safe-top-bar))] portrait:max-sm:pt-4">
          <h2 className="flex items-center gap-2 text-page-title text-white">
            <Settings size={20} className="text-secondary" /> 设置
          </h2>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handleReset}
              aria-label="恢复默认设置"
              title="恢复默认设置"
              className="flex h-11 items-center gap-1 rounded-full px-3 text-xs font-medium text-secondary transition-colors hover:bg-white/10 hover:text-white active:scale-[0.96]"
            >
              <RotateCcw size={13} />
              <span>恢复默认</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex h-11 w-11 items-center justify-center rounded-full text-text-muted transition-colors hover:bg-white/10 hover:text-white active:scale-[0.96]"
              aria-label="关闭设置"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="relative flex-1 overflow-y-auto px-5 pt-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
          <div className="space-y-6">
            {notice}

            {/* 1. 拍摄预设 */}
            <section className="space-y-2.5">
              <h3 className="text-xs font-medium text-text-muted">拍摄预设</h3>
              <div className="grid grid-cols-3 gap-2">
                {SCENE_PRESETS.map((preset) => {
                  const active = isPresetActive(settings, preset);
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onChange(preset.patch)}
                      className={`flex min-h-11 items-center justify-center rounded-xl border px-2 text-xs font-medium transition-colors active:scale-[0.96] ${
                        active
                          ? 'border-accent/40 bg-accent-muted text-accent'
                          : 'border-border bg-white/5 text-secondary hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* 2. 排版显示 */}
            <section className="space-y-5 border-t border-white/5 pt-5">
              <h3 className="text-xs font-medium text-text-muted">排版显示</h3>
              <Slider
                label="字号"
                icon={<Type size={16} />}
                value={settings.fontSize}
                min={FONT_SIZE_MIN}
                max={FONT_SIZE_MAX}
                step={2}
                suffix="px"
                onChange={(v) => onChange({ fontSize: v })}
              />
              <Slider
                label="行距"
                icon={<AlignJustify size={16} />}
                value={settings.lineHeight}
                min={LINE_HEIGHT_MIN}
                max={LINE_HEIGHT_MAX}
                step={0.1}
                onChange={(v) => onChange({ lineHeight: v })}
              />
              <Slider
                label="两边间距"
                icon={<Move size={16} />}
                value={settings.horizontalPadding}
                min={PADDING_MIN}
                max={PADDING_MAX}
                step={1}
                suffix="%"
                onChange={(v) => onChange({ horizontalPadding: v })}
              />

              {/* 字间距：紧凑/标准/宽松三档 */}
              <div className="space-y-2">
                <span className="flex items-center gap-2">
                  <MoveHorizontal size={16} className="text-text-muted" />
                  <span className="text-sm font-semibold text-white">字间距</span>
                </span>
                <div className="flex gap-2">
                  {LETTER_SPACING_PRESETS.map((opt) => (
                    <button
                      key={opt.label}
                      type="button"
                      aria-pressed={activeSpacing === opt.value}
                      onClick={() => onChange({ letterSpacing: opt.value })}
                      className={`flex min-h-11 flex-1 items-center justify-center rounded-xl text-sm font-medium transition-colors active:scale-[0.96] ${
                        activeSpacing === opt.value
                          ? 'bg-accent-muted text-accent'
                          : 'bg-white/5 text-secondary hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 对齐方式 */}
              <div className="space-y-2">
                <span className="flex items-center gap-2">
                  <AlignLeft size={16} className="text-text-muted" />
                  <span className="text-sm font-semibold text-white">对齐方式</span>
                </span>
                <div className="flex gap-2">
                  {ALIGN_OPTIONS.map(({ value, Icon, label }) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={settings.textAlign === value}
                      title={label}
                      aria-label={label}
                      onClick={() => onChange({ textAlign: value })}
                      className={`flex min-h-11 flex-1 items-center justify-center rounded-xl py-2.5 transition-colors active:scale-[0.96] ${
                        settings.textAlign === value
                          ? 'bg-accent-muted text-accent'
                          : 'bg-white/5 text-secondary hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      <Icon size={18} />
                    </button>
                  ))}
                </div>
              </div>
            </section>

            {/* 3. 滚动与镜像 */}
            <section className="space-y-5 border-t border-white/5 pt-5">
              <h3 className="text-xs font-medium text-text-muted">滚动与镜像</h3>
              <Slider
                label="滚动速度"
                icon={<Gauge size={16} />}
                value={settings.scrollSpeed}
                min={SPEED_MIN}
                max={SPEED_MAX}
                step={10}
                suffix=" 字/分"
                onChange={(v) => onChange({ scrollSpeed: v })}
              />

              {/* 视线引导位置 */}
              <div className="space-y-2">
                <span className="flex items-center gap-2">
                  <ScanLine size={16} className="text-text-muted" />
                  <span className="text-sm font-semibold text-white">视线引导</span>
                </span>
                <div className="flex gap-2">
                  {GUIDE_POSITION_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      aria-pressed={settings.guidePosition === opt.value}
                      onClick={() => onChange({ guidePosition: opt.value })}
                      className={`flex min-h-11 flex-1 items-center justify-center rounded-xl px-2 text-xs font-medium transition-colors active:scale-[0.96] ${
                        settings.guidePosition === opt.value
                          ? 'bg-accent-muted text-accent'
                          : 'bg-white/5 text-secondary hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 镜像翻转 */}
              <Toggle
                icon={<FlipHorizontal size={16} className="text-text-muted" />}
                label="镜像翻转"
                checked={settings.mirror}
                onChange={(v) => onChange({ mirror: v })}
              />
            </section>
          </div>
          {/* 底部滚动渐隐提示（横屏低高度视口清晰示意下方有更多项） */}
          <div aria-hidden="true" className="drawer-scroll-fade pointer-events-none sticky -bottom-6 -mx-5 mt-2 h-6" />
        </div>
      </div>
    </Dialog>
  );
}
