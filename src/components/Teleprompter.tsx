import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Camera,
  ChevronLeft,
  CircleCheck,
  FileText,
  Sun,
  Moon,
  PencilLine,
  RotateCcw,
  ArrowRight,
  SlidersHorizontal,
} from 'lucide-react';
import { Script, TeleprompterSettings } from '../types';
import { countReadableChars, isSpokenChar } from '../lib/tokens';
import { cleanScriptContent } from '../lib/clean';
import { computeLinePxPerSec, findLineIndexAtFocus, type LineMetric } from '../lib/pacing';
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
import { cueStarts } from '../lib/cues';
import { CameraMirror } from './CameraMirror';

interface Props {
  script: Script;
  notice?: ReactNode;
  settings: TeleprompterSettings;
  initialSeconds?: number;
  onEdit?: (index: number, seconds: number) => void;
  onNext?: () => void;
  index: number;
  onIndexChange: (i: number) => void;
  onChangeSettings: (patch: Partial<TeleprompterSettings>) => void;
  onBack: () => void;
  /** 当前稿件是否已标记拍摄 */
  isFilmed: boolean;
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
  settings: saved,
  initialSeconds,
  onEdit,
  onNext,
  index,
  onIndexChange,
  onChangeSettings: update,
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
  const [showReturnHint, setShowReturnHint] = useState(false);
  const [isLandscape, setIsLandscape] = useState(
    () => typeof window !== 'undefined' && !!window.matchMedia?.('(orientation: landscape)').matches,
  );

  const settings = isLandscape ? saved : { ...saved, fontSize: saved.portraitFontSize };
  const onChangeSettings = useCallback(
    (patch: Partial<TeleprompterSettings>) => {
      if (!isLandscape && patch.fontSize !== undefined) update({ portraitFontSize: patch.fontSize });
      else update(patch);
    },
    [isLandscape, update],
  );

  const displayContent = useMemo(
    () =>
      settings.autoCleanOnPaste && settings.cleanRules.length > 0
        ? cleanScriptContent(script.content, settings.cleanRules).cleaned
        : script.content,
    [script.content, settings.autoCleanOnPaste, settings.cleanRules],
  );

  const cues = useMemo(() => cueStarts(displayContent), [displayContent]);
  const isEmptyScript = displayContent.trim().length === 0;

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

  const [widthTick, setWidthTick] = useState(0);
  const activeIndexRef = useRef(index);
  const [maxOffset, setMaxOffset] = useState(0);
  const maxOffsetRef = useRef(0);
  const fractionRef = useRef(0);
  const barHeight = useRef(0);
  const viewportRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const spansRef = useRef<HTMLElement[]>([]);
  const linesRef = useRef<LineMetric[]>([]);
  const viewportHeightRef = useRef(0);
  const touchStartRef = useRef<{ y: number; top: number; moved: boolean } | null>(null);
  // 双指捏合：手势快照存 ref（字号变化触发 effect 重挂载时不丢失）+ 轻点抑制冷却 + 反馈胶囊
  const pinchRef = useRef<{ startDist: number; startFontSize: number } | null>(null);
  const fontSizeRef = useRef(settings.fontSize);
  const suppressTapUntilRef = useRef(0);
  const [pinchFontSize, setPinchFontSize] = useState<number | null>(null);

  useEffect(() => {
    fontSizeRef.current = settings.fontSize;
  }, [settings.fontSize]);

  const charCount = useMemo(() => countReadableChars(displayContent), [displayContent]);

  const { elapsedSeconds, start: startTimer, stop: stopTimer, reset: resetTimer } = useTimer(initialSeconds);
  const { request, release } = useWakeLock();

  const computeActive = useCallback((scrollTop: number) => {
    const vp = viewportRef.current;
    if (!vp) return;
    const focusY = scrollTop + viewportHeightRef.current * 0.5;
    // Line geometry changes only with layout, so playback needs no per-character DOM reads or React updates.
    const lines = linesRef.current;
    const idx = findLineIndexAtFocus(lines, focusY);
    if (idx >= 0) {
      activeIndexRef.current = lines[idx].index;
      fractionRef.current = (focusY - lines[idx].center) / Math.max(1, lines[idx].height);
    }
  }, []);

