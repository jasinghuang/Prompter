import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, CircleCheck, Edit3, Folder, Star, Trash2, X } from 'lucide-react';
import { Script, DEFAULT_SETTINGS } from '../types';
import { estimateDurationSeconds } from '../lib/speed';
import { formatTime } from '../lib/format';
import {
  useSwipeAction,
  SWIPE_LIMIT_RIGHT,
  REVEAL_FILMED_PX,
  REVEAL_DELETE_PX,
  COMMIT_DELETE_PX,
} from '../hooks/useSwipeAction';

/** 长按进入多选的触发时长 */
export const LONG_PRESS_MS = 500;
/** 长按容忍位移（超过视为拖动/滑动，取消长按） */
const LONG_PRESS_SLOP = 10;

interface Props {
  script: Script;
  isFilmed: boolean;
  charCount: number;
  /** 滚动速度（字/分），用于估算口播时长 */
  speed?: number;
  starred?: boolean;
  /** 最近打开（返回列表时金边微光定位） */
  highlighted?: boolean;
  /** 多选模式：点击=切换选中，禁用滑动与内部按钮 */
  selectMode?: boolean;
  isSelected?: boolean;
  onToggleSelect?: (id: string) => void;
  /** 长按触发（进入多选并选中本卡） */
  onLongPress?: (id: string) => void;
  onToggleStar?: () => void;
  /** 打开「移动到文件夹」弹层 */
  onOpenFolderPicker?: () => void;
  onOpen: (id: string) => void;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
  onToggleFilmed: (id: string) => void;
}

