import { useMemo, useState, useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { Plus, FileText, ArrowUp, ArrowDown, Trash2, Star, Folder, FolderPlus, Check, ChevronDown, FolderInput, MoreHorizontal, Download, Upload, Eraser } from 'lucide-react';
import { Script, ScriptFilter } from '../types';
import type { ChangeEvent, ReactNode } from 'react';
import { countReadableChars } from '../lib/tokens';
import { cleanScriptContent } from '../lib/clean';
import { parseLibrary, type ParsedLibrary } from '../lib/library';
import { ScriptCard } from './ScriptCard';
import { DropdownMenu } from './DropdownMenu';
import { Dialog } from './Dialog';

export type LibraryImportMode = 'merge' | 'replace';

interface Props {
  scripts: Script[];
  notice?: ReactNode;
  filmedIds: Set<string>;
  /** 滚动速度（字/分），卡片据此显示预计口播时长 */
  speed?: number;
  /** 最近打开的稿件 id：其卡片保持金边微光，返回列表时一眼定位 */
  highlightId?: string | null;
  /** 受控过滤器（App 持有，进入播放页返回后仍停留在原文件夹）；不传则组件内部管理 */
  filter?: ScriptFilter;
  onFilterChange?: (f: ScriptFilter) => void;
  onOpen: (id: string) => void;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
  onCreate: () => void;
  onToggleFilmed: (id: string) => void;
  onToggleStar?: (id: string) => void;
  onMoveToFolder?: (id: string, folder: string | null) => void;
  /** 批量删除（App 层做快照供整批撤销） */
  onBatchDelete?: (ids: string[]) => void;
  onDeleteAll?: () => void;
  /** 导出稿件库（.prompter 文件） */
  onExportLibrary?: () => void;
  /** 导入稿件库（合并或覆盖） */
  onImportLibrary?: (data: ParsedLibrary, mode: LibraryImportMode) => void;
  /** 打开屏蔽词自动清理规则设置 */
  onOpenCleanRules?: () => void;
  /** 自动屏蔽规则与开关（卡片字数/预计时长与播放保持一致） */
  cleanRules?: string[];
  autoCleanOnPaste?: boolean;
  /** 底部 PWA 安装提示是否可见（用于预留底部留白避免遮挡最后一张卡片） */
  hasInstallPrompt?: boolean;
}

type SortKey = 'date' | 'title' | 'chars';

const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: 'date', label: '日期' },
  { value: 'title', label: '标题' },
  { value: 'chars', label: '字数' },
];

const SORT_KEY = 'prompter_sort';
const SCROLL_KEY = 'prompter_scroll';
function loadSort(): { sort: SortKey; asc: boolean } {
  try {
    const raw = localStorage.getItem(SORT_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && SORT_OPTIONS.some((option) => option.value === parsed.sort) && typeof parsed.asc === 'boolean') {
        return { sort: parsed.sort as SortKey, asc: parsed.asc };
      }
    }
  } catch { /* noop */ }
  return { sort: 'date', asc: false };
}

const EMPTY_CLEAN_RULES: string[] = [];

