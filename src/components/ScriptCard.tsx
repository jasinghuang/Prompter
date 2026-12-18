import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, CircleCheck, Edit3, Folder, Star, Trash2 } from 'lucide-react';
import { Script, DEFAULT_SETTINGS } from '../types';
import { estimateDurationSeconds } from '../lib/speed';
import { formatTime } from '../lib/format';

/** Hold duration before entering multi-select mode. */
export const LONG_PRESS_MS = 500;
/** Pointer drift threshold (px) that cancels a pending long press so scrolling stays fluid. */
const LONG_PRESS_SLOP = 10;

interface Props {
  script: Script;
  isFilmed: boolean;
  charCount: number;
  /** Scroll speed (chars/min) used to estimate reading duration. */
  speed?: number;
  starred?: boolean;
  /** Highlights the most recently opened card when returning to the list. */
  highlighted?: boolean;
  /** Multi-select mode turns card taps into selection toggles and hides per-card actions. */
  selectMode?: boolean;
  isSelected?: boolean;
  onToggleSelect?: (id: string) => void;
  onLongPress?: (id: string) => void;
  onToggleStar?: () => void;
  onOpenFolderPicker?: () => void;
  onOpen: (id: string) => void;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
  onToggleFilmed: (id: string) => void;
}

export function ScriptCard({
  script,
  isFilmed,
  charCount,
  speed = DEFAULT_SETTINGS.scrollSpeed,
  starred,
  highlighted,
  selectMode,
  isSelected,
  onToggleSelect,
  onLongPress,
  onToggleStar,
  onOpenFolderPicker,
  onOpen,
  onEdit,
  onDelete,
  onToggleFilmed,
}: Props) {
  const displayTitle = script.title.trim() || '未命名稿件';
  // Play exit animation before deleting so remaining cards can FLIP smoothly into place.
  const [exiting, setExiting] = useState(false);
  const beginExit = useCallback(() => setExiting(true), []);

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
    onOpen(script.id);
  };

  const handleAnimationEnd = () => {
    if (exiting) onDelete(script.id);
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
      className={`script-card group relative overflow-hidden rounded-2xl border transition-[border-color,background-color,box-shadow,scale] duration-200 ease-[var(--ease-out-expo)] active:scale-[0.96] ${baseStyle}${exiting ? ' card-exit' : ''}`}
      onAnimationEnd={handleAnimationEnd}
      onPointerDown={handleRootPointerDown}
      onPointerMove={handleRootPointerMove}
      onPointerUp={cancelLongPress}
      onPointerCancel={cancelLongPress}
      onContextMenu={(e) => e.preventDefault()}
    >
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

      <div
        data-testid={`content-${script.id}`}
        className="relative px-4 py-3"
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
          {/* Separate destructive delete from filming/editing actions with a hairline divider. */}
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
