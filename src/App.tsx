import { useState, useLayoutEffect, useEffect, useRef, useMemo } from 'react';
import { Undo2 } from 'lucide-react';

import { ScriptList, type LibraryImportMode } from './components/ScriptList';
import { StorageNotice } from './components/StorageNotice';
import { ScriptEditor, type SplitOptions } from './components/ScriptEditor';
import { Teleprompter } from './components/Teleprompter';
import { AddToHomeScreenPrompt } from './components/AddToHomeScreenPrompt';
import { useScripts } from './store/useScripts';
import { useSettings } from './store/useSettings';
import { useFilmed } from './store/useFilmed';
import { Script, ScriptFilter } from './types';
import { splitByParagraphs, splitByKeyword } from './lib/split';
import { cueSelection } from './lib/cues';
import { cleanScriptContent } from './lib/clean';
import { resolveIndexAfterEdit } from './lib/editResolve';
import { downloadLibrary, type ParsedLibrary } from './lib/library';
import { CleanRulesDialog } from './components/CleanRulesDialog';

type View = 'list' | 'prompter' | 'editor';

const POS_KEY = 'prompter_pos_';

/** 撤销删除的快照与展示时长（支持单篇与整批，5.5 秒充足反悔窗口） */
export const UNDO_WINDOW_MS = 5500;
interface DeletedSnapshot {
  script: Script;
  index: number;
  wasFilmed: boolean;
}
interface UndoableDelete {
  items: DeletedSnapshot[];
}

function loadPosition(id: string): number {
  try {
    const v = localStorage.getItem(POS_KEY + id);
    const index = v === null ? 0 : Number(v);
    return Number.isSafeInteger(index) && index >= 0 ? index : 0;
  } catch { return 0; }
}

function savePosition(id: string, index: number) {
  try { localStorage.setItem(POS_KEY + id, String(index)); } catch { /* quota exceeded */ }
}

