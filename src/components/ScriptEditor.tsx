import { useMemo, useState, type ReactNode } from 'react';
import { Check, ChevronLeft, Folder, Plus, Scissors } from 'lucide-react';
import { DEFAULT_SETTINGS, Script, SplitMode } from '../types';
import { countReadableChars } from '../lib/tokens';
import { estimateDurationSeconds } from '../lib/speed';
import { formatTime } from '../lib/format';
import { splitByKeyword, splitByParagraphs } from '../lib/split';
import { useDebouncedCallback } from '../hooks/useDebouncedCallback';
import { SegmentedPill } from './SegmentedPill';
import { FilterChip } from './FilterChip';
import { Capsule, CapsuleButton } from './CapsuleButton';
import { Dialog } from './Dialog';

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
  onSave: (id: string, title: string, content: string) => void;
  onBack: () => void;
  /** 以编辑器当前内容拆分；options.keepOriginal=true 保留原稿，false 替换原稿 */
  onSplit: (content: string, options?: SplitOptions) => void;
}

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
  onSave,
  onBack,
  onSplit,
}: Props) {
  const [title, setTitle] = useState(script.title);
  const [content, setContent] = useState(script.content);
  const [saveState, setSaveState] = useState<'saved' | 'saving'>('saved');
  const [confirmSplitOpen, setConfirmSplitOpen] = useState(false);
  // 分组行内联新建输入框
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');

  const commitNewFolder = () => {
    const name = newFolderName.trim();
    setNewFolderOpen(false);
    if (name) onFolderChange(name);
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

  const charCount = useMemo(() => countReadableChars(content), [content]);
  const estimatedDuration = useMemo(
    () => formatTime(estimateDurationSeconds(charCount, speed)),
    [charCount, speed]
  );

  const splitCount = useMemo(() => {
    if (splitMode === 'keyword') {
      if (!splitKeyword) return 0;
      return splitByKeyword(content, splitKeyword).length;
    }
    return splitByParagraphs(content).length;
  }, [content, splitMode, splitKeyword]);

  const splitDisabled = splitCount < 2;
  const splitDisabledHint =
    splitMode === 'keyword'
      ? !splitKeyword
        ? '输入拆分关键词后可按关键词切分多篇'
        : '正文中未包含该关键词，暂不可拆分'
      : '正文中用空行分段后可拆分为多篇';

  return (
    <div className="view-enter flex min-h-screen flex-col bg-canvas">
      <main
        className="mx-auto flex w-full max-w-[45rem] flex-1 flex-col pt-[var(--safe-top-bar)] pb-[calc(1rem+env(safe-area-inset-bottom))]"
        style={{
          paddingLeft: 'calc(1rem + env(safe-area-inset-left))',
          paddingRight: 'calc(1rem + env(safe-area-inset-right))',
        }}
      >
        {/* Title Row: Back + Title Input */}
        <div className="flex items-center gap-2.5">
          <div className="shrink-0">
            <Capsule>
              <CapsuleButton label="返回" onClick={handleBack}>
                <ChevronLeft size={18} />
              </CapsuleButton>
            </Capsule>
          </div>
          <input
            value={title}
            onChange={(e) => onTitleChange(e.target.value)}
            placeholder="稿件标题"
            aria-label="稿件标题"
            className="min-w-0 flex-1 border-b border-white/[0.1] bg-transparent py-3 text-page-title tracking-[-0.015em] text-white transition-colors duration-200 focus:border-accent focus:outline-none focus-visible:outline-none"
          />
        </div>

        {/* 实时字数、口播预估时长与自动保存状态 */}
        <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] py-2.5 text-meta">
          <div className="flex items-center gap-1.5 text-secondary">
            <span className="tabular-nums">{charCount}字</span>
            <span aria-hidden="true" className="text-text-muted">·</span>
            <span className="font-mono tabular-nums text-accent">约{estimatedDuration}</span>
          </div>
          <span role="status" aria-live="polite" className="flex items-center gap-1.5 text-text-muted">
            {saveState === 'saving' ? (
              <>
                <span className="h-1.5 w-1.5 rounded-full bg-accent playing-pulse" aria-hidden="true" />
                保存中…
              </>
            ) : (
              <>
                <Check size={12} className="text-green-400" />
                已自动保存
              </>
            )}
          </span>
        </div>

        {notice && <div className="py-3">{notice}</div>}

        {/* Toolbar: Folder 分组 */}
        <div className="flex items-center gap-2.5 border-b border-white/[0.06] py-2.5">
          <Folder size={15} className="shrink-0 text-text-muted" />
          <span className="shrink-0 text-sm font-semibold text-white">分组</span>
          <div className="relative min-w-0 flex-1">
            <div className="flex items-center gap-1.5 overflow-x-auto py-0.5 pr-6 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <FilterChip active={!folder} onClick={() => onFolderChange(null)}>未分组</FilterChip>
              {folders.map((f) => (
                <FilterChip key={f} active={folder === f} onClick={() => onFolderChange(f)}>{f}</FilterChip>
              ))}
              {newFolderOpen ? (
                <input
                  autoFocus
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing) return;
                    if (e.key === 'Enter') commitNewFolder();
                    if (e.key === 'Escape') setNewFolderOpen(false);
                  }}
                  onBlur={commitNewFolder}
                  placeholder="新分组名"
                  aria-label="新分组名"
                  className="h-11 w-36 shrink-0 rounded-full border border-accent/60 bg-surface px-3.5 text-base text-white shadow-[0_0_0_2px_rgba(212,164,50,0.18)] transition-colors focus:border-accent focus:outline-none focus-visible:outline-none"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => { setNewFolderName(''); setNewFolderOpen(true); }}
                  aria-label="新建分组"
                  className="surface-chip chip-glass flex h-11 shrink-0 items-center gap-1 rounded-full border border-dashed border-white/[0.14] px-3.5 text-control text-secondary transition-[background-color,border-color,color,transform] duration-150 hover:border-white/25 hover:bg-white/[0.1] hover:text-white active:scale-[0.95]"
                >
                  <Plus size={12} />新建
                </button>
              )}
            </div>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 right-0 w-7 bg-gradient-to-l from-canvas to-transparent"
            />
          </div>
        </div>

        {/* 拆分工具栏 */}
        <div className="border-b border-white/[0.06] py-3">
          <div className="flex flex-wrap items-center gap-2">
            <SegmentedPill
              value={splitMode}
              options={SPLIT_OPTIONS}
              onSelect={onSplitModeChange}
              className="shrink-0"
            />
            {splitMode === 'keyword' && (
              <input
                type="text"
                value={splitKeyword}
                onChange={(e) => onSplitKeywordChange(e.target.value)}
                placeholder="输入拆分关键词"
                aria-label="拆分关键词"
                className="order-3 h-11 w-full min-w-0 basis-full rounded-xl border border-white/[0.1] bg-surface px-3.5 text-base text-white transition-colors focus:border-accent focus:outline-none focus-visible:outline-none sm:order-none sm:flex-1 sm:basis-auto"
              />
            )}
            <button
              type="button"
              onClick={() => setConfirmSplitOpen(true)}
              disabled={splitDisabled}
              className="action-secondary ml-auto shrink-0 sm:ml-0"
            >
              <Scissors size={15} />
              {splitDisabled ? '智能拆分' : `智能拆分（${splitCount}篇）`}
            </button>
          </div>
          {splitDisabled && (
            <p className="mt-1.5 text-meta text-text-muted">{splitDisabledHint}</p>
          )}
        </div>

        {/* Content Textarea */}
        <textarea
          value={content}
          onChange={(e) => onContentChange(e.target.value)}
          placeholder="在此输入或粘贴提词稿件..."
          aria-label="稿件正文"
          className="min-h-80 flex-1 resize-none rounded-xl bg-transparent py-5 text-body leading-relaxed text-white focus:outline-none focus-visible:outline-none"
        />
      </main>

      {/* 拆分确认弹窗 */}
      {confirmSplitOpen && (
        <Dialog label="确认智能拆分" onClose={() => setConfirmSplitOpen(false)}>
          <div className="surface-raised glass-surface relative flex w-full max-w-sm flex-col overflow-hidden rounded-3xl border border-white/[0.1]">
            <header className="shrink-0 px-7 pt-7">
              <h3 className="text-page-title text-white">拆分为 {splitCount} 篇稿件？</h3>
            </header>
            <div className="overflow-y-auto px-7 py-3 text-sm leading-relaxed text-secondary">
              拆分出的新稿件将自动继承当前分组{folder ? `「${folder}」` : ''}。请选择是否保留原稿：
            </div>
            <footer className="shrink-0 flex flex-col gap-2 px-7 pb-7 pt-2">
              <button
                type="button"
                onClick={() => {
                  setConfirmSplitOpen(false);
                  onSplit(content, { keepOriginal: true });
                }}
                className="action-primary w-full rounded-xl"
              >
                拆分并保留原稿
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmSplitOpen(false)}
                  className="min-h-11 flex-1 rounded-xl border border-white/[0.08] bg-white/[0.05] py-2.5 text-sm font-semibold text-white transition-[background-color,transform] duration-150 hover:bg-white/[0.1] active:scale-[0.96]"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmSplitOpen(false);
                    onSplit(content, { keepOriginal: false });
                  }}
                  className="min-h-11 flex-1 rounded-xl bg-danger-muted py-2.5 text-sm font-semibold text-red-400 transition-[background-color,transform] duration-150 hover:bg-red-500/25 active:scale-[0.96]"
                >
                  拆分并替换原稿
                </button>
              </div>
            </footer>
          </div>
        </Dialog>
      )}
    </div>
  );
}
