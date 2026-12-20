import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, CircleCheck, Edit3, Folder, Ellipsis, ListChecks, Star, Trash2 } from 'lucide-react';
import type { Script } from '../types';
import { DropdownMenu } from './DropdownMenu';

/** Hold duration before entering multi-select mode. */
export const LONG_PRESS_MS = 500;
/** Pointer drift threshold (px) that cancels a pending long press so scrolling stays fluid. */
const LONG_PRESS_SLOP = 10;

interface Props {
  script: Script;
  isFilmed: boolean;
  serial: number;
  excerpt: string;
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
  serial,
  excerpt,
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

  const handleRootPointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (
        selectMode ||
        exiting ||
        !e.currentTarget.contains(e.target as Node) ||
        (e.target as HTMLElement).closest('[data-card-action]')
      )
        return;
      pressStartRef.current = { x: e.clientX, y: e.clientY };
      longPressFiredRef.current = false;
      longPressTimerRef.current = setTimeout(() => {
        longPressFiredRef.current = true;
        onLongPress?.(script.id);
      }, LONG_PRESS_MS);
    },
    [selectMode, exiting, onLongPress, script.id],
  );

  const handleRootPointerMove = useCallback(
    (e: React.PointerEvent) => {
      const start = pressStartRef.current;
      if (!start) return;
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > LONG_PRESS_SLOP) cancelLongPress();
    },
    [cancelLongPress],
  );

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

  const [menu, setMenu] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setMenu(false), []);
  const actions = [
    { label: starred ? '取消星标' : '星标', Icon: Star, run: onToggleStar },
    { label: '移动到文件夹', Icon: Folder, run: onOpenFolderPicker },
    { label: '多选', Icon: ListChecks, run: () => onLongPress?.(script.id) },
    { label: '删除稿件', Icon: Trash2, run: beginExit },
  ];

  return (
    <article
      className={`script-card${exiting ? ' card-exit' : ''}${highlighted ? ' current' : ''}${isFilmed ? ' done' : ''}${isSelected ? ' chosen' : ''}`}
      onAnimationEnd={handleAnimationEnd}
      onPointerDown={handleRootPointerDown}
      onPointerMove={handleRootPointerMove}
      onPointerUp={cancelLongPress}
      onPointerCancel={cancelLongPress}
      onContextMenu={(e) => e.preventDefault()}
    >
      <button
        className="mainrow"
        data-testid={`content-${script.id}`}
        onClick={handleCardClick}
        title={displayTitle}
        aria-label={displayTitle}
        aria-pressed={selectMode ? !!isSelected : undefined}
      >
        <span className="serial" aria-hidden="true">
          {selectMode ? (
            <span className="checkbox">{isSelected && <Check size={14} />}</span>
          ) : highlighted ? (
            '▶'
          ) : (
            String(serial).padStart(2, '0')
          )}
        </span>
        <span className="summary">
          <b>
            {displayTitle}
            {starred && <Star className="pin" fill="currentColor" />}
          </b>
          {excerpt && <span className="excerpt">{excerpt}</span>}
          {selectMode && script.folder && <span className="excerpt">{script.folder}</span>}
        </span>
      </button>
      {!selectMode && onOpenFolderPicker && (
        <button
          className="folder"
          data-card-action
          onClick={onOpenFolderPicker}
          aria-label="移动到文件夹"
          aria-haspopup="dialog"
          title={script.folder || '未分组'}
        >
          <Folder />
          <span>{script.folder || '未分组'}</span>
        </button>
      )}
      {!selectMode && (
        <div className="row rowtools" data-card-action>
          <button
            className="icon filmed"
            onClick={() => onToggleFilmed(script.id)}
            aria-label={isFilmed ? '取消已拍摄标记' : '标记为已拍摄'}
            aria-pressed={isFilmed}
          >
            <CircleCheck fill={isFilmed ? 'var(--ink)' : 'none'} />
          </button>
          <button className="icon" onClick={() => onEdit(script.id)} aria-label="编辑稿件">
            <Edit3 />
          </button>
          <button
            ref={anchor}
            className="icon"
            aria-label="稿件操作"
            aria-haspopup="menu"
            aria-expanded={menu}
            onClick={() => setMenu(!menu)}
          >
            <Ellipsis />
          </button>
          {menu && (
            <DropdownMenu anchor={anchor} align="end" label="稿件操作" onClose={close}>
              {actions.map(
                ({ label, Icon, run }) =>
                  run && (
                    <button
                      role="menuitem"
                      key={label}
                      className={`flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-base hover:bg-ink/5 ${run === beginExit ? 'text-danger' : ''}`}
                      onClick={() => {
                        close();
                        run();
                      }}
                    >
                      <Icon size={16} />
                      {label}
                    </button>
                  ),
              )}
            </DropdownMenu>
          )}
        </div>
      )}
    </article>
  );
}
