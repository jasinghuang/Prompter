import { useLayoutEffect, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Check, ChevronLeft, ClipboardPaste, Eraser, Folder, Plus, Scissors, X } from 'lucide-react';
import { DEFAULT_SETTINGS, Script, SplitMode } from '../types';
import { countReadableChars } from '../lib/tokens';
import { estimateDurationSeconds } from '../lib/speed';
import { formatTime } from '../lib/format';
import { splitByKeyword, splitByParagraphs } from '../lib/split';
import { cleanScriptContent, segmentScriptContent, type CleanSegment } from '../lib/clean';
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
  selection?: { start: number; end: number } | null;
  onList?: () => void;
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
  'col-start-1 row-start-1 w-full whitespace-pre-wrap break-words border-0 bg-transparent p-0 editor-copy';

function MarkedText({ segments, highlightLength = 0 }: { segments: CleanSegment[]; highlightLength?: number }) {
  let offset = 0;
  return segments.map(({ text, masked }, i) => {
    const prefix = Math.max(0, highlightLength - offset);
    offset += text.length;
    return (
      <span key={i} data-masked={masked || undefined}
        className={masked ? 'text-text-muted line-through decoration-text-muted/85 decoration-[1.5px]' : undefined}>
        {prefix > 0 && <span className="rounded bg-accent-muted font-medium text-accent">{text.slice(0, prefix)}</span>}
        {text.slice(prefix)}
      </span>
    );
  });
}

