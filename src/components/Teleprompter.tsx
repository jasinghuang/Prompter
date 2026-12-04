import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Camera, ChevronLeft, CircleCheck, Pause, Play, SlidersHorizontal } from 'lucide-react';
import { Script, TeleprompterSettings } from '../types';
import { countReadableChars } from '../lib/tokens';
import { SPEED_MIN, SPEED_MAX } from '../lib/speed';
import { formatTime } from '../lib/format';
import { useTimer } from '../hooks/useTimer';
import { useAutoScroll } from '../hooks/useAutoScroll';
import { useWakeLock } from '../hooks/useWakeLock';
import { useTransientFlag } from '../hooks/useTransientFlag';
import { computePinchFontSize } from '../lib/pinch';
import { ScriptText } from './ScriptText';
import { Controls } from './Controls';
import { SettingsPanel } from './SettingsPanel';
import { Capsule, CapsuleButton, CapsuleDivider } from './CapsuleButton';
import { CameraMirror } from './CameraMirror';

interface Props {
  script: Script;
  notice?: ReactNode;
  settings: TeleprompterSettings;
  index: number;
  onIndexChange: (i: number) => void;
  onChangeSettings: (patch: Partial<TeleprompterSettings>) => void;
  onBack: () => void;
  /** 当前稿件是否已标记拍摄 */
  isFilmed: boolean;
  /** 标记/取消标记拍摄（播放页「已完成」按钮） */
  onToggleFilmed: () => void;
}

const ONBOARD_KEY = 'prompter_onboarded';

function hasOnboarded(): boolean {
  try {
    return localStorage.getItem(ONBOARD_KEY) === '1';
  } catch {
    return false;
  }
}

function markOnboarded(): void {
  try {
    localStorage.setItem(ONBOARD_KEY, '1');
  } catch {
    /* noop */
  }
}