export default function App() {
  const { scripts, addScript, updateScript, deleteScript, restoreScript, toggleStar, moveToFolder, clearAll, replaceScripts, mergeImportedScripts, importScript, persistence: scriptsPersistence } = useScripts();
  const { settings, updateSettings, persistence: settingsPersistence } = useSettings();
  const { filmedIds, markFilmed, toggleFilmed, clearStale, replaceFilmed, applyImportedFilmed, persistence: filmedPersistence } = useFilmed();

  useLayoutEffect(() => {
    document.documentElement.classList.toggle('night', settings.dark);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', settings.dark ? '#191b1a' : '#f0f0ea');
  }, [settings.dark]);

  const [editorSelection, setEditorSelection] = useState<ReturnType<typeof cueSelection> | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const orderRef = useRef<string[]>([]);
  const [view, setView] = useState<View>('list');
  const [activeId, setActiveId] = useState<string | null>(null);
  // 最近打开的稿件：返回列表时其卡片保持高亮，一眼找回位置（会话级）
  const [lastOpenedId, setLastOpenedId] = useState<string | null>(null);
  // 列表过滤器提升到 App：进播放页返回后仍停留在原文件夹（会话级）
  const [listFilter, setListFilter] = useState<ScriptFilter>({ kind: 'all' });
  // 提词器当前阅读位置（受控，退出播放时保存）
  const [prompterIndex, setPrompterIndex] = useState(0);
  // 删除撤销：快照 + 5.5 秒展示窗口
  const [undoable, setUndoable] = useState<UndoableDelete | null>(null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 导出/导入/拆分成功轻提示（2.5 秒自动消失）
  const [statusToast, setStatusToast] = useState<string | null>(null);
  const statusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 底部 PWA 安装提示是否可见（联动列表预留底距）
  const [installPromptVisible, setInstallPromptVisible] = useState(false);
  // 列表页打开屏蔽词规则弹层
  const [showCleanRules, setShowCleanRules] = useState(false);

  const storageItems = [
    { label: '稿件', ...scriptsPersistence },
    { label: '设置', ...settingsPersistence },
    { label: '已拍摄标记', ...filmedPersistence },
  ];
  const hasUnsavedChanges = storageItems.some((item) => item.saveError !== null);
  const notice = storageItems.some((item) => item.readIssue || item.saveError) ? <StorageNotice items={storageItems} /> : null;

  const active = scripts.find((s) => s.id === activeId) ?? null;

  // 全部文件夹（由稿件派生，供编辑页分组选择）
  const folders = useMemo(
    () => [...new Set(scripts.map((s) => s.folder).filter((f): f is string => !!f))].sort((a, b) => a.localeCompare(b, 'zh')),
    [scripts]
  );

  useEffect(() => {
    return () => {
      if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
      if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
    };
  }, []);

  const showStatus = (message: string) => {
    setStatusToast(message);
    if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
    statusTimerRef.current = setTimeout(() => setStatusToast(null), 2500);
  };

  const handleExportLibrary = () => {
    if (scripts.length === 0) return;
    downloadLibrary(scripts, filmedIds);
    showStatus(`已导出 ${scripts.length} 篇稿件`);
  };

  const handleImportLibrary = (data: ParsedLibrary, mode: LibraryImportMode) => {
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    setUndoable(null);
    if (mode === 'replace') {
      replaceScripts(data.scripts);
      replaceFilmed(data.filmedIds);
      showStatus(`已导入 ${data.scripts.length} 篇稿件`);
    } else {
      mergeImportedScripts(data.scripts);
      applyImportedFilmed(data.filmedIds, data.scripts.map((s) => s.id));
      showStatus(`已合并导入 ${data.scripts.length} 篇稿件`);
    }
  };

  const handleDeleteScripts = (ids: string[]) => {
    const items: DeletedSnapshot[] = [];
    for (const id of ids) {
      const index = scripts.findIndex((s) => s.id === id);
      if (index === -1) continue;
      items.push({ script: scripts[index], index, wasFilmed: filmedIds.has(id) });
    }
    if (!items.length) return;
    ids.forEach((id) => deleteScript(id));
    setUndoable({ items });
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    undoTimerRef.current = setTimeout(() => setUndoable(null), UNDO_WINDOW_MS);
  };

  const handleUndoDelete = () => {
    if (!undoable) return;
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    // 按原索引升序回插，逐一还原到删除前的位置
    const ordered = [...undoable.items].sort((a, b) => a.index - b.index);
    for (const item of ordered) {
      restoreScript(item.script, item.index);
      if (item.wasFilmed) markFilmed(item.script.id); // clearStale 会清掉已删稿的标记，撤销时补回
    }
    setUndoable(null);
  };

  // 清理已删除稿件的 filmed 残留 id
  useEffect(() => {
    // Script persistence runs first; failed deletions must not remove markers from the existing archive.
    if (!scriptsPersistence.readIssue && scriptsPersistence.isSaved()) clearStale(scripts.map((s) => s.id));
  }, [scripts, clearStale, scriptsPersistence.readIssue, scriptsPersistence.saveError, scriptsPersistence.isSaved]);

  // 编辑/提词中防误退出（桌面端有效，移动端受限）
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (view !== 'list' || hasUnsavedChanges) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [view, hasUnsavedChanges]);

  const rules = settings.autoCleanOnPaste ? settings.cleanRules : [];
  const spoken = (content: string) => cleanScriptContent(content, rules).cleaned;
  const openPrompter = (id: string, order?: string[]) => {
    if (order) orderRef.current = order;
    setElapsed(0);
    setActiveId(id);
    setLastOpenedId(id);
    const content = scripts.find((script) => script.id === id)?.content ?? '';
    const lastIndex = Math.max(0, Array.from(spoken(content)).length - 1);
    setPrompterIndex(Math.min(loadPosition(id), lastIndex));
    setView('prompter');
  };

  const handleCreate = () => {
    setEditorSelection(null);
    const id = addScript();
    setActiveId(id);
    setView('editor');
  };

  const handleSplit = (content: string, options?: SplitOptions) => {
    if (!active) return;
    const segments =
      settings.splitMode === 'keyword' && settings.splitKeyword
        ? splitByKeyword(content, settings.splitKeyword)
        : splitByParagraphs(content);
    if (segments.length < 2) return;
    for (const seg of segments) {
      const lines = seg.split('\n');
      const title = lines[0].trim();
      importScript(title, seg, active.folder); // 拆分产物继承父稿件分组
    }
    if (options?.keepOriginal === false) {
      deleteScript(active.id);
    }
    setView('list');
    showStatus(`已拆分为 ${segments.length} 篇稿件`);
  };

  if (view === 'prompter' && active) {
    return (
      <>
        <Teleprompter
          key={active.id}
          initialSeconds={elapsed}
          onEdit={(index, seconds) => {
            setElapsed(seconds);
            savePosition(active.id, index);
            setEditorSelection(cueSelection(active.content, rules, index));
            setView('editor');
          }}
          onNext={() => {
            markFilmed(active.id);
            savePosition(active.id, 0);
            const order = orderRef.current;
            const i = order.indexOf(active.id);
            const byId = new Map(scripts.map((s) => [s.id, s]));
            const next = [...order.slice(i + 1), ...order.slice(0, i)].find((id) =>
              !filmedIds.has(id) && spoken(byId.get(id)?.content ?? '').trim());
            if (next) openPrompter(next);
            else { setView('list'); showStatus('本组已拍完'); }
          }}
          notice={notice}
          script={active}
          settings={settings}
          index={prompterIndex}
          onIndexChange={(i) => { setPrompterIndex(i); savePosition(active.id, i); }}
          onChangeSettings={updateSettings}
          onBack={() => setView('list')}
          isFilmed={filmedIds.has(active.id)}
          onToggleFilmed={() => toggleFilmed(active.id)}
        />
      </>
    );
  }

  if (view === 'editor' && active) {
    return (
      <ScriptEditor
        selection={editorSelection}
        onList={() => setView('list')}
        notice={notice}
        script={active}
        speed={settings.scrollSpeed}
        folder={active.folder}
        folders={folders}
        onFolderChange={(f) => moveToFolder(active.id, f)}
        splitMode={settings.splitMode}
        onSplitModeChange={(m) => updateSettings({ splitMode: m })}
        splitKeyword={settings.splitKeyword}
        onSplitKeywordChange={(kw) => updateSettings({ splitKeyword: kw })}
        cleanRules={settings.cleanRules}
        autoCleanOnPaste={settings.autoCleanOnPaste}
        onCleanRulesChange={(cleanRules) => updateSettings({ cleanRules })}
        onAutoCleanOnPasteChange={(autoCleanOnPaste) => updateSettings({ autoCleanOnPaste })}
        onSave={(id, title, content) => {
          const prev = scripts.find((s) => s.id === id)?.content ?? '';
          const prevPos = loadPosition(id);
          if (prevPos > 0 && prev !== content) {
            const before = spoken(prev);
            const after = spoken(content);
            // Replacing a wrapped cue may change its first line before the current line.
            const resume = resolveIndexAfterEdit(before, after, prevPos)
              || resolveIndexAfterEdit(before, after, editorSelection?.cueIndex ?? 0);
            savePosition(id, resume);
          }
          if (prev !== content || title !== active.title) updateScript(id, title, content);
        }}
        onBack={() => {
          if (editorSelection) {
            setPrompterIndex(loadPosition(active.id));
            setView('prompter');
          } else setView('list');
        }}
        onSplit={handleSplit}
      />
    );
  }

  return (
    <>
      <ScriptList
        notice={notice}
        scripts={scripts}
        filmedIds={filmedIds}
        highlightId={lastOpenedId}
        filter={listFilter}
        onFilterChange={setListFilter}
        onOpen={openPrompter}
        onEdit={(id) => { setEditorSelection(null); setActiveId(id); setView('editor'); }}
        onDelete={(id) => handleDeleteScripts([id])}
        onCreate={handleCreate}
        onToggleFilmed={toggleFilmed}
        onToggleStar={toggleStar}
        onMoveToFolder={moveToFolder}
        onBatchDelete={handleDeleteScripts}
        onDeleteAll={clearAll}
        onExportLibrary={handleExportLibrary}
        onImportLibrary={handleImportLibrary}
        onOpenCleanRules={() => setShowCleanRules(true)}
        cleanRules={settings.cleanRules}
        autoCleanOnPaste={settings.autoCleanOnPaste}
        hasInstallPrompt={installPromptVisible}
      />
      <CleanRulesDialog
        open={showCleanRules}
        rules={settings.cleanRules}
        autoCleanOnPaste={settings.autoCleanOnPaste}
        onChangeRules={(cleanRules) => updateSettings({ cleanRules })}
        onChangeAutoClean={(autoCleanOnPaste) => updateSettings({ autoCleanOnPaste })}
        onClose={() => setShowCleanRules(false)}
      />
      {undoable && (
        <div
          key={undoable.items.map((i) => i.script.id).join(',')}
          role="status"
          aria-live="polite"
          className={`toast-in-bottom surface-dock fixed inset-x-0 z-[95] mx-auto flex w-fit max-w-[calc(100vw-2rem)] items-center gap-3 overflow-hidden rounded-full border border-accent/35 py-1.5 pl-4 pr-2 ${
            installPromptVisible
              ? 'bottom-[calc(6.25rem+env(safe-area-inset-bottom))]'
              : 'bottom-[calc(1.25rem+env(safe-area-inset-bottom))]'
          }`}
        >
          <span className="truncate text-base text-secondary">
            {undoable.items.length === 1
              ? `已删除「${undoable.items[0].script.title.trim() || '未命名稿件'}」`
              : `已删除 ${undoable.items.length} 篇稿件`}
          </span>
          <button
            type="button"
            onClick={handleUndoDelete}
            aria-label="撤销删除"
            className="flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-accent-muted px-4 text-base font-semibold text-accent transition-[background-color,transform] duration-150 hover:bg-accent/25 active:scale-[0.95]"
          >
            <Undo2 size={20} />
            撤销删除
          </button>
          <span aria-hidden="true" className="undo-drain pointer-events-none absolute inset-x-4 bottom-0 h-[2px] rounded-full bg-accent/70" />
        </div>
      )}
      {!undoable && statusToast && (
        <div role="status" aria-live="polite" className="toast-in pointer-events-none fixed inset-x-0 top-[calc(3.75rem+var(--safe-top-bar))] z-[80] mx-auto w-fit">
          <div className="surface-dock rounded-full border border-ink/[0.1] px-5 py-2.5 text-base font-medium text-ink">
            {statusToast}
          </div>
        </div>
      )}
      <AddToHomeScreenPrompt onVisibilityChange={setInstallPromptVisible} />
    </>
  );
}