export function ScriptEditor({
  script,
  notice,
  selection, onList,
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
  const [keepOriginal, setKeepOriginal] = useState(true);
  const [splitPreview, setSplitPreview] = useState(false);
  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [rulesModalOpen, setRulesModalOpen] = useState(false);
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [editorToast, setEditorToast] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const paperRef = useRef<HTMLElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const keywordInputRef = useRef<HTMLInputElement>(null);

  useLayoutEffect(() => {
    const resizeTitle = () => {
      const el = titleRef.current;
      if (!el) return;
      el.style.height = 'auto';
      el.style.height = `${el.scrollHeight}px`;
    };
    resizeTitle();
    window.addEventListener('resize', resizeTitle);
    return () => window.removeEventListener('resize', resizeTitle);
  }, [title]);

  useLayoutEffect(() => {
    const el = textareaRef.current;
    const paper = paperRef.current;
    if (!selection || !el || !paper) return;
    el.focus({ preventScroll: true });
    el.setSelectionRange(selection.start, selection.end);
    // Measure a prefix in the same grid as the textarea, independent of the full draft height.
    const marker = document.createElement('div');
    marker.className = BODY_EDITOR_TYPO;
    marker.style.cssText = 'position:absolute;top:0;visibility:hidden';
    marker.textContent = el.value.slice(0, selection.start) + '|';
    el.parentElement!.appendChild(marker);
    const y = marker.getBoundingClientRect().bottom;
    marker.remove();
    paper.scrollTop += y - paper.getBoundingClientRect().top - paper.clientHeight * 0.4;
  }, [selection]);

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

  // Each new script has its own line starts, which affect prefix-based masking.
  const previewParts = useMemo(() => {
    if (!splitPreview || !content.trim()) return [];
    if (splitDisabled) return [{ segments: maskedInfo.segments, highlightLength: 0 }];
    return splitSegments.map((part) => ({
      segments: segmentScriptContent(part, activeCleanRules).segments,
      highlightLength: splitMode === 'keyword' && part.startsWith(splitKeyword) ? splitKeyword.length : 0,
    }));
  }, [splitPreview, content, splitDisabled, maskedInfo, splitSegments, activeCleanRules, splitMode, splitKeyword]);

  const splitActionLabel = !splitDisabled
    ? `拆成 ${splitCount} 篇`
    : splitMode === 'keyword'
      ? !splitKeyword
        ? '输入拆分词'
        : '未匹配拆分词'
      : '无空行可拆';

  const isBlankDraft = title.trim().length === 0 && content.trim().length === 0;

  return (
    <div className="view-enter editor">
      <header className="appbar">
        <button className="back" onClick={() => { onSave(script.id, title, content); (onList ?? onBack)(); }}>
          <ChevronLeft/>稿件
        </button>
        <div className="meta" role="status" aria-live="polite">
          {isBlankDraft ? <span>新建稿件</span> : <><span>{charCount}字</span><i/><time>约{estimatedDuration}</time></>}
          <span className="save">{saveState === 'saving' ? '保存中…' : '已自动保存'}</span>
        </div>
        <div className="row tools">
          {onCleanRulesChange && <button className="icon" onClick={() => setRulesModalOpen(true)} aria-label="屏蔽词规则">
            <Eraser/>
          </button>}
          <button className="donebtn" onClick={handleBack} title="返回">完成</button>
        </div>
      </header>
      <main className="paper" ref={paperRef}>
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
            className="mt-2 flex-1 editor-copy text-ink"
          >
            <label className="flex min-h-11 items-center gap-2 text-base text-secondary">
              <input type="checkbox" className="size-5 accent-accent" checked={keepOriginal} onChange={(e) => setKeepOriginal(e.target.checked)}/>
              保留原稿
            </label>
            {previewParts.length ? (
              previewParts.map((part, idx) => (
                <div key={idx}>
                  {idx > 0 && (
                    <div data-testid={`split-divider-${idx + 1}`} className="my-5 flex select-none items-center gap-3">
                      <div className="h-px flex-1 border-t border-dashed border-accent/60" />
                      <span className="flex shrink-0 items-center gap-1.5 text-meta font-medium tracking-wide text-accent">
                        <Scissors size={16} aria-hidden="true" />
                        第 {idx + 1} 篇
                      </span>
                      <div className="h-px flex-1 border-t border-dashed border-accent/60" />
                    </div>
                  )}
                  <p className="whitespace-pre-wrap break-words">
                    <MarkedText {...part} />
                  </p>
                </div>
              ))
            ) : (
              <p className="text-text-muted">正文暂无内容，返回输入稿件后再拆分</p>
            )}
          </div>
        ) : (
          <div className="relative mt-2 grid min-h-[55dvh] flex-1 shrink-0">
            {/* Mirror layer stacked in the same grid cell: auto-grows height and renders inline strikethrough for masked spans */}
            <div
              data-testid="editor-masked-overlay"
              aria-hidden="true"
              className={`${BODY_EDITOR_TYPO} pointer-events-none min-h-[55dvh] select-none ${hasMasked ? '' : 'invisible'}`}
            >
              <MarkedText segments={maskedInfo.segments} />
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
                  : 'text-ink'
              }`}
            />
          </div>
        )}
      </main>

      {/* Floating Bottom Dock Area */}
      <div className="editor-dock z-40 mx-auto flex w-[min(calc(100%-1.5rem),27.5rem)] flex-col gap-2.5">
        {/* Transient simple toast */}
        {editorToast && (
          <div
            role="status"
            aria-live="polite"
            className="toast-in-bottom pointer-events-none absolute inset-x-0 bottom-full mx-auto w-fit max-w-full"
          >
            <div className="surface-dock rounded-full border border-ink/[0.1] px-4 py-2 text-meta font-medium text-text-primary">
              {editorToast}
            </div>
          </div>
        )}

        {/* Floating Keyword Pill Input (appears directly above split dock in keyword mode) */}
        {splitPreview && splitMode === 'keyword' && (
          <div className="toast-in-bottom surface-dock flex h-12 items-center gap-2 rounded-full border border-accent/45 pl-4 pr-1">
            <span className="shrink-0 text-base text-text-muted">拆分词</span>
            <input
              ref={keywordInputRef}
              type="text"
              value={splitKeyword}
              onChange={(e) => onSplitKeywordChange(e.target.value)}
              placeholder="输入拆分关键词"
              aria-label="拆分关键词"
              className="h-11 min-w-0 flex-1 border-0 bg-transparent text-base text-ink outline-none focus:outline-none focus-visible:outline-none"
            />
            {splitKeyword && (
              <button
                type="button"
                onClick={() => onSplitKeywordChange('')}
                aria-label="清空拆分词"
                className="flex size-11 shrink-0 items-center justify-center rounded-full text-text-muted transition-colors hover:bg-ink/10 hover:text-ink"
              >
                <X size={22} />
              </button>
            )}
          </div>
        )}

        {splitPreview ? (
          /* Split Preview Dock: × · [空行 | 关键词] · 拆成 N 篇 */
          <nav
            aria-label="拆分工具栏"
            className="split-dock surface-dock flex items-center gap-2 rounded-full border border-ink/[0.1] p-1.5"
          >
            <button
              type="button"
              onClick={() => setSplitPreview(false)}
              aria-label="退出拆分预览"
              title="退出拆分预览"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-secondary transition-[background-color,color,transform] duration-150 hover:bg-ink/[0.08] hover:text-ink active:scale-[0.94]"
            >
              <X size={24} />
            </button>

            <div
              role="group"
              aria-label="拆分方式"
              data-segmented-pill
              className="flex shrink-0 items-center gap-0.5 rounded-full bg-canvas/80 p-0.5"
            >
              {SPLIT_OPTIONS.map(({ value: v, label }) => {
                const active = splitMode === v;
                return (
                  <button
                    key={v}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onSplitModeChange(v)}
                    className={`h-11 min-w-11 whitespace-nowrap rounded-full px-3.5 text-base font-medium transition-[background-color,color,transform] duration-150 active:scale-[0.96] ${
                      active
                        ? 'bg-ink/[0.14] text-ink'
                        : 'text-text-muted hover:bg-ink/[0.06] hover:text-ink'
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
                if (keepOriginal) onSave(script.id, title, content);
                onSplit(content, { keepOriginal });
              }}
              className={`ml-auto flex h-12 min-w-0 items-center justify-center rounded-full px-3 text-base font-semibold transition-[background-color,color,transform] duration-150 ${
                splitDisabled
                  ? 'bg-ink/[0.07] text-text-muted'
                  : 'bg-ink text-canvas hover:bg-ink/90 active:scale-[0.96]'
              }`}
            >
              <span className="truncate">{splitActionLabel}</span>
            </button>
          </nav>
        ) : (
          <nav aria-label="编辑工具栏" className="editbar">
            <button onMouseDown={(e) => e.preventDefault()} onClick={handlePasteButton} className="tool-label">
              <ClipboardPaste/><span>粘贴</span>
            </button>
            <button className="tool-label folder-tool" aria-label="选择分组" title={folder || '未归入文件夹'}
              onClick={() => { setNewFolderOpen(false); setFolderModalOpen(true); }}>
              <Folder/><span>{folder || '未归入文件夹'}</span>
            </button>
            <button className="action-primary" onClick={() => setSplitPreview(true)} aria-label="智能拆分">
              <Scissors/>拆分
            </button>
          </nav>
        )}
      </div>

      {/* Folder Picker Dialog */}
      {folderModalOpen && (
        <Dialog label="选择分组" onClose={() => setFolderModalOpen(false)}>
          <div data-testid="editor-folder-sheet" className="surface-raised relative flex max-h-[72dvh] w-full max-w-sm flex-col overflow-hidden rounded-3xl border border-ink/[0.1]">
            <header className="shrink-0 flex items-center justify-between border-b border-ink/[0.06] px-6 py-4">
              <h3 className="flex items-center gap-2 text-section-title text-ink">
                <Folder size={22} className="text-accent" />
                归入文件夹
              </h3>
              <button
                type="button"
                onClick={() => setFolderModalOpen(false)}
                aria-label="关闭分组选择"
                className="flex size-12 shrink-0 items-center justify-center rounded-full text-text-muted transition-colors hover:bg-ink/10 hover:text-ink"
              >
                <X size={24} />
              </button>
            </header>

            <div className="flex-1 space-y-0.5 overflow-y-auto p-2.5">
              <button
                type="button"
                onClick={() => {
                  onFolderChange(null);
                  setFolderModalOpen(false);
                }}
                className={`flex min-h-11 w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-left text-base transition-colors ${
                  !folder ? 'bg-accent/[0.1] font-semibold text-ink' : 'text-ink/75 hover:bg-ink/[0.08]'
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
                    className={`flex min-h-11 w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-left text-base transition-colors ${
                      active ? 'bg-accent/[0.1] font-semibold text-ink' : 'text-ink/75 hover:bg-ink/[0.08]'
                    }`}
                  >
                    <span className="truncate">{f}</span>
                    {active && <Check size={14} strokeWidth={2.5} className="shrink-0 text-accent" />}
                  </button>
                );
              })}

              <div role="separator" className="mx-2 my-1.5 h-px bg-ink/[0.08]" />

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
                    className="h-12 min-w-0 flex-1 rounded-xl border border-accent/60 bg-canvas px-3 text-base text-ink focus:border-accent focus:outline-none focus-visible:outline-none"
                  />
                  <button
                    type="button"
                    onClick={commitNewFolder}
                    disabled={!newFolderName.trim()}
                    className="action-primary shrink-0 rounded-xl px-4"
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
                  className="flex min-h-11 w-full items-center gap-2 rounded-xl px-3.5 py-2.5 text-left text-base font-medium text-accent transition-colors hover:bg-ink/[0.08]"
                >
                  <Plus size={20} />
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
