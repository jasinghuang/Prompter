import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Check, ClipboardPaste, Eraser, Folder, Plus, Scissors, X } from 'lucide-react';
import { DEFAULT_SETTINGS, Script, SplitMode } from '../types';
import { countReadableChars } from '../lib/tokens';
import { estimateDurationSeconds } from '../lib/speed';
import { formatTime } from '../lib/format';
import { splitByKeyword, splitByParagraphs } from '../lib/split';
import { cleanScriptContent, segmentScriptContent } from '../lib/clean';
import { useDebouncedCallback } from '../hooks/useDebouncedCallback';
import { Dialog } from './Dialog';
import { CleanRulesDialog } from './CleanRulesDialog';

export interface SplitOptions {
  keepOriginal?: boolean;
}

const SPLIT_OPTIONS: { value: SplitMode; label: string }[] = [
  { value: 'paragraph', label: '空行' },
  { value: 'keyword', label: '关键词' },
];

interface Props {
  script: Script;
  notice?: ReactNode;
  /** 当前滚动语速（字/分），用于实时估算口播时长 */
  speed?: number;
  /** 当前稿件所在文件夹（undefined = 未分组） */
  folder?: string;
  /** 全部文件夹（App 从稿件派生传入） */
  folders: string[];
  /** 选择/新建分组；null = 移出到未分组 */
  onFolderChange: (folder: string | null) => void;
  splitMode: SplitMode;
  onSplitModeChange: (m: SplitMode) => void;
  splitKeyword: string;
  onSplitKeywordChange: (kw: string) => void;
  /** 自动屏蔽/清理规则与开关 */
  cleanRules?: string[];
  autoCleanOnPaste?: boolean;
  onCleanRulesChange?: (rules: string[]) => void;
  onAutoCleanOnPasteChange?: (enabled: boolean) => void;
  onSave: (id: string, title: string, content: string) => void;
  onBack: () => void;
  /** 以编辑器当前内容拆分；options.keepOriginal=true 保留原稿，false 替换原稿 */
  onSplit: (content: string, options?: SplitOptions) => void;
}

const BODY_EDITOR_TYPO =
  'col-start-1 row-start-1 w-full whitespace-pre-wrap break-words border-0 bg-transparent p-0 text-[1.0625rem] leading-[1.85]';