export function Teleprompter({
  script,
  notice,
  settings,
  index,
  onIndexChange,
  onChangeSettings,
  onBack,
  isFilmed,
  onToggleFilmed,
}: Props) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showMirror, setShowMirror] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(() => !hasOnboarded());
  const [wakeLockFailed, showWakeLockFailed] = useTransientFlag(3000);
  const [pauseReason, setPauseReason] = useState<string | null>(null);
  // 读完停在末尾时的引导提示（对齐 iOS returnHint）：点击顶栏时间回顶后消失
  const [showReturnHint, setShowReturnHint] = useState(false);
  // 横屏判定（orientation media，对齐 iOS geo 宽>高）：横屏时镜子入口移至右下大圆钮，
  // 顶栏左胶囊瘦身为「返回｜时间」；竖屏维持左上格（DOM 单入口，测试与 a11y 不重复）
  const [isLandscape, setIsLandscape] = useState(
    () => typeof window !== 'undefined' && !!window.matchMedia?.('(orientation: landscape)').matches
  );

  useEffect(() => {
    const mq = window.matchMedia?.('(orientation: landscape)');
    if (!mq) return;
    const onChange = (e: MediaQueryListEvent) => setIsLandscape(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);
  const pauseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showPauseToast = useCallback((msg: string) => {
    setPauseReason(msg);
    if (pauseTimerRef.current) clearTimeout(pauseTimerRef.current);
    pauseTimerRef.current = setTimeout(() => setPauseReason(null), 3000);
  }, []);

  useEffect(() => {
    return () => {
      if (pauseTimerRef.current) clearTimeout(pauseTimerRef.current);
      if (pinchToastTimerRef.current) clearTimeout(pinchToastTimerRef.current);
    };
  }, []);

  const [widthTick, setWidthTick] = useState(0);
  const activeIndexRef = useRef(index);
  const [maxOffset, setMaxOffset] = useState(0);
  const maxOffsetRef = useRef(0);
  const [atBottom, setAtBottom] = useState(false);

  // 离开底部即开始新的浏览回合，读完提示不再成立（对齐 iOS onAtBottom 行为）
  useEffect(() => {
    if (!atBottom) setShowReturnHint(false);
  }, [atBottom]);

  const viewportRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const spansRef = useRef<HTMLElement[]>([]);
  const linesRef = useRef<{ index: number; center: number }[]>([]);
  const viewportHeightRef = useRef(0);
  const touchStartRef = useRef<{ y: number } | null>(null);
  // 双指捏合：手势快照存 ref（字号变化触发 effect 重挂载时不丢失）+ 轻点抑制冷却 + 反馈胶囊
  const pinchRef = useRef<{ startDist: number; startFontSize: number } | null>(null);
  const fontSizeRef = useRef(settings.fontSize);
  const suppressTapUntilRef = useRef(0);
  const [pinchFontSize, setPinchFontSize] = useState<number | null>(null);
  const pinchToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    fontSizeRef.current = settings.fontSize;
  }, [settings.fontSize]);

  const charCount = useMemo(() => countReadableChars(script.content), [script.content]);

  const { elapsedSeconds, start: startTimer, stop: stopTimer, reset: resetTimer } = useTimer();
  const { request, release } = useWakeLock();

  const computeActive = useCallback((scrollTop: number) => {
    const vp = viewportRef.current;
    if (!vp) return;
    const mid = scrollTop + viewportHeightRef.current / 2;
    // Line geometry changes only with layout, so playback needs no per-character DOM reads or React updates.
    const lines = linesRef.current;
    let low = 0;
    let high = lines.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (lines[middle].center < mid) low = middle + 1;
      else high = middle;
    }
    const line = lines[Math.min(low, lines.length - 1)];
    if (line) activeIndexRef.current = line.index;
  }, []);

  useLayoutEffect(() => {
    const vp = viewportRef.current;
    const ct = contentRef.current;
    if (!vp || !ct) return;
    const measure = () => {
      viewportHeightRef.current = vp.clientHeight;
      spansRef.current = Array.from(ct.querySelectorAll<HTMLElement>('span[data-idx]'));
      const lines: { index: number; center: number }[] = [];
      for (const span of spansRef.current) {
        const center = span.offsetTop + span.offsetHeight / 2;
        if (lines[lines.length - 1]?.center !== center) lines.push({ index: Number(span.dataset.idx), center });
      }
      linesRef.current = lines;
      const max = Math.max(0, ct.scrollHeight - vp.clientHeight);
      maxOffsetRef.current = max;
      setMaxOffset(max);
      setAtBottom(max > 0 && vp.scrollTop >= max - 8);
      const target = spansRef.current.find((s) => Number(s.dataset.idx) === activeIndexRef.current);
      if (target) {
        vp.scrollTop = target.offsetTop - vp.clientHeight / 2 + target.offsetHeight / 2;
        scrollRef.current = vp.scrollTop;
      }
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(ct);
      ro.observe(vp);
      return () => ro.disconnect();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [script.content, settings.fontSize, settings.letterSpacing, settings.lineHeight, settings.horizontalPadding, widthTick]);

  const pxPerSec =
    charCount > 0 && maxOffset > 0
      ? (maxOffset / charCount) * (settings.scrollSpeed / 60)
      : 0;

  const getViewport = useCallback(() => viewportRef.current, []);
  const getMaxOffset = useCallback(() => maxOffsetRef.current, []);

  const scrollToIndex = useCallback((i: number) => {
    const vp = viewportRef.current;
    if (!vp) return;
    if (i === 0) {
      // 开头即顶部，不依赖 span 定位（内容可能以换行开头，无 data-idx=0 的 span）
      vp.scrollTop = 0;
      scrollRef.current = 0;
    } else {
      const target = spansRef.current.find((s) => Number(s.dataset.idx) === i);
      if (target) {
        vp.scrollTop = target.offsetTop - vp.clientHeight / 2 + target.offsetHeight / 2;
        scrollRef.current = vp.scrollTop;
      }
    }
    activeIndexRef.current = i;
  }, []);

  const scrollRef = useAutoScroll({
    running: isPlaying,
    pxPerSec,
    getViewport,
    getMaxOffset,
    onTick: computeActive,
    onReachEnd: () => {
      // 读完即停（不标记/不返回），提示条引导点击时间回顶（对齐 iOS）
      setIsPlaying(false);
      setShowReturnHint(true);
    },
  });

  useEffect(() => {
    const check = () => setWidthTick((t) => t + 1);
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  useEffect(() => {
    scrollToIndex(index);
  }, [index, scrollToIndex]);

  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const onScroll = () => {
      // Preserve fractional animation progress when the browser rounds scrollTop.
      if (Math.abs(scrollRef.current - vp.scrollTop) > 1) scrollRef.current = vp.scrollTop;
      computeActive(vp.scrollTop);
      const max = maxOffsetRef.current;
      setAtBottom(max > 0 && vp.scrollTop >= max - 8); // 8px 容差兼容 iOS 橡皮筋回弹
    };
    vp.addEventListener('scroll', onScroll, { passive: true });
    return () => vp.removeEventListener('scroll', onScroll);
  }, [computeActive]);

  // 调速（键盘 ↑↓）：夹紧范围 + toast 反馈
  const changeSpeed = useCallback((delta: number) => {
    const next = Math.min(SPEED_MAX, Math.max(SPEED_MIN, settings.scrollSpeed + delta));
    onChangeSettings({ scrollSpeed: next });
    showPauseToast(`速度 ${next} 字/分`);
  }, [settings.scrollSpeed, onChangeSettings, showPauseToast]);

  const dismissOnboarding = useCallback(() => {
    setShowOnboarding(false);
    markOnboarded();
  }, []);

  useEffect(() => {
    if (!showOnboarding) return;
    const t = setTimeout(dismissOnboarding, 5000);
    return () => clearTimeout(t);
  }, [showOnboarding, dismissOnboarding]);

  useEffect(() => {
    let cancelled = false;
    request()
      .then(() => { if (cancelled) release(); }) // 卸载发生在 request 飞行中 → 释放刚拿到的 sentinel，避免泄漏
      .catch(() => showWakeLockFailed());
    return () => {
      cancelled = true;
      release();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (isPlaying) {
      startTimer();
    } else {
      stopTimer();
    }
  }, [isPlaying]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || target?.closest('input, textarea, button, select, dialog, [contenteditable="true"]')) return;
      if (e.code === 'Space') {
        if (showSettings) return;
        if (e.repeat) return;
        e.preventDefault();
        setIsPlaying((p) => !p);
        return;
      }
      if (e.code === 'ArrowUp' || e.code === 'ArrowDown') {
        e.preventDefault();
        const step = e.shiftKey ? 5 : 20;
        changeSpeed(e.code === 'ArrowUp' ? step : -step);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onChangeSettings, settings.scrollSpeed, showSettings]);

  const handleBack = () => {
    onIndexChange(activeIndexRef.current);
    onBack();
  };
  // 点击顶栏时间=回到顶部（对齐 iOS returnToTop）：暂停、计时归零（新一条开拍）、清提示，回正文开头
  const handleBackToTop = () => {
    setIsPlaying(false);
    resetTimer();
    setPauseReason(null);
    if (pauseTimerRef.current) clearTimeout(pauseTimerRef.current);
    setShowReturnHint(false);
    scrollToIndex(0);
  };

  const handlePointerDown = useCallback((e: React.PointerEvent) => {
    touchStartRef.current = { y: e.clientY };
  }, []);

  const handlePointerUp = useCallback((e: React.PointerEvent) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start) return;
    if (Date.now() < suppressTapUntilRef.current) return;
    if (Math.abs(e.clientY - start.y) > 8) return;
    setIsPlaying((p) => !p);
  }, []);

  // 双指捏合调字号：原生 touch 事件（React 合成 touchmove 是 passive 无法 preventDefault）。
  // iOS Safari 对 Pointer 多指与 touch-action 的支持不可靠，touch 事件实时反映手指列表。
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;

    const distOf = (touches: TouchList | Touch[]) => {
      if (touches.length < 2) return 0;
      const a = touches[0];
      const b = touches[1];
      return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        pinchRef.current = { startDist: distOf(e.touches), startFontSize: fontSizeRef.current };
        suppressTapUntilRef.current = Date.now() + 500; // 捏合后短暂抑制轻点切换播放
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      const pinch = pinchRef.current;
      if (e.touches.length < 2 || !pinch) return;
      e.preventDefault(); // 阻止双指期间的页面滚动/缩放
      const dist = distOf(e.touches);
      if (Math.abs(dist - pinch.startDist) < 12) return; // 死区：轻点误判防护
      const next = computePinchFontSize(dist, pinch.startDist, pinch.startFontSize);
      setPinchFontSize(next);
      onChangeSettings({ fontSize: next });
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2 && pinchRef.current) {
        pinchRef.current = null;
        suppressTapUntilRef.current = Date.now() + 500;
        if (pinchToastTimerRef.current) clearTimeout(pinchToastTimerRef.current);
        pinchToastTimerRef.current = setTimeout(() => setPinchFontSize(null), 600);
      }
    };

    vp.addEventListener('touchstart', onTouchStart, { passive: true });
    vp.addEventListener('touchmove', onTouchMove, { passive: false });
    vp.addEventListener('touchend', onTouchEnd);
    vp.addEventListener('touchcancel', onTouchEnd);
    return () => {
      vp.removeEventListener('touchstart', onTouchStart);
      vp.removeEventListener('touchmove', onTouchMove);
      vp.removeEventListener('touchend', onTouchEnd);
      vp.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [onChangeSettings]);

  const pad = `${settings.horizontalPadding}%`;

  return (
    <div className="relative h-[100dvh] w-screen overflow-hidden bg-canvas">
      {/* ── Onboarding Overlay ── */}
      {showOnboarding && (
        <div
          className="absolute inset-0 z-[80] flex items-center justify-center bg-canvas/80"
          onClick={dismissOnboarding}
        >
          <div className="flex flex-col items-center gap-4 text-center">
            <span className="text-page-title text-text-primary">提词器</span>
            <div className="space-y-2.5 text-sm text-secondary">
              <p>
                轻点屏幕{' '}
                <span className="font-medium text-text-primary">开始 / 暂停</span>
              </p>
              <p>
                拖动文本{' '}
                <span className="font-medium text-text-primary">回看上文</span>
              </p>
              <p>
                空格键{' '}
                <span className="font-medium text-text-primary">快捷控制</span>
              </p>
            </div>
            <span className="mt-2 text-xs text-text-muted">点击任意位置开始</span>
          </div>
        </div>
      )}

      {/* ── Top Bar — 双胶囊（左：导航/状态，右：操作），构造见 CapsuleButton ── */}
      <div
        className="absolute inset-x-0 top-[calc(0.75rem+env(safe-area-inset-top))] z-50 flex items-center gap-2.5 px-4"
        style={{
          paddingLeft: 'calc(1rem + env(safe-area-inset-left))',
          paddingRight: 'calc(1rem + env(safe-area-inset-right))',
        }}
      >
        {/* 左胶囊：返回 + 录制状态/计时（暂停时双竖线，播放中红点）+ 标记已拍摄 + 前置镜子 */}
        <Capsule>
          <CapsuleButton label="返回" onClick={handleBack}>
            <ChevronLeft size={18} />
          </CapsuleButton>
          <CapsuleDivider />
          {/* 点击时间=回到顶部：暂停+计时归零+回正文开头（对齐 iOS）；图标 play 金/pause 灰 */}
          <button
            type="button"
            onClick={handleBackToTop}
            aria-label="回到顶部"
            title="回到正文开头（暂停并归零计时）"
            className="flex h-11 items-center gap-1.5 rounded-full px-2 transition-colors hover:bg-white/10 active:scale-[0.96]"
          >
            {/* 播放/暂停状态位：两态同占 12px 盒、icon 居中同尺寸（对齐 iOS play.fill/pause.fill），
                切换时占位与视觉中心完全一致，时间数字不横移 */}
            <span className="flex h-3 w-3 shrink-0 items-center justify-center">
              {isPlaying ? (
                <Play size={10} className="fill-current text-accent" />
              ) : (
                <Pause size={10} className="text-text-muted" />
              )}
            </span>
            <span className="font-mono text-[13px] tracking-wide tabular-nums text-white/60">
              {formatTime(elapsedSeconds)}
            </span>
          </button>
          {/* 标记已拍摄紧邻计时：拍完一条顺手一点，播放中也可直接标记 */}
          <CapsuleDivider />
          <CapsuleButton
            label={isFilmed ? '取消已拍摄标记' : '标记为已拍摄'}
            active={isFilmed}
            onClick={() => {
              onToggleFilmed();
              showPauseToast(isFilmed ? '已取消已拍摄标记' : '已标记拍摄 ✓');
            }}
          >
            <CircleCheck size={18} strokeWidth={2} />
          </CapsuleButton>
          {!isLandscape && (
            <>
              <CapsuleDivider />
              <CapsuleButton label="前置镜子" onClick={() => setShowMirror(true)}>
                <Camera size={18} strokeWidth={2} />
              </CapsuleButton>
            </>
          )}
        </Capsule>

        <div className="min-w-0 flex-1" />

        {/* 右侧：设置 —— 播放中自动隐藏（防误触/不抢正文视线） */}
        <div
          inert={isPlaying}
          className={`transition-[opacity,translate,scale,background-color] duration-300 ${
            isPlaying ? 'pointer-events-none -translate-y-2 opacity-0' : 'translate-y-0 opacity-100'
          }`}
        >
          <button
            type="button"
            onClick={() => setShowSettings(true)}
            aria-label="设置"
            title="设置"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-border bg-surface text-white/65 transition-colors hover:bg-white/10 hover:text-white active:scale-[0.96]"
          >
            <SlidersHorizontal size={18} strokeWidth={2} />
          </button>
        </div>
      </div>

      {!showSettings && notice && (
        <div className="absolute left-[calc(1rem+env(safe-area-inset-left))] right-[calc(1rem+env(safe-area-inset-right))] top-[calc(5rem+env(safe-area-inset-top))] z-[60] mx-auto max-w-3xl max-h-[50dvh] overflow-y-auto">{notice}</div>
      )}

      {/* Hide reading guides while settings cover the viewport. */}
      {!showSettings && (
        <div data-reading-guides aria-hidden="true">
          <div
            className="pointer-events-none absolute top-1/2 z-10 -translate-y-1/2"
            style={{ left: 'calc(0.75rem + env(safe-area-inset-left))' }}
          >
            <div className="h-28 w-1 rounded-full" style={{ background: '#D4A432', boxShadow: '0 0 12px 1px rgba(212,164,50,0.55)' }} />
          </div>
          <div
            className="pointer-events-none absolute top-1/2 z-10 -translate-y-1/2"
            style={{ right: 'calc(0.75rem + env(safe-area-inset-right))' }}
          >
            <div className="h-28 w-1 rounded-full" style={{ background: '#D4A432', boxShadow: '0 0 12px 1px rgba(212,164,50,0.55)' }} />
          </div>
        </div>
      )}

      {/* ── Reading Viewport ── */}
      <div
        ref={viewportRef}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerMove={(event) => {
          if (touchStartRef.current && Math.abs(event.clientY - touchStartRef.current.y) > 8) {
            setIsPlaying(false);
            touchStartRef.current = null;
          }
        }}
        onPointerCancel={() => { touchStartRef.current = null; }}
        className={`teleprompter-touch absolute inset-0 z-0 overflow-y-auto ${settings.mirror ? 'mirror-mode' : ''}`}
        style={{
          fontSize: `${settings.fontSize}px`,
          lineHeight: settings.lineHeight,
          letterSpacing: `${settings.letterSpacing}em`,
          textAlign: settings.textAlign,
          paddingLeft: pad,
          paddingRight: pad,
        }}
      >
        <div ref={contentRef} className="mx-auto max-w-[56rem] pb-[18vh] pt-[16vh]">
          <ScriptText content={script.content} />
        </div>
      </div>

      {/* ── Bottom Controls ── */}
      <Controls
        visible={!isPlaying}
        fontSize={settings.fontSize}
        speed={settings.scrollSpeed}
        onFontSizeChange={(v) => onChangeSettings({ fontSize: v })}
        onSpeedChange={(v) => onChangeSettings({ scrollSpeed: v })}
      />

      {/* ── 横屏右下大圆钮镜子入口（对齐 iOS）：竖屏仍走顶栏格；暂停时上浮避开控制卡 ── */}
      {isLandscape && (
        <button
          type="button"
          aria-label="前置镜子"
          title="前置镜子"
          onClick={() => setShowMirror(true)}
          className="absolute z-50 flex h-14 w-14 items-center justify-center rounded-full border border-white/10 bg-surface text-white/65 shadow-[0_8px_24px_rgba(0,0,0,0.45)] transition-[bottom] duration-300 ease-out hover:bg-raised hover:text-white active:scale-[0.96]"
          style={{
            right: 'calc(1.25rem + env(safe-area-inset-right))',
            bottom: isPlaying
              ? 'calc(1.25rem + env(safe-area-inset-bottom))'
              : /* 控制卡(68px)+底距(16px)+间隙(12px) */ 'calc(6rem + env(safe-area-inset-bottom))',
          }}
        >
          <Camera size={24} strokeWidth={2} />
        </button>
      )}

      {/* ── 读完提示（停在末尾模式）：引导点击顶栏时间回顶（对齐 iOS returnHint） ── */}
      {showReturnHint && (
        <div className="pointer-events-none absolute inset-x-0 top-20 z-40 mx-auto w-fit rounded-full border border-white/10 glass-surface px-4 py-2.5 text-center text-xs text-white/55">
          已读完，点击时间回到顶部
        </div>
      )}

      {/* ── Wake Lock Failed Toast ── */}
      {wakeLockFailed && (
        <div className="absolute inset-x-0 bottom-36 z-40 mx-auto w-fit rounded-full border border-white/10 glass-surface px-4 py-2.5 text-center text-xs text-accent">
          当前设备无法自动保持常亮，请在系统设置中调长自动锁屏
        </div>
      )}

      {/* ── Pause Reason Toast ── */}
      {pauseReason && (
        <div className="absolute inset-x-0 top-20 z-40 mx-auto w-fit rounded-full border border-white/10 glass-surface px-4 py-2.5 text-center text-xs text-accent">
          {pauseReason}
        </div>
      )}

      {/* ── Pinch Font Size Feedback ── */}
      {pinchFontSize !== null && (
        <div className="absolute inset-x-0 top-20 z-40 mx-auto w-fit rounded-full border border-white/10 glass-surface px-4 py-2.5 text-center text-xs text-accent">
          字号 {pinchFontSize}px
        </div>
      )}

      {/* ── Settings Panel ── */}
      <SettingsPanel
        notice={notice}
        open={showSettings}
        settings={settings}
        onChange={onChangeSettings}
        onClose={() => setShowSettings(false)}
      />

      {/* ── Front Camera Mirror（临时化妆镜，关闭即释放摄像头） ── */}
      <CameraMirror open={showMirror} onClose={() => setShowMirror(false)} />
    </div>
  );
}
