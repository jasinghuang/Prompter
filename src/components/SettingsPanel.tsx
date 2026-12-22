import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { X, AlignLeft, AlignCenter, AlignRight, PencilLine, RotateCcw } from 'lucide-react';
import { Controls, Slider } from './Controls';
import {
  TeleprompterSettings,
  TextAlign,
  LETTER_SPACING_MIN,
  LETTER_SPACING_MAX,
  LINE_HEIGHT_MIN,
  LINE_HEIGHT_MAX,
  PADDING_MIN,
  PADDING_MAX,
} from '../types';
import { Toggle } from './Toggle';
import { Dialog } from './Dialog';

interface Props {
  open: boolean;
  notice?: ReactNode;
  settings: TeleprompterSettings;
  onChange: (patch: Partial<TeleprompterSettings>) => void;
  onClose: () => void;
  onEdit?: () => void;
  onReset?: () => void;
}

const ALIGN_OPTIONS: { value: TextAlign; Icon: typeof AlignLeft; label: string }[] = [
  { value: 'left', Icon: AlignLeft, label: '左对齐' },
  { value: 'center', Icon: AlignCenter, label: '居中对齐' },
  { value: 'right', Icon: AlignRight, label: '右对齐' },
];

export function SettingsPanel({ open, notice, settings, onChange, onClose, onEdit, onReset }: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    if (open) headingRef.current?.focus({ preventScroll: true });
  }, [open]);
  if (!open) return null;
  return (
    <Dialog label="提词设置" onClose={onClose} drawer>
      <div className="settings-drawer">
        <header className="row">
          <h2 ref={headingRef} tabIndex={-1}>提词设置</h2>
          <button className="icon" onClick={onClose} aria-label="关闭设置">
            <X />
          </button>
        </header>
        <div className="adjust">
          {notice}
          <Controls
            visible
            fontSize={settings.fontSize}
            speed={settings.scrollSpeed}
            onFontSizeChange={(fontSize) => onChange({ fontSize })}
            onSpeedChange={(scrollSpeed) => onChange({ scrollSpeed })}
          />
          <Slider
            label="字间距"
            value={settings.letterSpacing}
            step={0.01}
            min={LETTER_SPACING_MIN}
            max={LETTER_SPACING_MAX}
            display={`${Math.round(settings.letterSpacing * 100)}%`}
            onChange={(letterSpacing) => onChange({ letterSpacing })}
          />
          <Slider
            label="行距"
            value={settings.lineHeight}
            step={0.05}
            min={LINE_HEIGHT_MIN}
            max={LINE_HEIGHT_MAX}
            display={`${settings.lineHeight} 倍`}
            onChange={(lineHeight) => onChange({ lineHeight })}
          />
          <Slider
            label="边距"
            value={settings.horizontalPadding}
            min={PADDING_MIN}
            max={PADDING_MAX}
            display={`${settings.horizontalPadding}%`}
            onChange={(horizontalPadding) => onChange({ horizontalPadding })}
          />
          <div className="option row">
            对齐
            <div className="seg">
              {ALIGN_OPTIONS.map(({ value, Icon, label }) => (
                <button
                  key={value}
                  aria-pressed={settings.textAlign === value}
                  aria-label={label}
                  onClick={() => onChange({ textAlign: value })}
                >
                  <Icon />
                </button>
              ))}
            </div>
          </div>
          <Toggle label="镜像翻转" checked={settings.mirror} onChange={(mirror) => onChange({ mirror })} />
          <Toggle label="暗色模式" checked={settings.dark} onChange={(dark) => onChange({ dark })} />
        </div>
        <footer className="quick row">
          <button aria-label="修改当前句" onClick={onEdit}>
            <PencilLine />
            改稿
          </button>
          <button aria-label="回到顶部" onClick={onReset}>
            <RotateCcw />
            回顶
          </button>
        </footer>
      </div>
    </Dialog>
  );
}
