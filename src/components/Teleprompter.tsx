import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Camera,
  ChevronLeft,
  CircleCheck,
  FileText,
  HelpCircle,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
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
import { Dialog } from './Dialog';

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
  const [countdown, setCountdown] = useState<number | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [showMirror, setShowMirror] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(() => !hasOnboarded());
  const [wakeLockFailed, showWakeLockFailed] = useTransientFlag(3000);
  const [pauseReason, setPauseReason] = useState<string | null>(null);
  const [showReturnHint, setShowReturnHint] = useState(false);
  const [isLandscape, setIsLandscape] = useState(
    () => typeof window !== 'undefined' && !!window.matchMedia?.('(orientation: landscape)').matches
  );

  const isEmptyScript = script.content.trim().length === 0;
  const guideRatio = settings.guidePosition === 'center' ? 0.5 : 0.32;
  const guideRatioRef = useRef(guideRatio);
  guideRatioRef.current = guideRatio;

  useEffect(() => {
    const mq = window.matchMedia?.('(orientation: landscape)');
    if (!mq) return;
    const onChange = (e: MediaQueryListEvent) => setIsLandscape(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  const pauseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pinchToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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

  // 开拍前 3-2-1 倒计时
  useEffect(() => {
    if (countdown === null) return;
    const t = setTimeout(() => {
      if (countdown <= 1) {
        setCountdown(null);
        setIsPlaying(true);
      } else {
        setCountdown(countdown - 1);
      }
    }, 1000);
    return () => clearTimeout(t);
  }, [countdown]);

  const [widthTick, setWidthTick] = useState(0);
  const activeIndexRef = useRef(index);
  const [maxOffset, setMaxOffset] = useState(0);
  const maxOffsetRef = useRef(0);
  const [atBottom, setAtBottom] = useState(false);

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

  useEffect(() => {
    fontSizeRef.current = settings.fontSize;
  }, [settings.fontSize]);

  const charCount = useMemo(() => countReadableChars(script.content), [script.content]);

  const { elapsedSeconds, start: startTimer, stop: stopTimer, reset: resetTimer } = useTimer();
  const { request, release } = useWakeLock();

  const computeActive = useCallback((scrollTop: number) => {
    const vp = viewportRef.current;
    if (!vp) return;
    const focusY = scrollTop + viewportHeightRef.current * guideRatioRef.current;
    // Line geometry changes only with layout, so playback needs no per-character DOM reads or React updates.
    const lines = linesRef.current;
    let low = 0;
    let high = lines.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (lines[middle].center < focusY) low = middle + 1;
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
        vp.scrollTop = Math.max(0, target.offsetTop - vp.clientHeight * guideRatioRef.current + target.offsetHeight / 2);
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
  }, [script.content, settings.fontSize, settings.letterSpacing, settings.lineHeight, settings.horizontalPadding, settings.guidePosition, widthTick]);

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
      vp.scrollTop = 0;
      scrollRef.current = 0;
    } else {
      const target = spansRef.current.find((s) => Number(s.dataset.idx) === i);
      if (target) {
        vp.scrollTop = Math.max(0, target.offsetTop - vp.clientHeight * guideRatioRef.current + target.offsetHeight / 2);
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
      if (Math.abs(scrollRef.current - vp.scrollTop) > 1) scrollRef.current = vp.scrollTop;
      computeActive(vp.scrollTop);
      const max = maxOffsetRef.current;
      setAtBottom(max > 0 && vp.scrollTop >= max - 8);
    };
    vp.addEventListener('scroll', onScroll, { passive: true });
    return () => vp.removeEventListener('scroll', onScroll);
  }, [computeActive]);

  const startPlayback = useCallback(() => {
    if (isEmptyScript) return;
    setShowReturnHint(false);
    if (settings.countdownSeconds > 0) {
      setCountdown(settings.countdownSeconds);
    } else {
      setIsPlaying(true);
    }
  }, [isEmptyScript, settings.countdownSeconds]);

  const togglePlayback = useCallback(() => {
    if (countdown !== null) {
      setCountdown(null);
      return;
    }
    if (isPlaying) {
      setIsPlaying(false);
    } else {
      startPlayback();
    }
  }, [countdown, isPlaying, startPlayback]);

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
    let cancelled = false;
    request()
      .then(() => { if (cancelled) release(); })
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

  const handleBack = useCallback(() => {
    setCountdown(null);
    onIndexChange(activeIndexRef.current);
    onBack();
  }, [onIndexChange, onBack]);

  const handleBackToTop = useCallback(() => {
    setCountdown(null);
    setIsPlaying(false);
    resetTimer();
    setPauseReason(null);
    if (pauseTimerRef.current) clearTimeout(pauseTimerRef.current);
    setShowReturnHint(false);
    scrollToIndex(0);
  }, [resetTimer, scrollToIndex]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target;
      const isInteractive =
        target instanceof Element &&
        !!target.closest('input, textarea, button, select, dialog, [contenteditable="true"]');
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || isInteractive) return;
      if (showSettings || showMirror || showOnboarding) return;
      if (e.code === 'Space') {
        if (e.repeat) return;
        e.preventDefault();
        togglePlayback();
        return;
      }
      if (e.code === 'ArrowUp' || e.code === 'ArrowDown') {
        e.preventDefault();
        const step = e.shiftKey ? 5 : 20;
        changeSpeed(e.code === 'ArrowUp' ? step : -step);
        return;
      }
      if (e.code === 'KeyR' && !e.repeat) {
        e.preventDefault();
        handleBackToTop();
        showPauseToast('已回到开头');
        return;
      }
      if (e.code === 'Escape' && !e.repeat) {
        e.preventDefault();
        if (countdown !== null) {
          setCountdown(null);
        } else {
          handleBack();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showSettings, showMirror, showOnboarding, togglePlayback, changeSpeed, handleBackToTop, showPauseToast, countdown, handleBack]);

  const handlePointerDown = useCallback((e: React.PointerEvent) => {
    touchStartRef.current = { y: e.clientY };
  }, []);

  const handlePointerUp = useCallback((e: React.PointerEvent) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start) return;
    if (Date.now() < suppressTapUntilRef.current) return;
    if (Math.abs(e.clientY - start.y) > 8) return;
    togglePlayback();
  }, [togglePlayback]);

  // 双指捏合调字号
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
        suppressTapUntilRef.current = Date.now() + 500;
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      const pinch = pinchRef.current;
      if (e.touches.length < 2 || !pinch) return;
      e.preventDefault();
      const dist = distOf(e.touches);
      if (Math.abs(dist - pinch.startDist) < 12) return;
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
  const hideChrome = isPlaying || countdown !== null;

  // 顶部单槽位状态提示（按优先级收敛，避免灵动岛机型遮挡与多条叠压）
  const activeToast = useMemo(() => {
    if (pinchFontSize !== null) {
      return { tone: 'accent' as const, text: `字号 ${pinchFontSize}px`, action: null };
    }
    if (pauseReason) {
      return { tone: 'accent' as const, text: pauseReason, action: null };
    }
    if (showReturnHint) {
      return { tone: 'muted' as const, text: '已读完，点击回到开头重新开始', action: 'reset' as const };
    }
    if (wakeLockFailed) {
      return { tone: 'accent' as const, text: '当前设备无法自动保持常亮，请在系统设置中调长自动锁屏', action: null };
    }
    return null;
  }, [pinchFontSize, pauseReason, showReturnHint, wakeLockFailed]);

  return (
    <div className="relative h-[100dvh] w-screen overflow-hidden bg-canvas">
      {/* ── Onboarding / Help Dialog（可随时从右上角 ? 重看） ── */}
      {showOnboarding && (
        <Dialog label="提词操作说明" onClose={dismissOnboarding}>
          <div className="surface-raised glass-surface relative flex w-full max-w-sm flex-col overflow-hidden rounded-3xl border border-border">
            <header className="shrink-0 px-7 pt-7">
              <h2 className="text-page-title text-white">提词操作说明</h2>
            </header>
            <div className="space-y-4 overflow-y-auto px-7 py-5 text-sm">
              <div className="space-y-2.5 text-secondary">
                <div className="flex items-center justify-between gap-4">
                  <span>开始 / 暂停滚动</span>
                  <span className="font-medium text-text-primary">轻点屏幕 · 空格</span>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span>手动回看上文</span>
                  <span className="font-medium text-text-primary">上下拖动正文</span>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span>实时调节字号</span>
                  <span className="font-medium text-text-primary">双指捏合 / 滑块</span>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span>实时微调语速</span>
                  <span className="font-medium text-text-primary">↑ / ↓（Shift 精调）</span>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span>回到开头 / 返回</span>
                  <span className="font-medium text-text-primary">R 键 / Esc 键</span>
                </div>
              </div>
              <p className="border-t border-white/5 pt-3 text-xs leading-relaxed text-text-muted">
                金色视线引导条默认偏上贴近镜头，可在设置中一键切换「横屏支架 / 分光镜 / 近距手持」预设。
              </p>
            </div>
            <footer className="shrink-0 px-7 pb-7 pt-1">
              <button type="button" onClick={dismissOnboarding} className="action-primary w-full">
                开始使用
              </button>
            </footer>
          </div>
        </Dialog>
      )}

      {/* ── Top Bar — 左：导航/计时/回顶/标拍；右：帮助/设置 ── */}
      <div
        className="absolute inset-x-0 top-[var(--safe-top-bar)] z-50 flex items-center gap-2.5 px-4"
        style={{
          paddingLeft: 'calc(1rem + env(safe-area-inset-left))',
          paddingRight: 'calc(1rem + env(safe-area-inset-right))',
        }}
      >
        <Capsule>
          <CapsuleButton label="返回" onClick={handleBack}>
            <ChevronLeft size={18} />
          </CapsuleButton>
          <CapsuleDivider />
          {/* 纯状态 + 计时显示，不与「回到顶部」混用能指 */}
          <div
            aria-label={isPlaying ? '正在提词' : '已暂停'}
            className="flex h-11 items-center gap-1.5 px-2"
          >
            <span className="flex h-3 w-3 shrink-0 items-center justify-center">
              {isPlaying ? (
                <Play size={10} className="fill-current text-accent" />
              ) : (
                <Pause size={10} className="text-text-muted" />
              )}
            </span>
            <span className="font-mono text-[13px] tracking-wide tabular-nums text-white/75">
              {formatTime(elapsedSeconds)}
            </span>
          </div>
          <CapsuleDivider />
          <CapsuleButton label="回到顶部" onClick={handleBackToTop}>
            <RotateCcw size={16} strokeWidth={2} />
          </CapsuleButton>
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

        {/* 右侧操作：播放与倒计时中自动隐藏（防误触/不抢正文视线） */}
        <div
          inert={hideChrome}
          className={`flex items-center gap-2 transition-[opacity,translate,scale,background-color] duration-300 ${
            hideChrome ? 'pointer-events-none -translate-y-2 opacity-0' : 'translate-y-0 opacity-100'
          }`}
        >
          <button
            type="button"
            onClick={() => setShowOnboarding(true)}
            aria-label="操作说明"
            title="操作说明与快捷键"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-border bg-surface text-white/65 transition-colors hover:bg-white/10 hover:text-white active:scale-[0.96]"
          >
            <HelpCircle size={18} strokeWidth={2} />
          </button>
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
        <div className="absolute left-[calc(1rem+env(safe-area-inset-left))] right-[calc(1rem+env(safe-area-inset-right))] top-[calc(4.25rem+var(--safe-top-bar))] z-[60] mx-auto max-h-[50dvh] max-w-3xl overflow-y-auto">{notice}</div>
      )}

      {/* ── 上下暗角渐隐：柔和收束文字边缘，防止顶栏/暂停底栏硬切文字 ── */}
      <div aria-hidden="true" className="prompter-vignette-top pointer-events-none absolute inset-x-0 top-0 z-10 h-20" />
      <div aria-hidden="true" className="prompter-vignette-bottom pointer-events-none absolute inset-x-0 bottom-0 z-10 h-28" />

      {/* ── Reading Guides（设置打开时保持可见，便于边调边看视线对齐） ── */}
      {!isEmptyScript && (
        <div data-reading-guides aria-hidden="true">
          <div
            className="pointer-events-none absolute z-20 -translate-y-1/2 transition-[top] duration-200 ease-out"
            style={{
              top: `${guideRatio * 100}%`,
              left: 'calc(0.75rem + env(safe-area-inset-left))',
            }}
          >
            <div className="reading-guide-bar h-24 w-1 rounded-full" />
          </div>
          <div
            className="pointer-events-none absolute z-20 -translate-y-1/2 transition-[top] duration-200 ease-out"
            style={{
              top: `${guideRatio * 100}%`,
              right: 'calc(0.75rem + env(safe-area-inset-right))',
            }}
          >
            <div className="reading-guide-bar h-24 w-1 rounded-full" />
          </div>
        </div>
      )}

      {/* ── Reading Viewport / Empty Script State ── */}
      {isEmptyScript ? (
        <div className="flex h-full flex-col items-center justify-center px-6 text-center">
          <FileText size={36} className="mb-3 text-white/20" />
          <p className="text-section-title text-white">这篇稿件还没有内容</p>
          <p className="mt-1.5 text-sm text-secondary">请返回稿件列表编辑后再开始提词</p>
          <button type="button" onClick={handleBack} className="action-primary mt-5">
            返回稿件列表
          </button>
        </div>
      ) : (
        <div
          ref={viewportRef}
          onPointerDown={handlePointerDown}
          onPointerUp={handlePointerUp}
          onPointerMove={(event) => {
            if (touchStartRef.current && Math.abs(event.clientY - touchStartRef.current.y) > 8) {
              setIsPlaying(false);
              setCountdown(null);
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
          <div
            ref={contentRef}
            className="mx-auto max-w-[56rem]"
            style={{
              paddingTop: settings.guidePosition === 'center' ? '44vh' : '28vh',
              paddingBottom: settings.guidePosition === 'center' ? '48vh' : '66vh',
            }}
          >
            <ScriptText content={script.content} />
          </div>
        </div>
      )}

      {/* ── 3-2-1 Countdown Overlay ── */}
      {countdown !== null && (
        <div
          role="status"
          aria-live="assertive"
          onClick={() => setCountdown(null)}
          className="absolute inset-0 z-[55] flex flex-col items-center justify-center bg-canvas/55"
        >
          <span
            key={countdown}
            className="countdown-pop font-mono text-7xl font-bold tabular-nums text-accent"
          >
            {countdown}
          </span>
          <span className="mt-3 text-xs text-secondary">轻点任意处取消</span>
        </div>
      )}

      {/* ── Bottom Controls（设置打开或播放/倒计时中自动隐藏，避免重叠） ── */}
      <Controls
        visible={!hideChrome && !showSettings}
        fontSize={settings.fontSize}
        speed={settings.scrollSpeed}
        onFontSizeChange={(v) => onChangeSettings({ fontSize: v })}
        onSpeedChange={(v) => onChangeSettings({ scrollSpeed: v })}
        onStartPlay={startPlayback}
        playDisabled={isEmptyScript}
        countdownSeconds={settings.countdownSeconds}
        onToggleCountdown={() =>
          onChangeSettings({ countdownSeconds: settings.countdownSeconds > 0 ? 0 : 3 })
        }
      />

      {/* ── 横屏右下镜子入口：播放与倒计时中同步淡出减少余光干扰 ── */}
      {isLandscape && (
        <button
          type="button"
          aria-label="前置镜子"
          title="前置镜子"
          disabled={hideChrome || showSettings}
          onClick={() => setShowMirror(true)}
          className={`absolute z-50 flex h-14 w-14 items-center justify-center rounded-full border border-white/10 bg-surface text-white/65 shadow-[0_8px_24px_rgba(0,0,0,0.45)] transition-[opacity,transform,bottom] duration-300 ease-out hover:bg-raised hover:text-white active:scale-[0.96] ${
            hideChrome || showSettings ? 'pointer-events-none scale-90 opacity-0' : 'scale-100 opacity-100'
          }`}
          style={{
            right: 'calc(1.25rem + env(safe-area-inset-right))',
            bottom: 'calc(6rem + env(safe-area-inset-bottom))',
          }}
        >
          <Camera size={24} strokeWidth={2} />
        </button>
      )}

      {/* ── 单槽位顶部状态提示（避让灵动岛安全区 + aria-live） ── */}
      {activeToast && !showSettings && (
        <div
          role="status"
          aria-live="polite"
          className={`toast-in absolute inset-x-0 top-[calc(3.75rem+var(--safe-top-bar))] z-40 mx-auto flex w-fit max-w-[calc(100vw-2rem)] items-center gap-2 rounded-full border border-white/10 surface-raised glass-surface px-4 py-2 text-center text-xs ${
            activeToast.action ? '' : 'pointer-events-none'
          } ${activeToast.tone === 'accent' ? 'text-accent' : 'text-secondary'}`}
        >
          <span>{activeToast.text}</span>
          {activeToast.action === 'reset' && (
            <button
              type="button"
              onClick={handleBackToTop}
              className="rounded-full bg-accent-muted px-2.5 py-1 font-semibold text-accent transition-colors hover:bg-accent/25 active:scale-[0.96]"
            >
              回到开头
            </button>
          )}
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
