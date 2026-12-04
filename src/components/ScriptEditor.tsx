import { useState, type ReactNode } from 'react';
import { ChevronLeft, Folder, Plus, Scissors } from 'lucide-react';
import { Script, SplitMode } from '../types';
import { useDebouncedCallback } from '../hooks/useDebouncedCallback';
import { SegmentedPill } from './SegmentedPill';
import { FilterChip } from './FilterChip';
import { Capsule, CapsuleButton } from './CapsuleButton';

const SPLIT_OPTIONS: { value: SplitMode; label: string }[] = [
  { value: 'paragraph', label: '空行' },
  { value: 'keyword', label: '关键词' },
];

interface Props {
  script: Script;
  notice?: ReactNode;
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
  /** 以编辑器当前内容拆分（不等待防抖落库） */
  onSplit: (content: string) => void;
}

export function ScriptEditor({
  script,
  notice,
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
  // 分组行内联新建输入框
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');

  const commitNewFolder = () => {
    const name = newFolderName.trim();
    setNewFolderOpen(false);
    if (name) onFolderChange(name); // 新文件夹随本稿件落地，派生模型立即成立
  };

  const debouncedSave = useDebouncedCallback((t: string, c: string) => onSave(script.id, t, c), 500);

  const onTitleChange = (v: string) => {
    setTitle(v);
    debouncedSave(v, content);
  };
  const onContentChange = (v: string) => {
    setContent(v);
    debouncedSave(title, v);
  };

  const handleBack = () => {
    onSave(script.id, title, content);
    onBack();
  };

  const splitDisabled =
    splitMode === 'keyword'
      ? !splitKeyword || !content.includes(splitKeyword)
      : !content.includes('\n\n');

  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <main
        className="mx-auto flex w-full max-w-[45rem] flex-1 flex-col pt-[calc(0.75rem+env(safe-area-inset-top))] pb-[calc(1rem+env(safe-area-inset-bottom))]"
        style={{
          paddingLeft: 'calc(1rem + env(safe-area-inset-left))',
          paddingRight: 'calc(1rem + env(safe-area-inset-right))',
        }}
      >
        {/* Title Row: Back + Title Input —— 返回胶囊与播放页同位（顶 12px/左 16px+safe-area） */}
        <div className="flex items-center gap-1">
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
            className="min-w-0 flex-1 border-b border-white/5 bg-transparent py-3 text-page-title text-white placeholder-white/30 transition-colors focus:border-accent focus:outline-none"
          />
        </div>

        {notice && <div className="py-3">{notice}</div>}

        {/* Toolbar: Folder 分组（新建稿件时决定归入哪个文件夹） */}
        <div className="flex items-center gap-2 border-b border-white/5 py-2.5">
          <Folder size={16} className="shrink-0 text-text-muted" />
          <span className="shrink-0 text-sm font-semibold text-white">分组</span>
          <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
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
                  if (e.nativeEvent.isComposing) return; // 中文输入法选字回车不当作提交（此时值尚未合成）
                  if (e.key === 'Enter') commitNewFolder();
                  if (e.key === 'Escape') setNewFolderOpen(false);
                }}
                onBlur={commitNewFolder}
                placeholder="新分组名"
                aria-label="新分组名"
                className="h-11 w-36 shrink-0 rounded-full border border-accent/40 bg-white/5 px-3 text-base text-white placeholder-white/30 focus:outline-none"
              />
            ) : (
              <button
                onClick={() => { setNewFolderName(''); setNewFolderOpen(true); }}
                aria-label="新建分组"
                className="flex h-11 shrink-0 items-center gap-1 rounded-full chip-glass px-3 text-control text-secondary transition-colors hover:text-white"
              >
                <Plus size={11} />新建
              </button>
            )}
          </div>
        </div>

        {/* Keep the keyword field on its own row when the viewport cannot fit all controls. */}
        <div className="border-b border-white/5 py-3">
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
                className="order-3 h-11 w-full min-w-0 basis-full rounded-xl border border-border bg-surface px-3 text-base text-white placeholder-white/30 transition-colors focus:border-accent focus:outline-none sm:order-none sm:flex-1 sm:basis-auto"
              />
            )}
            <button
              onClick={() => onSplit(content)}
              disabled={splitDisabled}
              className="action-primary ml-auto shrink-0 sm:ml-0"
            >
              <Scissors size={15} />
              智能拆分
            </button>
          </div>
        </div>

        {/* Content Textarea */}
        <textarea
          value={content}
          onChange={(e) => onContentChange(e.target.value)}
          placeholder="在此输入或粘贴提词稿件..."
          aria-label="稿件正文"
          className="min-h-80 flex-1 resize-none bg-transparent py-4 text-body text-white placeholder-white/30 focus:outline-none"
        />
      </main>
    </div>
  );
}