export function ScriptEditor({
  script,
  notice,
  speed = DEFAULT_SETTINGS.scrollSpeed,
  folder,
  folders,
  onFolderChange,
  splitMode,
  onSplitModeChange,
  splitKeyword,
  onSplitKeywordChange,
  cleanRules = DEFAULT_SETTINGS.cleanRules,
  autoCleanOnPaste = DEFAULT_SETTINGS.autoCleanOnPaste,
  onCleanRulesChange,
  onAutoCleanOnPasteChange,
  onSave,
  onBack,
  onSplit,
}: Props) {
  const [title, setTitle] = useState(script.title);
  const [content, setContent] = useState(script.content);
  const [saveState, setSaveState] = useState<'saved' | 'saving'>('saved');
  const [splitPreview, setSplitPreview] = useState(false);
  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [rulesModalOpen, setRulesModalOpen] = useState(false);
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [editorToast, setEditorToast] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const keywordInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const el = titleRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [title, splitPreview]);

  useEffect(() => {
    if (splitPreview && splitMode === 'keyword') {
      requestAnimationFrame(() => keywordInputRef.current?.focus());
    }
  }, [splitPreview, splitMode]);

  useEffect(() => {
    if (!splitPreview || folderModalOpen || rulesModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSplitPreview(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [splitPreview, folderModalOpen, rulesModalOpen]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const showToast = (msg: string) => {
    setEditorToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setEditorToast(null), 2400);
  };

  const commitNewFolder = () => {
    const name = newFolderName.trim();
    setNewFolderOpen(false);
    setNewFolderName('');
    if (name) {
      onFolderChange(name);
      setFolderModalOpen(false);
    }
  };

  const debouncedSave = useDebouncedCallback((t: string, c: string) => {
    onSave(script.id, t, c);
    setSaveState('saved');
  }, 500);

  const onTitleChange = (v: string) => {
    setTitle(v);
    setSaveState('saving');
    debouncedSave(v, content);
  };
  const onContentChange = (v: string) => {
    setContent(v);
    setSaveState('saving');
    debouncedSave(title, v);
  };

  const handleBack = () => {
    onSave(script.id, title, content);
    onBack();
  };

  const activeCleanRules = useMemo(
    () => (autoCleanOnPaste ? cleanRules : []),
    [autoCleanOnPaste, cleanRules]
  );

  const maskedInfo = useMemo(
    () => segmentScriptContent(content, activeCleanRules),
    [content, activeCleanRules]
  );
  const hasMasked = maskedInfo.maskedCount > 0;

  const insertTextAtCursor = (rawText: string, atActiveTextarea: boolean) => {
    const el = textareaRef.current;
    let nextContent: string;
    let nextCaret: number;
    if (el && atActiveTextarea) {
      const start = el.selectionStart ?? content.length;
      const end = el.selectionEnd ?? content.length;
      nextContent = content.slice(0, start) + rawText + content.slice(end);
      nextCaret = start + rawText.length;
    } else {
      nextContent = content ? `${content}\n${rawText}` : rawText;
      nextCaret = nextContent.length;
    }

    onContentChange(nextContent);
    const pastedMasked = segmentScriptContent(rawText, activeCleanRules).maskedCount;
    if (pastedMasked > 0) {
      showToast(`已粘贴 · ${pastedMasked} 处已划线屏蔽`);
    } else {
      showToast(`已粘贴 ${countReadableChars(rawText)} 字`);
    }

    requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(nextCaret, nextCaret);
      }
    });
  };

  const handlePasteButton = async () => {
    try {
      if (!navigator.clipboard?.readText) {
        textareaRef.current?.focus();
        showToast('当前浏览器不支持一键粘贴，请长按正文粘贴');
        return;
      }
      const clipText = await navigator.clipboard.readText();
      if (!clipText) {
        showToast('剪贴板为空');
        return;
      }
      insertTextAtCursor(clipText, document.activeElement === textareaRef.current);
    } catch {
      textareaRef.current?.focus();
      showToast('无法读取剪贴板，请长按正文手动粘贴');
    }
  };

  const spokenContent = useMemo(
    () => (hasMasked ? cleanScriptContent(content, activeCleanRules).cleaned : content),
    [content, activeCleanRules, hasMasked]
  );

  const charCount = useMemo(() => countReadableChars(spokenContent), [spokenContent]);
  const estimatedDuration = useMemo(
    () => formatTime(estimateDurationSeconds(charCount, speed)),
    [charCount, speed]
  );

  const splitSegments = useMemo(() => {
    if (splitMode === 'keyword') {
      if (!splitKeyword) return [];
      return splitByKeyword(content, splitKeyword);
    }
    return splitByParagraphs(content);
  }, [content, splitMode, splitKeyword]);

  const splitCount = splitSegments.length;
  const splitDisabled = splitCount < 2;

  const splitActionLabel = !splitDisabled
    ? `拆成 ${splitCount} 篇`
    : splitMode === 'keyword'
      ? !splitKeyword
        ? '输入拆分词'
        : '未匹配拆分词'
      : '无空行可拆';

  const isBlankDraft = title.trim().length === 0 && content.trim().length === 0;

  return (
    <div className="view-enter flex min-h-[100dvh] flex-col bg-canvas text-text-primary">
      {/* Minimal Top Bar: left subtle status · right rule icon + pill "完成" */}
      <header
        className="sticky top-0 z-30 bg-canvas"
        style={{
          paddingLeft: 'calc(1.25rem + env(safe-area-inset-left))',
          paddingRight: 'calc(1.25rem + env(safe-area-inset-right))',
          paddingTop: 'var(--safe-top-bar)',
          paddingBottom: '0.75rem',
        }}
      >
        <div className="mx-auto flex w-full max-w-[42rem] items-center justify-between gap-2">
          <div role="status" aria-live="polite" className="flex min-w-0 items-center gap-1.5 truncate text-xs text-text-muted">
            {isBlankDraft ? (
              <span>新建稿件</span>
            ) : (
              <>
                <span className="tabular-nums text-secondary">{charCount}字</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums text-accent">约{estimatedDuration}</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            {saveState === 'saving' ? (
              <span className="inline-flex items-center gap-1">
                <span className="playing-pulse h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
                保存中…
              </span>
            ) : (
              <span className="inline-flex items-center gap-1">
                <Check size={12} className="text-green-400" aria-hidden="true" />
                已自动保存
              </span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {onCleanRulesChange && (
              <button
                type="button"
                onClick={() => setRulesModalOpen(true)}
                aria-label="屏蔽词规则"
                title="屏蔽词自动清理规则"
                className="flex h-11 w-11 items-center justify-center rounded-full text-text-muted transition-[background-color,color,transform] duration-150 hover:bg-white/[0.08] hover:text-white active:scale-[0.94]"
              >
                <Eraser size={17} />
              </button>
            )}
            <button
              type="button"
              onClick={handleBack}
              title="返回"
              aria-label="返回"
              className="flex h-11 shrink-0 items-center justify-center rounded-full bg-text-primary px-5 text-sm font-semibold text-canvas transition-[background-color,transform] duration-150 hover:bg-white active:scale-[0.95]"
            >
              完成
            </button>
          </div>
        </div>
      </header>

      {/* Clean Frameless Writing Surface / In-Place Split Preview */}
      <main
        className={`mx-auto flex w-full max-w-[42rem] flex-1 flex-col pt-3 ${
          splitPreview && splitMode === 'keyword'
            ? 'pb-[calc(10.5rem+env(safe-area-inset-bottom))]'
            : 'pb-[calc(6.5rem+env(safe-area-inset-bottom))]'
        }`}
        style={{
          paddingLeft: 'calc(1.25rem + env(safe-area-inset-left))',
          paddingRight: 'calc(1.25rem + env(safe-area-inset-right))',
        }}
      >
        {notice && <div className="mb-4">{notice}</div>}

        <textarea
          ref={titleRef}
          rows={1}
          value={title}
          onChange={(e) => onTitleChange(e.target.value.replace(/\r?\n/g, ''))}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === 'Enter') {
              e.preventDefault();
              textareaRef.current?.focus();
            }
          }}
          placeholder="稿件标题"
          aria-label="稿件标题"
          className="w-full resize-none overflow-hidden border-0 bg-transparent py-1 text-[1.5rem] font-bold leading-snug tracking-[-0.02em] text-text-primary outline-none focus:outline-none focus-visible:outline-none"
        />

        {splitPreview ? (
          <div
            data-testid="inline-split-preview"
            className="mt-4 flex-1 text-[1.0625rem] leading-[1.85] text-white"
          >
            {!splitDisabled ? (
              splitSegments.map((seg, idx) => {
                const highlightKw =
                  splitMode === 'keyword' && splitKeyword && seg.startsWith(splitKeyword);
                return (
                  <div key={idx}>
                    {idx > 0 && (
                      <div
                        data-testid={`split-divider-${idx + 1}`}
                        className="my-5 flex select-none items-center gap-3"
                      >
                        <div className="h-px flex-1 border-t border-dashed border-accent/60" />
                        <span className="flex shrink-0 items-center gap-1.5 text-xs font-medium tracking-wide text-accent">
                          <Scissors size={12} aria-hidden="true" />
                          第 {idx + 1} 篇
                        </span>
                        <div className="h-px flex-1 border-t border-dashed border-accent/60" />
                      </div>
                    )}
                    <p className="whitespace-pre-wrap break-words">
                      {highlightKw ? (
                        <>
                          <span className="rounded bg-accent-muted px-1 py-0.5 font-medium text-accent">
                            {splitKeyword}
                          </span>
                          {seg.slice(splitKeyword.length)}
                        </>
                      ) : (
                        seg
                      )}
                    </p>
                  </div>
                );
              })
            ) : content.trim() ? (
              <p className="whitespace-pre-wrap break-words text-white/85">{content}</p>
            ) : (
              <p className="text-text-muted">正文暂无内容，返回输入稿件后再拆分</p>
            )}
          </div>
        ) : (
          <div className="relative mt-4 grid min-h-[55dvh] flex-1">
            {/* Mirror layer stacked in the same grid cell: auto-grows height and renders inline strikethrough for masked spans */}
            <div
              data-testid="editor-masked-overlay"
              aria-hidden="true"
              className={`${BODY_EDITOR_TYPO} pointer-events-none min-h-[55dvh] select-none ${hasMasked ? '' : 'invisible'}`}
            >
              {maskedInfo.segments.map((seg, idx) =>
                seg.masked ? (
                  <span
                    key={idx}
                    data-masked="true"
                    className="text-text-muted/55 line-through decoration-text-muted/85 decoration-[1.5px]"
                  >
                    {seg.text}
                  </span>
                ) : (
                  <span key={idx} className="text-white">
                    {seg.text}
                  </span>
                )
              )}
              {content.endsWith('\n') ? '\u200b' : null}
            </div>
            <textarea
              ref={textareaRef}
              value={content}
              onChange={(e) => onContentChange(e.target.value)}
              placeholder="在此输入或粘贴提词稿件..."
              aria-label="稿件正文"
              className={`${BODY_EDITOR_TYPO} h-full min-h-[55dvh] resize-none overflow-hidden outline-none focus:outline-none focus-visible:outline-none ${
                hasMasked
                  ? 'text-transparent caret-accent selection:bg-accent/30 selection:text-transparent'
                  : 'text-white'
              }`}
            />
          </div>
        )}
      </main>

      {/* Floating Bottom Dock Area */}
      <div className="fixed inset-x-0 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-40 mx-auto flex w-[min(calc(100vw-1.5rem),27.5rem)] flex-col gap-2.5">
        {/* Transient simple toast */}
        {editorToast && (
          <div
            role="status"
            aria-live="polite"
            className="toast-in-bottom pointer-events-none mx-auto w-fit max-w-full"
          >
            <div className="surface-dock rounded-full border border-white/[0.1] px-4 py-2 text-xs font-medium text-text-primary">
              {editorToast}
            </div>
          </div>
        )}

        {/* Floating Keyword Pill Input (appears directly above split dock in keyword mode) */}
        {splitPreview && splitMode === 'keyword' && (
          <div className="toast-in-bottom surface-dock flex h-12 items-center gap-3 rounded-full border border-accent/45 px-4">
            <span className="shrink-0 text-sm text-text-muted">拆分词</span>
            <input
              ref={keywordInputRef}
              type="text"
              value={splitKeyword}
              onChange={(e) => onSplitKeywordChange(e.target.value)}
              placeholder="输入拆分关键词"
              aria-label="拆分关键词"
              className="min-w-0 flex-1 border-0 bg-transparent text-base text-white outline-none focus:outline-none focus-visible:outline-none"
            />
            {splitKeyword && (
              <button
                type="button"
                onClick={() => onSplitKeywordChange('')}
                aria-label="清空拆分词"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-text-muted transition-colors hover:bg-white/10 hover:text-white"
              >
                <X size={14} />
              </button>
            )}
          </div>
        )}

        {splitPreview ? (
          /* Split Preview Dock: × · [空行 | 关键词] · 拆成 N 篇 */
          <nav
            aria-label="拆分工具栏"
            className="surface-dock flex items-center gap-2 rounded-full border border-white/[0.1] p-1.5"
          >
            <button
              type="button"
              onClick={() => setSplitPreview(false)}
              aria-label="退出拆分预览"
              title="退出拆分预览"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-secondary transition-[background-color,color,transform] duration-150 hover:bg-white/[0.08] hover:text-white active:scale-[0.94]"
            >
              <X size={18} />
            </button>

            <div
              role="group"
              aria-label="拆分方式"
              data-segmented-pill
              className="flex shrink-0 items-center gap-0.5 rounded-full bg-canvas/80 p-1"
            >
              {SPLIT_OPTIONS.map(({ value: v, label }) => {
                const active = splitMode === v;
                return (
                  <button
                    key={v}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onSplitModeChange(v)}
                    className={`h-9 whitespace-nowrap rounded-full px-3.5 text-sm font-medium transition-[background-color,color,transform] duration-150 active:scale-[0.96] ${
                      active
                        ? 'bg-white/[0.14] text-white'
                        : 'text-text-muted hover:text-secondary'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              disabled={splitDisabled}
              onClick={() => {
                setSplitPreview(false);
                onSplit(content, { keepOriginal: false });
              }}
              className={`ml-auto flex h-11 min-w-0 shrink-0 items-center justify-center rounded-full px-4 text-sm font-semibold transition-[background-color,color,transform] duration-150 ${
                splitDisabled
                  ? 'bg-white/[0.07] text-text-muted'
                  : 'bg-accent text-canvas hover:bg-accent-bright active:scale-[0.96]'
              }`}
            >
              <span className="truncate">{splitActionLabel}</span>
            </button>
          </nav>
        ) : (
          /* Default Edit Dock: 粘贴 · 文件夹 · ✂ 拆分 */
          <nav
            aria-label="编辑工具栏"
            className="surface-dock flex items-center gap-1 rounded-full border border-white/[0.1] p-1.5"
          >
            <button
              type="button"
              onClick={handlePasteButton}
              className="flex h-11 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium text-secondary transition-[background-color,color,transform] duration-150 hover:bg-white/[0.08] hover:text-text-primary active:scale-[0.95]"
            >
              <ClipboardPaste size={16} aria-hidden="true" />
              <span>粘贴</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setNewFolderOpen(false);
                setFolderModalOpen(true);
              }}
              aria-label="选择分组"
              title={folder || '未归入文件夹'}
              className="flex h-11 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-full px-3 text-sm font-medium text-secondary transition-[background-color,color,transform] duration-150 hover:bg-white/[0.08] hover:text-text-primary active:scale-[0.96]"
            >
              <Folder size={15} className={`shrink-0 ${folder ? 'text-accent' : 'text-text-muted'}`} aria-hidden="true" />
              <span className={`truncate ${folder ? 'text-text-primary' : ''}`}>
                {folder || '未归入文件夹'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setSplitPreview(true)}
              aria-label="智能拆分"
              className="flex h-11 shrink-0 items-center gap-1.5 rounded-full border border-white/[0.09] bg-raised px-4 text-sm font-semibold text-text-primary transition-[background-color,border-color,transform] duration-150 hover:border-accent/40 hover:bg-white/[0.1] active:scale-[0.95]"
            >
              <Scissors size={15} className="text-accent" aria-hidden="true" />
              <span>拆分</span>
            </button>
          </nav>
        )}
      </div>

      {/* Folder Picker Dialog */}
      {folderModalOpen && (
        <Dialog label="选择分组" onClose={() => setFolderModalOpen(false)}>
          <div data-testid="editor-folder-sheet" className="surface-raised relative flex max-h-[72dvh] w-full max-w-sm flex-col overflow-hidden rounded-3xl border border-white/[0.1]">
            <header className="shrink-0 flex items-center justify-between border-b border-white/[0.06] px-6 py-4">
              <h3 className="flex items-center gap-2 text-section-title text-white">
                <Folder size={16} className="text-accent" />
                归入文件夹
              </h3>
              <button
                type="button"
                onClick={() => setFolderModalOpen(false)}
                aria-label="关闭分组选择"
                className="flex h-10 w-10 items-center justify-center rounded-full text-text-muted transition-colors hover:bg-white/10 hover:text-white"
              >
                <X size={18} />
              </button>
            </header>

            <div className="flex-1 space-y-0.5 overflow-y-auto p-2.5">
              <button
                type="button"
                onClick={() => {
                  onFolderChange(null);
                  setFolderModalOpen(false);
                }}
                className={`flex min-h-11 w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-left text-sm transition-colors ${
                  !folder ? 'bg-accent/[0.1] font-semibold text-white' : 'text-white/75 hover:bg-white/[0.08]'
                }`}
              >
                <span>未分组</span>
                {!folder && <Check size={14} strokeWidth={2.5} className="text-accent" />}
              </button>

              {folders.map((f) => {
                const active = folder === f;
                return (
                  <button
                    key={f}
                    type="button"
                    onClick={() => {
                      onFolderChange(f);
                      setFolderModalOpen(false);
                    }}
                    className={`flex min-h-11 w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-left text-sm transition-colors ${
                      active ? 'bg-accent/[0.1] font-semibold text-white' : 'text-white/75 hover:bg-white/[0.08]'
                    }`}
                  >
                    <span className="truncate">{f}</span>
                    {active && <Check size={14} strokeWidth={2.5} className="shrink-0 text-accent" />}
                  </button>
                );
              })}

              <div role="separator" className="mx-2 my-1.5 h-px bg-white/[0.08]" />

              {newFolderOpen ? (
                <div className="flex items-center gap-2 px-1.5 py-1">
                  <input
                    autoFocus
                    value={newFolderName}
                    onChange={(e) => setNewFolderName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.nativeEvent.isComposing) return;
                      if (e.key === 'Enter') commitNewFolder();
                      if (e.key === 'Escape') setNewFolderOpen(false);
                    }}
                    placeholder="新分组名"
                    aria-label="新分组名"
                    className="h-11 min-w-0 flex-1 rounded-xl border border-accent/60 bg-canvas px-3 text-sm text-white focus:border-accent focus:outline-none focus-visible:outline-none"
                  />
                  <button
                    type="button"
                    onClick={commitNewFolder}
                    disabled={!newFolderName.trim()}
                    className="action-primary h-11 shrink-0 rounded-xl px-4 text-xs"
                  >
                    确定
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setNewFolderName('');
                    setNewFolderOpen(true);
                  }}
                  aria-label="新建分组"
                  className="flex min-h-11 w-full items-center gap-2 rounded-xl px-3.5 py-2.5 text-left text-sm font-medium text-accent transition-colors hover:bg-white/[0.08]"
                >
                  <Plus size={15} />
                  <span>新建分组…</span>
                </button>
              )}
            </div>
          </div>
        </Dialog>
      )}

      {/* Clean Rules Dialog */}
      {onCleanRulesChange && (
        <CleanRulesDialog
          open={rulesModalOpen}
          rules={cleanRules}
          autoCleanOnPaste={autoCleanOnPaste}
          onChangeRules={onCleanRulesChange}
          onChangeAutoClean={(v) => onAutoCleanOnPasteChange?.(v)}
          onClose={() => setRulesModalOpen(false)}
        />
      )}
    </div>
  );
}