  const trimEdges = useCallback(() => {
    const vp = viewportRef.current;
    const lines = linesRef.current;
    if (!vp || !lines.length) return;
    const edge = showSettings ? 0 : barHeight.current;
    const height = viewportHeightRef.current;
    const top = vp.scrollTop + edge;
    const bottom = vp.scrollTop + height - edge;
    const first = lines[findLineIndexAtFocus(lines, top)];
    const last = lines[findLineIndexAtFocus(lines, bottom)];
    const half = Math.min(settings.fontSize * 0.58, (bottom - top) / 2 - 1);
    const upper = first.center - half < top ? first.center + half - top : 0;
    const lower = last.center + half > bottom ? bottom - last.center + half : 0;
    // Clip partial rows at rest without moving the active text or restricting touch gestures.
    const spare = Math.max(0, bottom - top - settings.fontSize);
    const inset = (extra: number) => edge + Math.min(spare / 2, Math.max(0, extra));
    vp.style.setProperty('--trim', `inset(${inset(upper)}px 0 ${inset(lower)}px)`);
  }, [settings.fontSize, showSettings]);

  useLayoutEffect(() => {
    const vp = viewportRef.current;
    const ct = contentRef.current;
    if (!vp || !ct) return;
    const measure = () => {
      viewportHeightRef.current = vp.clientHeight;
      barHeight.current = parseFloat(getComputedStyle(vp).getPropertyValue('--topbar')) || 0;
      spansRef.current = Array.from(ct.querySelectorAll<HTMLElement>('span[data-idx]'));
      const lines: LineMetric[] = [];
      for (const span of spansRef.current) {
        const height = span.offsetHeight;
        const center = span.offsetTop + height / 2;
        const spoken = isSpokenChar(span.textContent ?? '') ? 1 : 0;
        const last = lines[lines.length - 1];
        if (!last || Math.abs(last.center - center) > 2) {
          lines.push({ index: Number(span.dataset.idx), center, height, spokenChars: spoken });
        } else {
          last.spokenChars += spoken;
          if (height > last.height) last.height = height;
        }
      }
      linesRef.current = lines;
      const max = Math.max(0, (lines[lines.length - 1]?.center ?? 0) - vp.clientHeight / 2);
      maxOffsetRef.current = max;
      setMaxOffset(max);
      // A narrower drawer can rewrap a sentence. Keep its original character anchor until the user scrolls.
      const target = lines.filter((line) => line.index <= activeIndexRef.current).pop() ?? lines[0];
      if (target) {
        ct.style.translate = '';
        vp.scrollTop = Math.max(0, target.center - vp.clientHeight / 2 + fractionRef.current * target.height);
        scrollRef.current = vp.scrollTop;
        trimEdges();
      }
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      let width = vp.clientWidth;
      const ro = new ResizeObserver(() => {
        if (width === vp.clientWidth && viewportHeightRef.current === vp.clientHeight) return;
        width = vp.clientWidth;
        measure();
      });
      ro.observe(vp);
      return () => ro.disconnect();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    displayContent,
    settings.fontSize,
    settings.letterSpacing,
    settings.lineHeight,
    settings.horizontalPadding,
    settings.textAlign,
    showSettings,
    widthTick,
    trimEdges,
  ]);

  const pxPerSec = !isEmptyScript
    ? ((maxOffset + settings.fontSize * settings.lineHeight) / Math.max(1, charCount)) * (settings.scrollSpeed / 60)
    : 0;

  const getPxPerSec = useCallback(
    (scrollTop: number) => {
      const focusY = scrollTop + viewportHeightRef.current * 0.5;
      return computeLinePxPerSec(linesRef.current, focusY, settings.scrollSpeed, pxPerSec);
    },
    [settings.scrollSpeed, pxPerSec],
  );

  const getViewport = useCallback(() => viewportRef.current, []);
  const getMaxOffset = useCallback(() => maxOffsetRef.current, []);

  const scrollToIndex = useCallback(
    (i: number) => {
      const vp = viewportRef.current;
      if (!vp) return;
      if (contentRef.current) contentRef.current.style.translate = '';
      fractionRef.current = 0;
      if (i === 0) {
        vp.scrollTop = 0;
        scrollRef.current = 0;
      } else {
        const target = spansRef.current.find((s) => Number(s.dataset.idx) === i);
        if (target) {
          vp.scrollTop = Math.max(0, target.offsetTop - vp.clientHeight * 0.5 + target.offsetHeight / 2);
          scrollRef.current = vp.scrollTop;
        }
      }
      activeIndexRef.current = i;
      trimEdges();
    },
    [trimEdges],
  );

  const scrollRef = useAutoScroll({
    running: isPlaying,
    pxPerSec,
    getPxPerSec,
    getViewport,
    getMaxOffset,
    getTailMs: () => ((linesRef.current[linesRef.current.length - 1]?.spokenChars ?? 0) * 60000) / settings.scrollSpeed,
    onTick: (offset) => {
      // Native scrollTop rounds to device pixels. Translate only the fractional remainder.
      const vp = viewportRef.current;
      if (vp && contentRef.current) contentRef.current.style.translate = `0 ${vp.scrollTop - offset}px`;
      computeActive(offset);
    },
    onReachEnd: () => {
      setIsPlaying(false);
      setShowReturnHint(true);
    },
  });

  useEffect(() => {
    if (typeof ResizeObserver !== 'undefined') return;
    const check = () => setWidthTick((t) => t + 1);
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const onScroll = () => {
      if (Math.abs(scrollRef.current - vp.scrollTop) < 1) return;
      scrollRef.current = vp.scrollTop;
      if (contentRef.current) contentRef.current.style.translate = '';
      computeActive(vp.scrollTop);
      trimEdges();
      setShowReturnHint(false);
    };
    vp.addEventListener('scroll', onScroll, { passive: true });
    return () => vp.removeEventListener('scroll', onScroll);
  }, [computeActive, trimEdges]);

  useLayoutEffect(() => {
    if (!isPlaying) trimEdges();
  }, [isPlaying, trimEdges]);

  const togglePlayback = useCallback(() => {
    if (isEmptyScript || showSettings || showMirror || showOnboarding) return;
    setPauseReason(null);
    if (showReturnHint) {
      resetTimer();
      scrollToIndex(0);
      setShowReturnHint(false);
    }
    setIsPlaying((p) => !p);
  }, [isEmptyScript, showSettings, showMirror, showOnboarding, showReturnHint, scrollToIndex, resetTimer]);

  // 调速（键盘 ↑↓）：夹紧范围 + toast 反馈
  const changeSpeed = useCallback(
    (delta: number) => {
      const next = Math.min(SPEED_MAX, Math.max(SPEED_MIN, settings.scrollSpeed + delta));
      onChangeSettings({ scrollSpeed: next });
      showPauseToast(`速度 ${next} 字/分`);
    },
    [settings.scrollSpeed, onChangeSettings, showPauseToast],
  );

  const dismissOnboarding = useCallback(() => {
    setShowOnboarding(false);
    markOnboarded();
  }, []);

  useEffect(() => {
    let cancelled = false;
    request()
      .then(() => {
        if (cancelled) release();
      })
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
    onIndexChange(activeIndexRef.current);
    onBack();
  }, [onIndexChange, onBack]);

  const handleBackToTop = useCallback(() => {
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
      if ((e.code === 'ArrowLeft' || e.code === 'ArrowRight') && cues.length) {
        e.preventDefault();
        setIsPlaying(false);
        setShowReturnHint(false);
        const i = cues.filter((start) => start <= activeIndexRef.current).length - 1;
        scrollToIndex(cues[Math.max(0, Math.min(cues.length - 1, i + (e.code === 'ArrowLeft' ? -1 : 1)))]);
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
        handleBack();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    cues,
    scrollToIndex,
    showSettings,
    showMirror,
    showOnboarding,
    togglePlayback,
    changeSpeed,
    handleBackToTop,
    showPauseToast,
    handleBack,
  ]);

  const handlePointerDown = useCallback((e: React.PointerEvent) => {
    viewportRef.current?.focus({ preventScroll: true });
    if (e.pointerType === 'mouse') e.currentTarget.setPointerCapture?.(e.pointerId);
    touchStartRef.current = { y: e.clientY, top: e.currentTarget.scrollTop, moved: false };
  }, []);

  const handlePointerUp = useCallback(
    (e: React.PointerEvent) => {
      const start = touchStartRef.current;
      touchStartRef.current = null;
      if (!start || start.moved) return;
      if (Date.now() < suppressTapUntilRef.current) return;
      if (Math.abs(e.clientY - start.y) > 8) return;
      togglePlayback();
    },
    [togglePlayback],
  );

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

  const pad = `max(22px, ${settings.horizontalPadding}%)`;

  const activeToast =
    pinchFontSize !== null
      ? `字号 ${pinchFontSize}px`
      : (pauseReason ?? (wakeLockFailed ? '当前设备无法自动保持常亮，请在系统设置中调长自动锁屏' : null));
  const edit = () => onEdit?.(activeIndexRef.current, elapsedSeconds);
  const hidden = isPlaying || showSettings;
  const tools = (
    <>
      <button
        className="icon"
        aria-label={settings.dark ? '切换浅色' : '切换暗色'}
        onClick={() => onChangeSettings({ dark: !settings.dark })}
      >
        {settings.dark ? <Sun /> : <Moon />}
      </button>
      <button
        className="icon filmed"
        aria-label={isFilmed ? '取消已拍摄标记' : '标记为已拍摄'}
        aria-pressed={isFilmed}
        onClick={() => {
          onToggleFilmed();
          showPauseToast(isFilmed ? '已取消已拍摄标记' : '已标记拍摄 ✓');
        }}
      >
        <CircleCheck />
      </button>
      <button className="icon" aria-label="前置镜子" onClick={() => setShowMirror(true)}>
        <Camera />
      </button>
    </>
  );

  return (
    <div className={`reader view-enter ${isPlaying ? 'running' : ''} ${showSettings ? 'configuring' : ''}`}>
      {showOnboarding && (
        <div
          className="absolute inset-0 z-[80] flex items-center justify-center bg-canvas/85 p-3"
          onClick={dismissOnboarding}
        >
          <div className="surface-raised glass-surface max-h-full w-full max-w-sm overflow-y-auto rounded-3xl border border-ink/[0.09] p-5 text-center">
            <h2 className="text-page-title text-ink">提词操作</h2>
            <div className="mt-5 space-y-3 text-base text-secondary">
              <div className="flex items-center justify-between gap-4">
                <span>开始 / 暂停</span>
                <span className="font-medium text-text-primary">轻点屏幕 · 空格</span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span>回看上文</span>
                <span className="font-medium text-text-primary">上下拖动正文</span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span>调节字号</span>
                <span className="font-medium text-text-primary">双指捏合</span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span>微调语速</span>
                <span className="font-medium text-text-primary">↑ / ↓ 键</span>
              </div>
            </div>
            <button className="action-primary mt-4" autoFocus>
              知道了
            </button>
          </div>
        </div>
      )}

      <header className="appbar chrome" inert={hidden || showOnboarding}>
        <div className="row">
          <button className="back" aria-label="返回" onClick={handleBack}>
            <ChevronLeft />
            稿件
          </button>
          <time aria-label="已用时间">{formatTime(elapsedSeconds)}</time>
        </div>
        <b className="scriptname">{script.title.trim() || '未命名稿件'}</b>
        <div className="row tools">
          {isLandscape && tools}
          <button className="icon" aria-label="设置" title="更多参数" onClick={() => setShowSettings(true)}>
            <SlidersHorizontal />
          </button>
        </div>
      </header>

      {!showSettings && notice && (
        <div className="absolute left-[calc(1rem+env(safe-area-inset-left))] right-[calc(1rem+env(safe-area-inset-right))] top-[calc(4.25rem+var(--safe-top-bar))] z-[60] mx-auto max-h-[50dvh] max-w-3xl overflow-y-auto">
          {notice}
        </div>
      )}

      <div className="readwindow" inert={showOnboarding}>
        {!isEmptyScript && !showSettings && <i className="needle" data-reading-guides aria-hidden="true" />}
        {isEmptyScript ? (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-ink/[0.08] bg-surface">
              <FileText size={26} className="text-ink/30" />
            </div>
            <p className="text-section-title text-ink">这篇稿件还没有内容</p>
            <p className="mt-1.5 text-base text-secondary">请返回稿件列表编辑后再开始提词</p>
            <button type="button" onClick={handleBack} className="action-primary mt-6">
              返回稿件列表
            </button>
          </div>
        ) : (
          <div
            ref={viewportRef}
            role="button"
            tabIndex={0}
            aria-label={isPlaying ? '暂停提词' : '开始提词'}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.repeat) togglePlayback();
            }}
            onClick={(e) => {
              if (!e.detail && Date.now() >= suppressTapUntilRef.current) togglePlayback();
            }}
            onWheel={() => setIsPlaying(false)}
            onPointerDown={handlePointerDown}
            onPointerUp={handlePointerUp}
            onPointerMove={(event) => {
              const start = touchStartRef.current;
              if (!start) return;
              const distance = event.clientY - start.y;
              if (!start.moved && Math.abs(distance) <= 8) return;
              start.moved = true;
              setIsPlaying(false);
              if (event.pointerType === 'mouse') event.currentTarget.scrollTop = start.top - distance;
            }}
            onPointerCancel={() => {
              touchStartRef.current = null;
              setIsPlaying(false);
            }}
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
            <div ref={contentRef} className="reading-copy">
              <ScriptText content={displayContent} />
            </div>
          </div>
        )}
      </div>