export function SwipeableCard({ script, isFilmed, charCount, speed = DEFAULT_SETTINGS.scrollSpeed, starred, highlighted, selectMode, isSelected, onToggleSelect, onLongPress, onToggleStar, onOpenFolderPicker, onOpen, onEdit, onDelete, onToggleFilmed }: Props) {
  const displayTitle = script.title.trim() || '未命名稿件';
  // 删除退场：先播放收起动画，动画结束才真正 onDelete（配合上层撤销机制）
  const [exiting, setExiting] = useState(false);
  const beginExit = useCallback(() => setExiting(true), []);

  const { offset: swipeX, shaking, swipingRef, clearShaking, bind } = useSwipeAction({
    onCommitRight: () => onToggleFilmed(script.id),
    onCommitLeft: beginExit,
  });

  // 长按进入多选：按下起计时，位移超限/松手/系统取消即掐掉；触发后抑制随后的 click
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressFiredRef = useRef(false);
  const pressStartRef = useRef<{ x: number; y: number } | null>(null);

  const cancelLongPress = useCallback(() => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    pressStartRef.current = null;
  }, []);

  useEffect(() => cancelLongPress, [cancelLongPress]);

  const handleRootPointerDown = useCallback((e: React.PointerEvent) => {
    if (selectMode || exiting || (e.target as HTMLElement).closest('[data-card-action]')) return;
    pressStartRef.current = { x: e.clientX, y: e.clientY };
    longPressFiredRef.current = false;
    longPressTimerRef.current = setTimeout(() => {
      longPressFiredRef.current = true;
      onLongPress?.(script.id);
    }, LONG_PRESS_MS);
  }, [selectMode, exiting, onLongPress, script.id]);

  const handleRootPointerMove = useCallback((e: React.PointerEvent) => {
    const start = pressStartRef.current;
    if (!start) return;
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > LONG_PRESS_SLOP) cancelLongPress();
  }, [cancelLongPress]);

  const handleCardClick = () => {
    if (longPressFiredRef.current) {
      longPressFiredRef.current = false;
      return;
    }
    if (selectMode) {
      onToggleSelect?.(script.id);
      return;
    }
    if (swipingRef.current) return;
    onOpen(script.id);
  };

  const handleAnimationEnd = () => {
    if (exiting) {
      onDelete(script.id);
      return;
    }
    clearShaking();
  };

  const baseStyle = selectMode && isSelected
    ? 'border-accent/65 bg-[#191712] shadow-[inset_0_1px_0_rgba(212,164,50,0.2)]'
    : isFilmed
      ? 'border-green-500/25 bg-green-500/[0.045] hover:border-green-500/35 hover:bg-green-500/[0.07]'
      : highlighted
        ? 'border-accent/45 bg-raised shadow-[0_6px_22px_-8px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(212,164,50,0.18)]'
        : 'border-white/[0.08] bg-surface shadow-[inset_0_1px_0_rgba(255,255,255,0.03)] hover:border-white/[0.16] hover:bg-[#17171B]';

  return (
    <div
      className={`swipe-card group relative overflow-hidden rounded-2xl border transition-[border-color,background-color,box-shadow,scale] duration-200 ease-[var(--ease-out-expo)] active:scale-[0.96] ${baseStyle}${shaking ? ' swipe-shake' : ''}${exiting ? ' card-exit' : ''}`}
      onAnimationEnd={handleAnimationEnd}
      onPointerDown={handleRootPointerDown}
      onPointerMove={handleRootPointerMove}
      onPointerUp={cancelLongPress}
      onPointerCancel={cancelLongPress}
      onContextMenu={(e) => e.preventDefault()}
      {...(selectMode || exiting ? {} : bind)}
    >
      {/* 多选圈（右上角） */}
      {selectMode && (
        <div
          className={`absolute right-3 top-3 z-20 flex h-[22px] w-[22px] items-center justify-center rounded-full border transition-[background-color,border-color,transform] duration-150 ${
            isSelected ? 'scale-105 border-accent bg-accent text-canvas' : 'border-white/30 bg-black/40 text-transparent'
          }`}
          aria-hidden="true"
        >
          <Check size={13} strokeWidth={3} />
        </div>
      )}

      {/* Right swipe (→): filmed action on the left */}
      <div
        className="absolute inset-y-0 left-0 flex w-[72px] items-center justify-center rounded-l-2xl transition-opacity duration-200"
        style={{
          background: swipeX > REVEAL_FILMED_PX ? (isFilmed ? '#52525B' : 'var(--color-success)') : 'transparent',
          opacity: swipeX > REVEAL_FILMED_PX ? 1 : 0,
        }}
      >
        {isFilmed ? (
          <X size={20} strokeWidth={3} className="text-white" />
        ) : (
          <Check size={20} strokeWidth={3} className="text-white" />
        )}
      </div>

      {/* Left swipe hint (←) */}
      <div
        className="absolute inset-y-0 flex items-center justify-center overflow-hidden"
        style={{
          right: '72px',
          width: `${Math.max(0, Math.min(80, -swipeX - 72))}px`,
          background: 'linear-gradient(to left, rgba(220,38,38,0.85), rgba(220,38,38,0.15))',
          opacity: swipeX < -SWIPE_LIMIT_RIGHT ? 1 : 0,
          transition: swipingRef.current ? 'none' : 'opacity 0.2s',
        }}
      >
        <span className="whitespace-nowrap text-meta font-semibold tracking-wide text-white/95">
          {swipeX <= COMMIT_DELETE_PX ? '松开删除' : '继续滑动'}
        </span>
      </div>

      {/* Left swipe (←): red "删除" on the right */}
      <div
        className="absolute inset-y-0 right-0 flex w-[72px] items-center justify-center rounded-r-2xl transition-opacity duration-200"
        style={{
          background: swipeX < COMMIT_DELETE_PX ? '#B91C1C' : (swipeX < REVEAL_DELETE_PX ? 'var(--color-danger)' : 'transparent'),
          opacity: swipeX < REVEAL_DELETE_PX ? 1 : 0,
        }}
      >
        <Trash2
          size={20}
          strokeWidth={2.5}
          className="text-white transition-transform duration-150"
          style={{ transform: swipeX < COMMIT_DELETE_PX ? 'scale(1.15)' : 'scale(1)' }}
        />
      </div>

      {/* Card content — slides on swipe */}
      <div
        data-testid={`content-${script.id}`}
        className="relative px-4 py-3"
        style={{
          transform: `translateX(${swipeX}px)`,
          background: swipeX !== 0 ? 'var(--color-surface)' : undefined,
          transition: swipingRef.current ? 'none' : 'transform 0.28s var(--ease-out-expo)',
        }}
        onClick={handleCardClick}
      >
        <div className="flex min-h-11 items-center gap-2">
          <h3 className={`min-w-0 flex-1 text-section-title ${isFilmed ? 'text-secondary line-through' : 'text-white'}`}>
            <button
              type="button"
              className="min-h-11 w-full truncate text-left"
              title={displayTitle}
              aria-pressed={selectMode ? !!isSelected : undefined}
              onClick={(event) => { event.stopPropagation(); handleCardClick(); }}
            >
              {displayTitle}
            </button>
          </h3>
          {/* 操作区：标拍 + 编辑，与破坏性「删除」以细线分隔避免误触 */}
          <div data-card-action className={`flex shrink-0 items-center gap-0.5${selectMode ? ' invisible' : ''}`}>
            <button
              type="button"
              onClick={(event) => { event.stopPropagation(); onToggleFilmed(script.id); }}
              className={`flex h-11 w-11 items-center justify-center rounded-xl transition-[background-color,color,transform] duration-150 active:scale-[0.92] ${
                isFilmed
                  ? 'text-green-400 hover:bg-green-500/15'
                  : 'text-secondary hover:bg-white/[0.08] hover:text-white'
              }`}
              aria-label={isFilmed ? '取消已拍摄标记' : '标记为已拍摄'}
              aria-pressed={isFilmed}
              title={isFilmed ? '取消已拍摄' : '标记已拍摄'}
            >
              <CircleCheck size={17} />
            </button>
            <button
              type="button"
              onClick={(event) => { event.stopPropagation(); onEdit(script.id); }}
              className="flex h-11 w-11 items-center justify-center rounded-xl text-secondary transition-[background-color,color,transform] duration-150 hover:bg-white/[0.08] hover:text-white active:scale-[0.92]"
              aria-label="编辑稿件"
              title="编辑稿件"
            >
              <Edit3 size={17} />
            </button>
            <span aria-hidden="true" className="mx-0.5 h-3.5 w-px bg-white/[0.08]" />
            <button
              type="button"
              data-testid={`delete-${script.id}`}
              onClick={(event) => { event.stopPropagation(); beginExit(); }}
              className="flex h-11 w-11 items-center justify-center rounded-xl text-text-muted transition-[background-color,color,transform] duration-150 hover:bg-danger-muted hover:text-red-400 active:scale-[0.92]"
              aria-label="删除稿件"
              title="删除稿件"
            >
              <Trash2 size={17} />
            </button>
          </div>
        </div>

        {script.content && (
          <p className="line-clamp-2 text-sm leading-relaxed text-secondary/90">{script.content}</p>
        )}

        {/* 底栏：元信息 + 自适应分组胶囊 + 星标 */}
        <footer className="mt-3 flex items-center gap-2">
          <div className="min-w-0 flex-1 space-y-0.5 text-meta leading-4">
            <div className="flex min-w-0 items-center gap-1.5 whitespace-nowrap">
              <span className="shrink-0 tabular-nums text-secondary">{charCount}字</span>
              <span aria-hidden="true" className="text-text-muted">·</span>
              <span className="truncate font-mono tabular-nums text-accent">约{formatTime(estimateDurationSeconds(charCount, speed))}</span>
            </div>
            <div className="flex min-w-0 items-center gap-1.5 whitespace-nowrap text-text-muted">
              {isFilmed && <span className="shrink-0 font-medium text-green-400">已拍摄</span>}
              <time className="truncate tabular-nums" dateTime={new Date(script.updatedAt).toISOString()}>{new Date(script.updatedAt).toLocaleDateString()}</time>
            </div>
          </div>
          <button
            type="button"
            data-card-action
            disabled={selectMode}
            onClick={(event) => { event.stopPropagation(); onOpenFolderPicker?.(); }}
            aria-label="移动到文件夹"
            title={script.folder || '移动到文件夹'}
            className={`flex h-11 max-w-[148px] shrink-0 items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.94] disabled:pointer-events-none disabled:opacity-30 ${
              script.folder
                ? 'border-white/[0.1] bg-white/[0.05] text-white/85 hover:border-white/[0.18] hover:bg-white/[0.09] hover:text-white'
                : 'border-white/[0.07] bg-white/[0.035] text-secondary hover:border-white/[0.14] hover:bg-white/[0.08] hover:text-white'
            }`}
          >
            <Folder size={14} className={`shrink-0 ${script.folder ? 'text-accent' : 'text-text-muted'}`} />
            <span className="truncate">{script.folder || '分组'}</span>
          </button>
          <button
            type="button"
            data-card-action
            disabled={selectMode}
            onClick={(event) => { event.stopPropagation(); onToggleStar?.(); }}
            aria-label={starred ? '取消星标' : '星标'}
            aria-pressed={!!starred}
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.9] disabled:pointer-events-none disabled:opacity-30 ${
              starred
                ? 'border-accent/35 bg-accent-muted text-accent shadow-[inset_0_1px_0_rgba(212,164,50,0.22)] hover:bg-accent/25'
                : 'border-white/[0.07] bg-white/[0.035] text-secondary hover:border-white/[0.14] hover:bg-white/[0.08] hover:text-white'
            }`}
          >
            <Star size={17} fill={starred ? 'currentColor' : 'none'} className="transition-transform duration-150" />
          </button>
        </footer>
      </div>
    </div>
  );
}