export function ScriptList({ scripts, notice, filmedIds, speed, highlightId, filter: filterProp, onFilterChange, onOpen, onEdit, onDelete, onCreate, onToggleFilmed, onToggleStar, onMoveToFolder, onBatchDelete, onDeleteAll, onExportLibrary, onImportLibrary, onOpenCleanRules, cleanRules = EMPTY_CLEAN_RULES, autoCleanOnPaste = false, hasInstallPrompt = false }: Props) {
  const initPrefs = useMemo(() => loadSort(), []);
  const [sort, setSort] = useState<SortKey>(initPrefs.sort);
  const [asc, setAsc] = useState<boolean>(initPrefs.asc);
  const [confirmClear, setConfirmClear] = useState(false);
  const [pendingImport, setPendingImport] = useState<ParsedLibrary | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  // 文件夹/星标过滤与移动弹层（受控：App 传入时跨视图保持，否则内部管理）
  const [innerFilter, setInnerFilter] = useState<ScriptFilter>({ kind: 'all' });
  const filter = filterProp ?? innerFilter;
  const setFilter = useCallback((f: ScriptFilter) => {
    setInnerFilter(f);
    onFilterChange?.(f);
  }, [onFilterChange]);
  const [movingId, setMovingId] = useState<string | null>(null);
  // 新建文件夹弹层（从「移动到文件夹」弹层进入，创建后把目标稿件移入）
  const [creatingFolder, setCreatingFolder] = useState<{ assignTo: string } | null>(null);
  const [newFolderName, setNewFolderName] = useState('');
  // 长按多选：movingId 为 '__batch__' 时弹层作用于全部选中项
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirmBatchDelete, setConfirmBatchDelete] = useState(false);
  const BATCH_MOVE = '__batch__';

  // 下拉菜单（筛选 / 头部更多操作，同时只开一个）
  const [openMenu, setOpenMenu] = useState<'filter' | 'more' | null>(null);
  const filterButtonRef = useRef<HTMLButtonElement>(null);
  const moreButtonRef = useRef<HTMLButtonElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const closeMenu = useCallback(() => setOpenMenu(null), []);

  const filterTitle = filter.kind === 'all' ? '全部稿件' : filter.kind === 'starred' ? '星标稿件' : filter.name;

  // Layout coordinates exclude in-flight transforms, so interrupted sorting cannot feed back into itself.
  const cardEls = useRef(new Map<string, HTMLDivElement>());
  const prevRects = useRef(new Map<string, { x: number; y: number }>());
  const prevWidth = useRef(0);

  const charCounts = useMemo(() => {
    const map = new Map<string, number>();
    const activeMask = autoCleanOnPaste && cleanRules.length > 0;
    for (const s of scripts) {
      const effective = activeMask ? cleanScriptContent(s.content, cleanRules).cleaned : s.content;
      map.set(s.id, countReadableChars(effective));
    }
    return map;
  }, [scripts, autoCleanOnPaste, cleanRules]);

  // 文件夹由稿件数据派生：没有稿件的文件夹自动消失，无需单独管理实体
  const folders = useMemo(
    () => [...new Set(scripts.map((s) => s.folder).filter((f): f is string => !!f))].sort((a, b) => a.localeCompare(b, 'zh')),
    [scripts]
  );

  // 当前过滤的文件夹已无稿件（派生模型下空文件夹不存在）→ 回到「全部」
  useEffect(() => {
    if (filter.kind === 'folder' && !folders.includes(filter.name)) setFilter({ kind: 'all' });
  }, [folders, filter, setFilter]);

  const sorted = useMemo(() => {
    const list = [...scripts];
    const dir = asc ? 1 : -1;
    const titleOf = (s: Script) => s.title.trim() || '未命名稿件';
    if (sort === 'title') list.sort((a, b) => dir * titleOf(a).localeCompare(titleOf(b), 'zh'));
    else if (sort === 'chars') list.sort((a, b) => dir * ((charCounts.get(a.id) ?? 0) - (charCounts.get(b.id) ?? 0)));
    else list.sort((a, b) => dir * (a.createdAt - b.createdAt));
    // 分层：星标（未拍）置顶 → 普通未拍 → 已拍摄沉底（星标+已拍摄同样沉底：拍完优先）。
    const tier = (starred: boolean, filmed: boolean) =>
      list.filter((s) => !!s.starred === starred && filmedIds.has(s.id) === filmed);
    return [...tier(true, false), ...tier(false, false), ...tier(true, true), ...tier(false, true)];
  }, [scripts, sort, asc, charCounts, filmedIds]);

  const filtered = useMemo(() => {
    if (filter.kind === 'starred') return sorted.filter((script) => script.starred);
    if (filter.kind === 'folder') return sorted.filter((script) => script.folder === filter.name);
    return sorted;
  }, [sorted, filter]);

  const selectAllVisible = useCallback(() => {
    setSelected(new Set(filtered.map((s) => s.id)));
  }, [filtered]);

  useLayoutEffect(() => {
    const sameWidth = prevWidth.current === window.innerWidth;
    prevWidth.current = window.innerWidth;
    const next = new Map<string, { x: number; y: number }>();
    const animations: Animation[] = [];
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    cardEls.current.forEach((el, id) => {
      next.set(id, { x: el.offsetLeft, y: el.offsetTop });
    });
    cardEls.current.forEach((el, id) => {
      const pos = next.get(id)!;
      const before = sameWidth ? prevRects.current.get(id) : undefined;
      if (!before) return;
      const dx = before.x - pos.x;
      const dy = before.y - pos.y;
      if ((!dx && !dy) || reduceMotion || !el.animate) return;
      animations.push(el.animate([
        { transform: `translate(${dx}px, ${dy}px)` },
        { transform: 'translate(0, 0)' },
      ], { duration: 260, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' }));
    });
    prevRects.current = next;
    return () => animations.forEach((animation) => animation.cancel());
  }, [filtered]);

  const handleOpen = useCallback((id: string) => {
    try { localStorage.setItem(SCROLL_KEY, String(window.scrollY)); } catch { /* noop */ }
    onOpen(id);
  }, [onOpen]);

  const handleCreateFolder = () => {
    const name = newFolderName.trim();
    if (!name || !creatingFolder) return;
    if (creatingFolder.assignTo === BATCH_MOVE) {
      selected.forEach((id) => onMoveToFolder?.(id, name));
      exitSelectMode();
    } else {
      onMoveToFolder?.(creatingFolder.assignTo, name);
    }
    setCreatingFolder(null);
  };

  // ── 长按多选 ──
  const enterSelectMode = useCallback((id: string) => {
    setSelectMode(true);
    setSelected(new Set([id]));
  }, []);
  const toggleSelect = useCallback((id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);
  const exitSelectMode = useCallback(() => {
    setSelectMode(false);
    setSelected(new Set());
  }, []);
  const handleBatchMove = useCallback((folder: string | null) => {
    selected.forEach((id) => onMoveToFolder?.(id, folder));
    setMovingId(null);
    exitSelectMode();
  }, [selected, onMoveToFolder, exitSelectMode]);

  const handleImportFileChange = useCallback(async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !onImportLibrary) return;
    let text: string;
    try {
      text = typeof file.text === 'function'
        ? await file.text()
        : await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result ?? ''));
          reader.onerror = () => reject(reader.error ?? new Error('read failed'));
          reader.readAsText(file);
        });
    } catch {
      setImportError('读取文件失败，请重试');
      return;
    }
    const result = parseLibrary(text);
    if (!result.ok) {
      setImportError(result.error);
      return;
    }
    if (scripts.length === 0) {
      onImportLibrary(result.data, 'replace');
    } else {
      setPendingImport(result.data);
    }
  }, [onImportLibrary, scripts.length]);

  const overlapCount = useMemo(() => {
    if (!pendingImport) return 0;
    const existingIds = new Set(scripts.map((s) => s.id));
    return pendingImport.scripts.filter((s) => existingIds.has(s.id)).length;
  }, [pendingImport, scripts]);

  useEffect(() => {
    if (!selectMode || confirmClear || movingId || creatingFolder || confirmBatchDelete || pendingImport || importError) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') exitSelectMode();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [confirmClear, movingId, creatingFolder, selectMode, confirmBatchDelete, pendingImport, importError, exitSelectMode]);

  // 记忆排序偏好（skip mount to avoid writing back the just-loaded defaults）
  const sortMounted = useRef(false);
  useEffect(() => {
    if (!sortMounted.current) { sortMounted.current = true; return; }
    try { localStorage.setItem(SORT_KEY, JSON.stringify({ sort, asc })); } catch { /* noop */ }
  }, [sort, asc]);

  const scrollYRef = useRef(0);

  // 恢复滚动位置
  useEffect(() => {
    let saved: string | null;
    try { saved = localStorage.getItem(SCROLL_KEY); } catch { return; }
    if (!saved) return;
    const y = Number(saved);
    if (!Number.isFinite(y) || y <= 0) return;
    const raf = requestAnimationFrame(() => window.scrollTo(0, y));
    return () => cancelAnimationFrame(raf);
  }, []);

  // 实时追踪滚动位置，卸载时作为兜底写入
  useEffect(() => {
    const onScroll = () => { scrollYRef.current = window.scrollY; };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (scrollYRef.current > 0) {
        try { localStorage.setItem(SCROLL_KEY, String(scrollYRef.current)); } catch { /* noop */ }
      }
    };
  }, []);

  return (
    <div className="view-enter flex min-h-screen flex-col bg-canvas text-white">
      {/* Header */}
      <header
        className="sticky top-0 z-50 glass-bar border-b border-white/[0.06]"
        style={{
          paddingLeft: 'calc(0.75rem + env(safe-area-inset-left))',
          paddingRight: 'calc(0.75rem + env(safe-area-inset-right))',
          paddingTop: 'var(--safe-top-bar)',
          paddingBottom: '0.75rem',
        }}
      >
        <div className="mx-auto flex max-w-5xl items-center gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <img src={import.meta.env.BASE_URL + 'icon.svg?v=4'} alt="" className="h-7 w-7 rounded-lg ring-1 ring-white/10" />
            <h1 className="truncate text-page-title tracking-[-0.015em] text-white">
              {selectMode ? `已选 ${selected.size} 篇` : '我的稿件'}
            </h1>
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-2">
            {selectMode ? (
              <button
                type="button"
                onClick={exitSelectMode}
                className="flex h-[var(--control-height)] items-center rounded-full px-4 text-sm font-semibold text-white/80 transition-[background-color,color,transform] duration-150 hover:bg-white/10 hover:text-white active:scale-[0.95]"
              >
                完成
              </button>
            ) : (
              <>
                {(onImportLibrary || onExportLibrary || onOpenCleanRules || onDeleteAll) && (
                  <div className="relative">
                    <button
                      type="button"
                      ref={moreButtonRef}
                      onClick={() => setOpenMenu((m) => (m === 'more' ? null : 'more'))}
                      aria-label="更多操作"
                      aria-haspopup="menu"
                      aria-expanded={openMenu === 'more'}
                      className={`flex h-[var(--control-height)] w-[var(--control-height)] items-center justify-center rounded-full border transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.94] ${
                        openMenu === 'more'
                          ? 'border-white/[0.16] bg-white/[0.1] text-white'
                          : 'border-transparent text-white/65 hover:border-white/[0.08] hover:bg-white/[0.08] hover:text-white'
                      }`}
                    >
                      <MoreHorizontal size={18} />
                    </button>
                    {openMenu === 'more' && (
                      <DropdownMenu anchor={moreButtonRef} label="更多操作" align="end" onClose={closeMenu}>
                        {onOpenCleanRules && (
                          <ActionMenuItem
                            icon={<Eraser size={15} />}
                            label="屏蔽词规则"
                            onClick={() => { closeMenu(); onOpenCleanRules(); }}
                          />
                        )}
                        {onImportLibrary && (
                          <ActionMenuItem
                            icon={<Upload size={15} />}
                            label="导入稿件库"
                            onClick={() => { closeMenu(); fileInputRef.current?.click(); }}
                          />
                        )}
                        {onExportLibrary && (
                          <ActionMenuItem
                            icon={<Download size={15} />}
                            label="导出稿件库"
                            disabled={scripts.length === 0}
                            onClick={() => { closeMenu(); onExportLibrary(); }}
                          />
                        )}
                        {onDeleteAll && (onImportLibrary || onExportLibrary || onOpenCleanRules) && (
                          <div role="separator" className="mx-2 my-1.5 h-px bg-white/[0.08]" />
                        )}
                        {onDeleteAll && (
                          <ActionMenuItem
                            icon={<Trash2 size={15} />}
                            label="清空全部稿件"
                            danger
                            disabled={scripts.length === 0}
                            onClick={() => { closeMenu(); setConfirmClear(true); }}
                          />
                        )}
                      </DropdownMenu>
                    )}
                  </div>
                )}
                {onImportLibrary && (
                  <input
                    ref={fileInputRef}
                    type="file"
                    data-testid="import-library-input"
                    className="hidden"
                    onChange={handleImportFileChange}
                  />
                )}
                <button
                  type="button"
                  onClick={() => {
                    try { localStorage.setItem(SCROLL_KEY, String(window.scrollY)); } catch { /* noop */ }
                    onCreate();
                  }}
                  className="action-primary shrink-0"
                >
                  <Plus size={15} strokeWidth={2.4} />新建稿件
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      {notice && (
        <div className="mx-auto w-full max-w-5xl pt-4" style={{
          paddingLeft: 'calc(1rem + env(safe-area-inset-left))',
          paddingRight: 'calc(1rem + env(safe-area-inset-right))',
        }}>{notice}</div>
      )}

      <main
        className={`mx-auto w-full max-w-5xl flex-1 py-4 ${hasInstallPrompt ? 'pb-28' : ''}`}
        style={{
          paddingLeft: 'calc(1rem + env(safe-area-inset-left))',
          paddingRight: 'calc(1rem + env(safe-area-inset-right))',
        }}
      >
        {/* 多选操作栏：长按卡片进入 */}
        {selectMode && (
          <div className="toast-in mb-4 flex flex-wrap items-center gap-2 rounded-2xl border border-white/[0.08] bg-surface px-3 py-2">
            <button
              type="button"
              onClick={selectAllVisible}
              className="flex h-[var(--control-height)] shrink-0 items-center rounded-full border border-white/[0.08] bg-white/[0.05] px-4 text-[13px] font-medium text-white/80 transition-[background-color,color,transform] duration-150 hover:bg-white/[0.1] hover:text-white active:scale-[0.95]"
            >
              全选
            </button>
            <div className="ml-auto flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setMovingId(BATCH_MOVE)}
                disabled={selected.size === 0}
                className="flex h-[var(--control-height)] shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium text-accent transition-[background-color,color,transform] duration-150 hover:bg-accent/15 active:scale-[0.95] disabled:cursor-not-allowed disabled:opacity-30"
              >
                <FolderInput size={14} /> 移动到文件夹
              </button>
              <button
                type="button"
                onClick={() => setConfirmBatchDelete(true)}
                disabled={selected.size === 0}
                className="flex h-[var(--control-height)] shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium text-red-400 transition-[background-color,color,transform] duration-150 hover:bg-danger-muted hover:text-red-300 active:scale-[0.95] disabled:cursor-not-allowed disabled:opacity-30"
              >
                <Trash2 size={14} /> 删除所选 {selected.size}
              </button>
            </div>
          </div>
        )}

        {/* 单行精简工具栏：左侧筛选菜单 + 右侧分段排序 */}
        {!selectMode && scripts.length > 0 && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2.5">
            <div className="relative min-w-0 max-w-full">
              <button
                type="button"
                ref={filterButtonRef}
                onClick={() => setOpenMenu((m) => (m === 'filter' ? null : 'filter'))}
                aria-label="筛选"
                title={filterTitle}
                aria-haspopup="menu"
                aria-expanded={openMenu === 'filter'}
                className={`flex h-[var(--control-height)] max-w-full items-center gap-2 rounded-full border px-4 text-left transition-[background-color,border-color,transform] duration-150 active:scale-[0.97] ${
                  openMenu === 'filter'
                    ? 'border-white/[0.18] bg-white/[0.11]'
                    : 'chip-glass border-white/[0.08] hover:border-white/[0.15] hover:bg-white/[0.1]'
                }`}
              >
                <span className="truncate text-sm font-semibold text-white">{filterTitle}</span>
                <ChevronDown
                  size={14}
                  className={`shrink-0 text-secondary transition-transform duration-200 ease-[var(--ease-out-expo)] ${openMenu === 'filter' ? 'rotate-180 text-white' : ''}`}
                />
                <span className="ml-0.5 shrink-0 rounded-full bg-white/[0.08] px-2 py-0.5 font-mono text-xs tabular-nums text-secondary">
                  {filtered.length}
                </span>
              </button>
              {openMenu === 'filter' && (
                <DropdownMenu anchor={filterButtonRef} label="稿件范围" onClose={closeMenu}>
                  <MenuOption
                    icon={<FileText size={15} />}
                    label="全部稿件"
                    checked={filter.kind === 'all'}
                    onClick={() => { setFilter({ kind: 'all' }); closeMenu(); }}
                  />
                  <MenuOption
                    icon={<Star size={15} />}
                    label="星标稿件"
                    checked={filter.kind === 'starred'}
                    onClick={() => { setFilter({ kind: 'starred' }); closeMenu(); }}
                  />
                  {folders.length > 0 && (
                    <>
                      <div role="separator" className="mx-2 my-1.5 h-px bg-white/[0.08]" />
                      <div className="px-3 pb-1 pt-1 text-[11px] font-medium tracking-wider text-text-muted">文件夹</div>
                      {folders.map((f) => (
                        <MenuOption
                          key={f}
                          icon={<Folder size={15} />}
                          label={f}
                          checked={filter.kind === 'folder' && filter.name === f}
                          onClick={() => { setFilter({ kind: 'folder', name: f }); closeMenu(); }}
                        />
                      ))}
                    </>
                  )}
                </DropdownMenu>
              )}
            </div>

            <div
              role="group"
              aria-label="排序方式"
              className="flex shrink-0 items-center gap-0.5 rounded-full border border-white/[0.08] bg-surface p-0.5"
            >
              {SORT_OPTIONS.map((opt) => {
                const active = sort === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    title={active ? `${opt.label}（${asc ? '升序' : '降序'}，点击切换）` : `按${opt.label}排序`}
                    onClick={() => {
                      if (active) setAsc((v) => !v);
                      else { setSort(opt.value); setAsc(false); }
                    }}
                    className={`flex h-10 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-3 text-control transition-[background-color,color,box-shadow,transform] duration-180 ease-[var(--ease-out-expo)] active:scale-[0.95] ${
                      active
                        ? 'bg-text-primary font-semibold text-canvas shadow-[0_1px_6px_rgba(0,0,0,0.4)]'
                        : 'text-secondary hover:bg-white/[0.05] hover:text-white'
                    }`}
                  >
                    <span>{opt.label}</span>
                    {active && (
                      <>
                        {asc ? <ArrowUp size={13} aria-hidden="true" /> : <ArrowDown size={13} aria-hidden="true" />}
                        <span className="sr-only">{asc ? '升序' : '降序'}</span>
                      </>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {filtered.length === 0 ? (
          scripts.length === 0 ? (
            /* true empty — clean studio empty state */
            <div className="flex flex-col items-center justify-center py-24 text-center">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-white/[0.08] bg-surface">
                <FileText size={26} className="text-white/25" />
              </div>
              <p className="text-sm text-text-muted">暂无稿件</p>
              {onImportLibrary && (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="action-secondary mt-5"
                >
                  <Upload size={15} />导入稿件库
                </button>
              )}
            </div>
          ) : (
            /* folder/starred empty */
            <div className="flex flex-col items-center justify-center py-24 text-center">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-white/[0.08] bg-surface">
                {filter.kind === 'starred' ? (
                  <Star size={26} className="text-white/25" />
                ) : (
                  <Folder size={26} className="text-white/25" />
                )}
              </div>
              <p className="text-sm text-text-muted">
                {filter.kind === 'starred' ? '还没有星标稿件，点击卡片右下角的星标收藏' : `「${filterTitle}」中没有稿件`}
              </p>
              <button
                type="button"
                onClick={() => setFilter({ kind: 'all' })}
                className="action-secondary mt-4 text-xs"
              >
                查看全部
              </button>
            </div>
          )
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {filtered.map((s) => (
              <div
                key={s.id}
                ref={(el) => {
                  if (el) cardEls.current.set(s.id, el);
                  else cardEls.current.delete(s.id);
                }}
              >
                <ScriptCard
                  script={s}
                  isFilmed={filmedIds.has(s.id)}
                  charCount={charCounts.get(s.id) ?? 0}
                  speed={speed}
                  starred={!!s.starred}
                  highlighted={s.id === highlightId}
                  selectMode={selectMode}
                  isSelected={selected.has(s.id)}
                  onToggleSelect={toggleSelect}
                  onLongPress={enterSelectMode}
                  onToggleStar={onToggleStar ? () => onToggleStar(s.id) : undefined}
                  onOpenFolderPicker={onMoveToFolder && !selectMode ? () => setMovingId(s.id) : undefined}
                  onOpen={handleOpen}
                  onEdit={onEdit}
                  onDelete={onDelete}
                  onToggleFilmed={onToggleFilmed}
                />
              </div>
            ))}
          </div>
        )}
      </main>

      {/* Confirm Clear All */}
      {confirmClear && (
        <Dialog label="确认清空全部稿件" onClose={() => setConfirmClear(false)}>
          <div className="glass-surface relative flex w-full max-w-sm flex-col overflow-hidden rounded-3xl border border-white/[0.1]">
            <header className="shrink-0 px-7 pt-7">
              <h3 className="text-page-title text-white">确认清空全部稿件？</h3>
            </header>
            <div className="overflow-y-auto px-7 py-3">
              <p className="text-sm leading-relaxed text-secondary">将删除全部 {scripts.length} 篇稿件，此操作不可撤销。</p>
            </div>
            <footer className="shrink-0 flex gap-2.5 px-7 pb-7 pt-2">
              <button type="button" onClick={() => setConfirmClear(false)} className="min-h-11 flex-1 rounded-xl border border-white/[0.08] bg-white/[0.05] py-2.5 text-sm font-semibold text-white transition-[background-color,transform] duration-150 hover:bg-white/[0.1] active:scale-[0.96]">取消</button>
              <button type="button" onClick={() => { onDeleteAll?.(); setConfirmClear(false); }} className="min-h-11 flex-1 rounded-xl bg-danger py-2.5 text-sm font-semibold text-white transition-[background-color,transform] duration-150 hover:bg-red-700 active:scale-[0.96]">确认清空</button>
            </footer>
          </div>
        </Dialog>
      )}

      {/* Confirm Batch Delete */}
      {confirmBatchDelete && (
        <Dialog label="确认删除所选稿件" onClose={() => setConfirmBatchDelete(false)}>
          <div className="glass-surface relative flex w-full max-w-sm flex-col overflow-hidden rounded-3xl border border-white/[0.1]">
            <header className="shrink-0 px-7 pt-7">
              <h3 className="text-page-title text-white">确认删除所选 {selected.size} 篇？</h3>
            </header>
            <div className="overflow-y-auto px-7 py-3">
              <p className="text-sm leading-relaxed text-secondary">删除后 5 秒内可通过「撤销删除」整批恢复。</p>
            </div>
            <footer className="shrink-0 flex gap-2.5 px-7 pb-7 pt-2">
              <button type="button" onClick={() => setConfirmBatchDelete(false)} className="min-h-11 flex-1 rounded-xl border border-white/[0.08] bg-white/[0.05] py-2.5 text-sm font-semibold text-white transition-[background-color,transform] duration-150 hover:bg-white/[0.1] active:scale-[0.96]">取消</button>
              <button
                type="button"
                onClick={() => {
                  onBatchDelete?.([...selected]);
                  setConfirmBatchDelete(false);
                  exitSelectMode();
                }}
                className="min-h-11 flex-1 rounded-xl bg-danger py-2.5 text-sm font-semibold text-white transition-[background-color,transform] duration-150 hover:bg-red-700 active:scale-[0.96]"
              >
                确认删除
              </button>
            </footer>
          </div>
        </Dialog>
      )}

      {/* Move To Folder Sheet */}
      {movingId && (
        <Dialog label="移动到文件夹" onClose={() => setMovingId(null)}>
          <div data-testid="folder-sheet" className="glass-surface relative flex max-h-[70vh] w-full max-w-sm flex-col overflow-hidden rounded-3xl border border-white/[0.1]">
            <header className="shrink-0 border-b border-white/[0.06] px-6 py-4">
              <h3 className="flex items-center gap-2 text-section-title text-white">
                <Folder size={16} className="text-accent" />
                {movingId === BATCH_MOVE ? `移动 ${selected.size} 篇到文件夹` : '移动到文件夹'}
              </h3>
            </header>
            <div className="flex-1 space-y-0.5 overflow-y-auto p-2.5">
              <FolderOption
                label="未分组"
                active={movingId !== BATCH_MOVE && !scripts.find((s) => s.id === movingId)?.folder}
                onClick={() => {
                  if (movingId === BATCH_MOVE) handleBatchMove(null);
                  else { onMoveToFolder?.(movingId, null); setMovingId(null); }
                }}
              />
              {folders.map((f) => (
                <FolderOption
                  key={f}
                  label={f}
                  count={scripts.filter((s) => s.folder === f).length}
                  active={movingId !== BATCH_MOVE && scripts.find((s) => s.id === movingId)?.folder === f}
                  onClick={() => {
                    if (movingId === BATCH_MOVE) handleBatchMove(f);
                    else { onMoveToFolder?.(movingId, f); setMovingId(null); }
                  }}
                />
              ))}
              <div role="separator" className="mx-2 my-1.5 h-px bg-white/[0.08]" />
              <FolderOption
                label="＋ 新建文件夹…"
                isNew
                onClick={() => { setNewFolderName(''); setCreatingFolder({ assignTo: movingId }); setMovingId(null); }}
              />
            </div>
          </div>
        </Dialog>
      )}

      {/* Create Folder Dialog */}
      {creatingFolder && (
        <Dialog label="新建文件夹" onClose={() => setCreatingFolder(null)}>
          <div className="glass-surface relative flex w-full max-w-sm flex-col overflow-hidden rounded-3xl border border-white/[0.1]">
            <header className="shrink-0 px-6 pt-6">
              <h3 className="flex items-center gap-2 text-section-title text-white">
                <FolderPlus size={16} className="text-accent" />新建文件夹
              </h3>
            </header>
            <div className="px-6 py-4">
              <input
                autoFocus
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing) return;
                  if (e.key === 'Enter') handleCreateFolder();
                }}
                placeholder="文件夹名称"
                aria-label="文件夹名称"
                className="w-full rounded-xl border border-white/[0.1] bg-canvas/70 px-3.5 py-2.5 text-base text-white transition-colors focus:border-accent focus:outline-none focus-visible:outline-none"
              />
            </div>
            <footer className="shrink-0 flex gap-2.5 px-6 pb-6 pt-1">
              <button type="button" onClick={() => setCreatingFolder(null)} className="min-h-11 flex-1 rounded-xl border border-white/[0.08] bg-white/[0.05] py-2.5 text-sm font-semibold text-white transition-[background-color,transform] duration-150 hover:bg-white/[0.1] active:scale-[0.96]">取消</button>
              <button
                type="button"
                onClick={handleCreateFolder}
                disabled={!newFolderName.trim()}
                className="min-h-11 flex-1 rounded-xl bg-accent py-2.5 text-sm font-semibold text-canvas transition-[background-color,opacity,transform] duration-150 hover:bg-accent-bright active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-35"
              >
                创建
              </button>
            </footer>
          </div>
        </Dialog>
      )}

      {/* Import Library Dialog — Merge vs Replace */}
      {pendingImport && (
        <Dialog label="导入稿件库" onClose={() => setPendingImport(null)}>
          <div className="glass-surface relative flex w-full max-w-sm flex-col overflow-hidden rounded-3xl border border-white/[0.1]">
            <header className="shrink-0 px-7 pt-7">
              <h3 className="text-page-title text-white">导入稿件库</h3>
            </header>
            <div className="space-y-1.5 overflow-y-auto px-7 py-3 text-sm leading-relaxed text-secondary">
              <p>
                解析到 <span className="font-semibold text-white">{pendingImport.scripts.length}</span> 篇稿件
                {pendingImport.filmedIds.length > 0 ? `（含 ${pendingImport.filmedIds.length} 篇已拍摄）` : ''}。
              </p>
              {overlapCount > 0 && (
                <p>其中 {overlapCount} 篇与现有稿件 ID 相同，合并导入将更新对应稿件。</p>
              )}
              {pendingImport.skippedCount > 0 && (
                <p className="text-meta text-text-muted">已跳过 {pendingImport.skippedCount} 条格式异常记录。</p>
              )}
            </div>
            <footer className="shrink-0 flex flex-col gap-2 px-7 pb-7 pt-2">
              <button
                type="button"
                onClick={() => {
                  onImportLibrary?.(pendingImport, 'merge');
                  setPendingImport(null);
                }}
                className="action-primary w-full rounded-xl"
              >
                合并导入（保留现有）
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setPendingImport(null)}
                  className="min-h-11 flex-1 rounded-xl border border-white/[0.08] bg-white/[0.05] py-2.5 text-sm font-semibold text-white transition-[background-color,transform] duration-150 hover:bg-white/[0.1] active:scale-[0.96]"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onImportLibrary?.(pendingImport, 'replace');
                    setPendingImport(null);
                  }}
                  className="min-h-11 flex-1 rounded-xl bg-danger-muted py-2.5 text-sm font-semibold text-red-400 transition-[background-color,transform] duration-150 hover:bg-red-500/25 active:scale-[0.96]"
                >
                  覆盖全部
                </button>
              </div>
            </footer>
          </div>
        </Dialog>
      )}

      {/* Import Error Dialog */}
      {importError && (
        <Dialog label="导入失败" onClose={() => setImportError(null)}>
          <div className="glass-surface relative flex w-full max-w-sm flex-col overflow-hidden rounded-3xl border border-white/[0.1]">
            <header className="shrink-0 px-7 pt-7">
              <h3 className="text-page-title text-white">导入失败</h3>
            </header>
            <div className="overflow-y-auto px-7 py-3">
              <p className="text-sm leading-relaxed text-secondary">{importError}</p>
            </div>
            <footer className="shrink-0 px-7 pb-7 pt-2">
              <button
                type="button"
                onClick={() => setImportError(null)}
                className="min-h-11 w-full rounded-xl border border-white/[0.08] bg-white/[0.08] py-2.5 text-sm font-semibold text-white transition-[background-color,transform] duration-150 hover:bg-white/[0.14] active:scale-[0.96]"
              >
                知道了
              </button>
            </footer>
          </div>
        </Dialog>
      )}
    </div>
  );
}

/** 菜单动作行（头部「更多操作」下拉内）：嵌入式圆角高亮 */
function ActionMenuItem({ icon, label, danger, disabled, onClick }: {
  icon?: React.ReactNode;
  label: string;
  danger?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onClick={onClick}
      className={`flex min-h-11 w-full items-center gap-2.5 rounded-[10px] px-3 py-2 text-left text-sm transition-[background-color,color,transform] duration-120 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-35 ${
        danger
          ? 'text-red-400 hover:bg-danger-muted hover:text-red-300'
          : 'text-white/85 hover:bg-white/[0.08] hover:text-white'
      }`}
    >
      {icon && <span className={`shrink-0 ${danger ? 'text-red-400' : 'text-secondary'}`}>{icon}</span>}
      <span className="min-w-0 flex-1 truncate">{label}</span>
    </button>
  );
}

/** 菜单选项行（筛选下拉内）：嵌入式高亮 + 选中态淡金底与对勾 */
function MenuOption({ icon, label, checked, onClick }: {
  icon?: React.ReactNode;
  label: string;
  checked?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitemradio"
      aria-checked={checked}
      onClick={onClick}
      className={`flex min-h-11 w-full items-center gap-2.5 rounded-[10px] px-3 py-2 text-left text-sm transition-[background-color,color,transform] duration-120 active:scale-[0.98] ${
        checked
          ? 'bg-accent/[0.1] text-white'
          : 'text-white/75 hover:bg-white/[0.08] hover:text-white'
      }`}
    >
      {icon && <span className={`shrink-0 ${checked ? 'text-accent' : 'text-secondary'}`}>{icon}</span>}
      <span className={`min-w-0 flex-1 truncate ${checked ? 'font-semibold text-white' : ''}`}>{label}</span>
      {checked && <Check size={14} strokeWidth={2.5} className="shrink-0 text-accent" />}
    </button>
  );
}

/** 文件夹选项行（移动弹层内） */
function FolderOption({ label, count, active, isNew, onClick }: {
  label: string;
  count?: number;
  active?: boolean;
  isNew?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex min-h-11 w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-left text-sm transition-[background-color,color,transform] duration-150 active:scale-[0.98] ${
        active
          ? 'bg-accent/[0.1] text-white'
          : 'hover:bg-white/[0.08]'
      }`}
    >
      <span className={`flex min-w-0 items-center gap-2 ${isNew ? 'font-medium text-accent' : active ? 'font-semibold text-white' : 'text-white/75'}`}>
        <span className="min-w-0 truncate">{label}</span>
      </span>
      <span className="flex shrink-0 items-center gap-2">
        {count !== undefined && <span className="font-mono text-xs tabular-nums text-secondary">{count}</span>}
        {active && <Check size={14} strokeWidth={2.5} className="text-accent" />}
      </span>
    </button>
  );
}