      <footer className="deck chrome" inert={hidden || showOnboarding}>
        <Controls
          visible={!hidden}
          fontSize={settings.fontSize}
          speed={settings.scrollSpeed}
          onFontSizeChange={(fontSize) => onChangeSettings({ fontSize })}
          onSpeedChange={(scrollSpeed) => onChangeSettings({ scrollSpeed })}
        />
        {!isLandscape && (
          <div className="mobiletools row">
            {tools}
            <button className="icon" aria-label="回到顶部" onClick={handleBackToTop}>
              <RotateCcw />
            </button>
            <button className="icon" aria-label="修改当前句" onClick={edit}>
              <PencilLine />
            </button>
          </div>
        )}
      </footer>
      {showReturnHint && !showSettings && (
        <div className="finished">
          <button onClick={handleBackToTop}>
            <RotateCcw />
            重读
          </button>
          <button onClick={onNext}>
            已拍 · 下一篇
            <ArrowRight />
          </button>
        </div>
      )}
      {activeToast && !showSettings && (
        <div
          role="status"
          className="toast-in surface-dock pointer-events-none absolute inset-x-0 top-[calc(3.75rem+var(--safe-top-bar))] z-40 mx-auto w-fit max-w-[94%] rounded-full px-4 py-2 text-meta"
        >
          {activeToast}
        </div>
      )}
      <SettingsPanel
        open={showSettings}
        settings={settings}
        notice={notice}
        onChange={onChangeSettings}
        onClose={() => setShowSettings(false)}
        onEdit={edit}
        onReset={() => {
          setShowSettings(false);
          handleBackToTop();
        }}
      />
      <CameraMirror open={showMirror} onClose={() => setShowMirror(false)} />
    </div>
  );
}
