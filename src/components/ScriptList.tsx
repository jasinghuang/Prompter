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
  highlightId?: string | null;
  /** 受控过滤器（App 持有，进入播放页返回后仍停留在原文件夹）；不传则组件内部管理 */
  filter?: ScriptFilter;
  onFilterChange?: (f: ScriptFilter) => void;
  onOpen: (id: string, order: string[]) => void;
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

export function ScriptList({ scripts, notice, filmedIds, highlightId, filter: filterProp, onFilterChange, onOpen, onEdit, onDelete, onCreate, onToggleFilmed, onToggleStar, onMoveToFolder, onBatchDelete, onDeleteAll, onExportLibrary, onImportLibrary, onOpenCleanRules, cleanRules = EMPTY_CLEAN_RULES, autoCleanOnPaste = false, hasInstallPrompt = false }: Props) {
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
  const [openMenu, setOpenMenu] = useState<'filter' | 'sort' | 'more' | null>(null);
  const sortButtonRef = useRef<HTMLButtonElement>(null);
  const filterButtonRef = useRef<HTMLButtonElement>(null);
  const moreButtonRef = useRef<HTMLButtonElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const closeMenu = useCallback(() => setOpenMenu(null), []);

  const filterTitle = filter.kind === 'all' ? '全部稿件' : filter.kind === 'starred' ? '星标稿件' : filter.name;

  // Layout coordinates exclude in-flight transforms, so interrupted sorting cannot feed back into itself.
  const cardEls = useRef(new Map<string, HTMLDivElement>());
  const prevRects = useRef(new Map<string, { x: number; y: number }>());
  const prevWidth = useRef(0);

  const summaries = useMemo(() => {
    const map = new Map<string, { count: number; excerpt: string }>();
    const activeMask = autoCleanOnPaste && cleanRules.length > 0;
    for (const s of scripts) {
      const effective = activeMask ? cleanScriptContent(s.content, cleanRules).cleaned : s.content;
      map.set(s.id, { count: sort === 'chars' ? countReadableChars(effective) : 0, excerpt: effective.trim().slice(0, 120).replace(/\s+/g, ' ') });
    }
    return map;
  }, [scripts, autoCleanOnPaste, cleanRules, sort]);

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
    else if (sort === 'chars') list.sort((a, b) => dir * ((summaries.get(a.id)?.count ?? 0) - (summaries.get(b.id)?.count ?? 0)));
    else list.sort((a, b) => dir * (a.createdAt - b.createdAt));
    // 分层：星标（未拍）置顶 → 普通未拍 → 已拍摄沉底（星标+已拍摄同样沉底：拍完优先）。
    const tier = (starred: boolean, filmed: boolean) =>
      list.filter((s) => !!s.starred === starred && filmedIds.has(s.id) === filmed);
    return [...tier(true, false), ...tier(false, false), ...tier(true, true), ...tier(false, true)];
  }, [scripts, sort, asc, summaries, filmedIds]);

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
    onOpen(id, filtered.map((s) => s.id));
  }, [onOpen, filtered]);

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

  const pending = filtered.filter((item) => !filmedIds.has(item.id));
  const filmed = filtered.slice(pending.length);

  return (
    <div className="view-enter library">
      <header className="sticky top-0 z-50 bg-canvas">
        <div className="listhead">
          <div className="row title">
            <img src={import.meta.env.BASE_URL + 'icon.svg'} alt="" width={28} height={28} className="shrink-0 rounded-lg" />
            <h1>{selectMode ? `已选 ${selected.size} 篇` : '我的稿件'}</h1>
            {!selectMode && <small>{String(filtered.length).padStart(2, '0')}</small>}
          </div>
          <div className="row listactions">
            {selectMode ? (
              <button
                type="button"
                onClick={exitSelectMode}
                className="flex h-[var(--action-size)] items-center rounded-full px-4 text-base font-semibold text-ink/80 transition-[background-color,color,scale] duration-150 hover:bg-ink/10 hover:text-ink active:scale-[0.96]"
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
                      className="icon"
                    >
                      <MoreHorizontal />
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
                          <div role="separator" className="mx-2 my-1.5 h-px bg-ink/[0.08]" />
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
                  <Plus strokeWidth={2.2} />新建稿件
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

      <main className={hasInstallPrompt ? 'pb-28' : 'pb-4'}>
        {/* 多选操作栏：长按卡片进入 */}
        {selectMode && (
          <div className="batch-actions toast-in mb-4 flex flex-wrap items-center gap-2 rounded-2xl border border-ink/[0.08] bg-surface px-3 py-2">
            <button
              type="button"
              onClick={selectAllVisible}
              className="flex h-[var(--action-size)] shrink-0 items-center rounded-full border border-ink/[0.08] bg-ink/[0.05] px-4 text-control font-medium text-ink/80 transition-[background-color,color,scale] duration-150 hover:bg-ink/[0.1] hover:text-ink active:scale-[0.96]"
            >
              全选
            </button>
            <div className="ml-auto flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setMovingId(BATCH_MOVE)}
                disabled={selected.size === 0}
                className="flex h-[var(--action-size)] shrink-0 items-center gap-1.5 rounded-full px-3.5 text-control font-medium text-accent transition-[background-color,color,scale] duration-150 hover:bg-accent/15 active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-30"
              >
                <FolderInput size={20} /> 移动到文件夹
              </button>
              <button
                type="button"
                onClick={() => setConfirmBatchDelete(true)}
                disabled={selected.size === 0}
                className="flex h-[var(--action-size)] shrink-0 items-center gap-1.5 rounded-full px-3.5 text-control font-medium text-danger transition-[background-color,color,scale] duration-150 hover:bg-danger-muted hover:text-danger active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-30"
              >
                <Trash2 size={20} /> 删除所选 {selected.size}
              </button>
            </div>
          </div>
        )}

        {!selectMode && scripts.length > 0 && (
          <div className="filterbar">
            <div className="min-w-0 max-w-[65%]">
              <button
                type="button"
                ref={filterButtonRef}
                onClick={() => setOpenMenu((m) => (m === 'filter' ? null : 'filter'))}
                aria-label="筛选"
                title={filterTitle}
                aria-haspopup="menu"
                aria-expanded={openMenu === 'filter'}
                className="max-w-full"
              >
                <span className="truncate text-base font-semibold text-ink">{filterTitle}</span>
                <ChevronDown
                  size={14}
                  className={`shrink-0 text-secondary transition-transform duration-200 ease-[var(--ease-out-expo)] ${openMenu === 'filter' ? 'rotate-180 text-ink' : ''}`}
                />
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
                      <div role="separator" className="mx-2 my-1.5 h-px bg-ink/[0.08]" />
                      <div className="px-3 pb-1 pt-1 text-meta font-medium tracking-wider text-text-muted">文件夹</div>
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

            <button ref={sortButtonRef} aria-haspopup="menu" aria-expanded={openMenu === 'sort'}
              onClick={() => setOpenMenu(openMenu === 'sort' ? null : 'sort')}>
              {SORT_OPTIONS.find((o) => o.value === sort)?.label}
              {asc ? <ArrowUp/> : <ArrowDown/>}
              <span className="sr-only">{asc ? '升序' : '降序'}</span>
            </button>
            {openMenu === 'sort' && <DropdownMenu anchor={sortButtonRef} label="排序方式" align="end" onClose={closeMenu}>
              {SORT_OPTIONS.map(({ value, label }) => (
                <MenuOption key={value} label={label} checked={sort === value}
                  onClick={() => { setSort(value); if (value !== sort) setAsc(false); closeMenu(); }}/>
              ))}
              <hr className="border-border"/>
              {[false, true].map((up) => (
                <MenuOption key={String(up)} label={up ? '升序' : '降序'} checked={asc === up}
                  icon={up ? <ArrowUp size={16}/> : <ArrowDown size={16}/>}
                  onClick={() => { setAsc(up); closeMenu(); }}/>
              ))}
            </DropdownMenu>}
          </div>
        )}

        {filtered.length === 0 ? (
          scripts.length === 0 ? (
            /* true empty — clean studio empty state */
            <div className="flex flex-col items-center justify-center py-24 text-center">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-ink/[0.08] bg-surface">
                <FileText size={26} className="text-ink/25" />
              </div>
              <p className="text-base text-text-muted">暂无稿件</p>
              {onImportLibrary && (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="action-secondary mt-5"
                >
                  <Upload size={20} />导入稿件库
                </button>
              )}
            </div>
          ) : (
            /* folder/starred empty */
            <div className="flex flex-col items-center justify-center py-24 text-center">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-ink/[0.08] bg-surface">
                {filter.kind === 'starred' ? (
                  <Star size={26} className="text-ink/25" />
                ) : (
                  <Folder size={26} className="text-ink/25" />
                )}
              </div>
              <p className="text-base text-text-muted">
                {filter.kind === 'starred' ? '还没有星标稿件' : `「${filterTitle}」中没有稿件`}
              </p>
              <button
                type="button"
                onClick={() => setFilter({ kind: 'all' })}
                className="action-secondary mt-4"
              >
                查看全部
              </button>
            </div>
          )
        ) : (
          <div className="list">
            {[pending, filmed].map((group, i) => group.length > 0 && (
              <section key={i}>
                <h2 className={`groupTitle${i ? ' filmed-group' : ''}`}>{i === 1 && <Check size={18} aria-hidden="true" />}{i ? '已拍摄' : '待拍'}<small>{String(group.length).padStart(2, '0')}</small></h2>
                {group.map((s, index) => (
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
                      serial={index + 1}
                      excerpt={summaries.get(s.id)?.excerpt ?? ''}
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
              </section>
            ))}
          </div>
        )}
      </main>

      {/* Confirm Clear All */}
      {confirmClear && (
        <Dialog label="确认清空全部稿件" onClose={() => setConfirmClear(false)}>
          <div className="glass-surface relative flex w-full max-w-sm flex-col overflow-hidden rounded-3xl border border-ink/[0.1]">
            <header className="shrink-0 px-6 pt-6">
              <h3 className="text-page-title text-ink">确认清空全部稿件？</h3>
            </header>
            <div className="overflow-y-auto px-6 py-3">
              <p className="text-base leading-relaxed text-secondary">将删除全部 {scripts.length} 篇稿件，此操作不可撤销。</p>
            </div>
            <footer className="shrink-0 flex gap-2.5 px-6 pb-6 pt-2">
              <button type="button" onClick={() => setConfirmClear(false)} className="min-h-11 flex-1 rounded-xl border border-ink/[0.08] bg-ink/[0.05] py-2.5 text-base font-semibold text-ink transition-[background-color,scale] duration-150 hover:bg-ink/[0.1] active:scale-[0.96]">取消</button>
              <button type="button" onClick={() => { onDeleteAll?.(); setConfirmClear(false); }} className="min-h-11 flex-1 rounded-xl bg-danger py-2.5 text-base font-semibold text-canvas transition-[background-color,scale] duration-150 hover:bg-accent-bright active:scale-[0.96]">确认清空</button>
            </footer>
          </div>
        </Dialog>
      )}

      {/* Confirm Batch Delete */}
      {confirmBatchDelete && (
        <Dialog label="确认删除所选稿件" onClose={() => setConfirmBatchDelete(false)}>
          <div className="glass-surface relative flex w-full max-w-sm flex-col overflow-hidden rounded-3xl border border-ink/[0.1]">
            <header className="shrink-0 px-6 pt-6">
              <h3 className="text-page-title text-ink">确认删除所选 {selected.size} 篇？</h3>
            </header>
            <div className="overflow-y-auto px-6 py-3">
              <p className="text-base leading-relaxed text-secondary">删除后 5 秒内可通过「撤销删除」整批恢复。</p>
            </div>
            <footer className="shrink-0 flex gap-2.5 px-6 pb-6 pt-2">
              <button type="button" onClick={() => setConfirmBatchDelete(false)} className="min-h-11 flex-1 rounded-xl border border-ink/[0.08] bg-ink/[0.05] py-2.5 text-base font-semibold text-ink transition-[background-color,scale] duration-150 hover:bg-ink/[0.1] active:scale-[0.96]">取消</button>
              <button
                type="button"
                onClick={() => {
                  onBatchDelete?.([...selected]);
                  setConfirmBatchDelete(false);
                  exitSelectMode();
                }}
                className="min-h-11 flex-1 rounded-xl bg-danger py-2.5 text-base font-semibold text-canvas transition-[background-color,scale] duration-150 hover:bg-accent-bright active:scale-[0.96]"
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
          <div data-testid="folder-sheet" className="glass-surface relative flex max-h-[70vh] w-full max-w-sm flex-col overflow-hidden rounded-3xl border border-ink/[0.1]">
            <header className="shrink-0 border-b border-ink/[0.06] px-6 py-4">
              <h3 className="flex items-center gap-2 text-section-title text-ink">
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
              <div role="separator" className="mx-2 my-1.5 h-px bg-ink/[0.08]" />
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
          <div className="glass-surface relative flex w-full max-w-sm flex-col overflow-hidden rounded-3xl border border-ink/[0.1]">
            <header className="shrink-0 px-6 pt-6">
              <h3 className="flex items-center gap-2 text-section-title text-ink">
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
                className="w-full rounded-xl border border-ink/[0.1] bg-canvas/70 px-3.5 py-2.5 text-base text-ink transition-colors focus:border-accent focus:outline-none focus-visible:outline-none"
              />
            </div>
            <footer className="shrink-0 flex gap-2.5 px-6 pb-6 pt-1">
              <button type="button" onClick={() => setCreatingFolder(null)} className="min-h-11 flex-1 rounded-xl border border-ink/[0.08] bg-ink/[0.05] py-2.5 text-base font-semibold text-ink transition-[background-color,scale] duration-150 hover:bg-ink/[0.1] active:scale-[0.96]">取消</button>
              <button
                type="button"
                onClick={handleCreateFolder}
                disabled={!newFolderName.trim()}
                className="min-h-11 flex-1 rounded-xl bg-accent py-2.5 text-base font-semibold text-canvas transition-[background-color,opacity,scale] duration-150 enabled:hover:bg-accent-bright active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-35"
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
          <div className="glass-surface relative flex w-full max-w-sm flex-col overflow-hidden rounded-3xl border border-ink/[0.1]">
            <header className="shrink-0 px-6 pt-6">
              <h3 className="text-page-title text-ink">导入稿件库</h3>
            </header>
            <div className="space-y-1.5 overflow-y-auto px-6 py-3 text-base leading-relaxed text-secondary">
              <p>
                解析到 <span className="font-semibold text-ink">{pendingImport.scripts.length}</span> 篇稿件
                {pendingImport.filmedIds.length > 0 ? `（含 ${pendingImport.filmedIds.length} 篇已拍摄）` : ''}。
              </p>
              {overlapCount > 0 && (
                <p>其中 {overlapCount} 篇与现有稿件 ID 相同，合并导入将更新对应稿件。</p>
              )}
              {pendingImport.skippedCount > 0 && (
                <p className="text-meta text-text-muted">已跳过 {pendingImport.skippedCount} 条格式异常记录。</p>
              )}
            </div>
            <footer className="shrink-0 flex flex-col gap-2 px-6 pb-6 pt-2">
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
                  className="min-h-11 flex-1 rounded-xl border border-ink/[0.08] bg-ink/[0.05] py-2.5 text-base font-semibold text-ink transition-[background-color,scale] duration-150 hover:bg-ink/[0.1] active:scale-[0.96]"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onImportLibrary?.(pendingImport, 'replace');
                    setPendingImport(null);
                  }}
                  className="min-h-11 flex-1 rounded-xl bg-danger-muted py-2.5 text-base font-semibold text-danger transition-[background-color,scale] duration-150 hover:bg-red-500/25 active:scale-[0.96]"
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
          <div className="glass-surface relative flex w-full max-w-sm flex-col overflow-hidden rounded-3xl border border-ink/[0.1]">
            <header className="shrink-0 px-6 pt-6">
              <h3 className="text-page-title text-ink">导入失败</h3>
            </header>
            <div className="overflow-y-auto px-6 py-3">
              <p className="text-base leading-relaxed text-secondary">{importError}</p>
            </div>
            <footer className="shrink-0 px-6 pb-6 pt-2">
              <button
                type="button"
                onClick={() => setImportError(null)}
                className="min-h-11 w-full rounded-xl border border-ink/[0.08] bg-ink/[0.08] py-2.5 text-base font-semibold text-ink transition-[background-color,scale] duration-150 hover:bg-ink/[0.14] active:scale-[0.96]"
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
      className={`flex min-h-11 w-full items-center gap-2.5 rounded-[10px] px-3 py-2 text-left text-control transition-[background-color,color,scale] duration-120 active:scale-[0.96] disabled:pointer-events-none disabled:opacity-35 ${
        danger
          ? 'text-danger hover:bg-danger-muted hover:text-danger'
          : 'text-ink/85 hover:bg-ink/[0.08] hover:text-ink'
      }`}
    >
      {icon && <span className={`shrink-0 ${danger ? 'text-danger' : 'text-secondary'}`}>{icon}</span>}
      <span className="min-w-0 flex-1 truncate">{label}</span>
    </button>
  );
}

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
      className={`flex min-h-11 w-full items-center gap-2.5 rounded-[10px] px-3 py-2 text-left text-control transition-[background-color,color,scale] duration-120 active:scale-[0.96] ${
        checked
          ? 'bg-accent/[0.1] text-ink'
          : 'text-ink/75 hover:bg-ink/[0.08] hover:text-ink'
      }`}
    >
      {icon && <span className={`shrink-0 ${checked ? 'text-accent' : 'text-secondary'}`}>{icon}</span>}
      <span className={`min-w-0 flex-1 truncate ${checked ? 'font-semibold text-ink' : ''}`}>{label}</span>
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
      className={`flex min-h-11 w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-left text-control transition-[background-color,color,scale] duration-150 active:scale-[0.96] ${
        active
          ? 'bg-accent/[0.1] text-ink'
          : 'hover:bg-ink/[0.08]'
      }`}
    >
      <span className={`flex min-w-0 items-center gap-2 ${isNew ? 'font-medium text-accent' : active ? 'font-semibold text-ink' : 'text-ink/75'}`}>
        <span className="min-w-0 truncate">{label}</span>
      </span>
      <span className="flex shrink-0 items-center gap-2">
        {count !== undefined && <span className="font-mono text-meta tabular-nums text-secondary">{count}</span>}
        {active && <Check size={14} strokeWidth={2.5} className="text-accent" />}
      </span>
    </button>
  );
}
