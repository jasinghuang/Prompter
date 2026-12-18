import { useState } from 'react';
import { Eraser, Plus, Trash2, X } from 'lucide-react';
import { Dialog } from './Dialog';
import { Toggle } from './Toggle';

interface Props {
  open: boolean;
  rules: string[];
  autoCleanOnPaste: boolean;
  onChangeRules: (rules: string[]) => void;
  onChangeAutoClean: (enabled: boolean) => void;
  onClose: () => void;
}

export function CleanRulesDialog({
  open,
  rules,
  autoCleanOnPaste,
  onChangeRules,
  onChangeAutoClean,
  onClose,
}: Props) {
  const [draft, setDraft] = useState('');

  if (!open) return null;

  const addRule = (raw: string) => {
    const next = raw.trim();
    if (!next) return;
    if (!rules.includes(next)) {
      onChangeRules([...rules, next]);
    }
    setDraft('');
  };

  const removeRule = (target: string) => {
    onChangeRules(rules.filter((r) => r !== target));
  };

  return (
    <Dialog label="屏蔽词规则" onClose={onClose}>
      <div className="surface-raised glass-surface relative flex max-h-[82dvh] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-white/[0.1]">
        <header className="shrink-0 flex items-center justify-between border-b border-white/[0.06] px-6 py-4">
          <h3 className="flex items-center gap-2 text-page-title text-white">
            <Eraser size={18} className="text-accent" />
            屏蔽词规则
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭屏蔽词规则"
            className="flex h-11 w-11 items-center justify-center rounded-full text-text-muted transition-colors hover:bg-white/10 hover:text-white"
          >
            <X size={18} />
          </button>
        </header>

        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          <p className="text-xs leading-relaxed text-secondary">
            命中规则的内容会在编辑页标出删除线且不计入字数，提词播放时自动跳过。行首词（如 <span className="font-mono text-white">注：</span>）屏蔽整行，中英文冒号自动兼容。
          </p>

          {/* Add new rule input */}
          <div className="flex items-center gap-2">
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return;
                if (e.key === 'Enter') addRule(draft);
              }}
              placeholder="输入行首词或要删除的固定文案"
              aria-label="新增屏蔽词"
              className="h-11 min-w-0 flex-1 rounded-xl border border-white/[0.1] bg-canvas px-3.5 text-sm text-white transition-colors focus:border-accent focus:outline-none focus-visible:outline-none"
            />
            <button
              type="button"
              disabled={!draft.trim()}
              onClick={() => addRule(draft)}
              className="action-primary h-11 shrink-0 rounded-xl px-4 text-sm"
            >
              <Plus size={15} />
              添加
            </button>
          </div>

          {/* Active rules list */}
          <div className="space-y-2">
            <span className="block text-xs text-text-muted">
              已启用规则（{rules.length}）
            </span>
            {rules.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/[0.09] bg-canvas/50 px-4 py-5 text-center text-xs text-text-muted">
                暂无屏蔽词规则，添加后编辑页将标出删除线并在播放时跳过
              </div>
            ) : (
              <ul className="space-y-1.5">
                {rules.map((rule) => (
                  <li
                    key={rule}
                    className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-surface px-3.5 py-2"
                  >
                    <span className="min-w-0 flex-1 truncate text-sm text-white" title={rule}>
                      {rule}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeRule(rule)}
                      aria-label={`删除规则 ${rule}`}
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-text-muted transition-colors hover:bg-danger-muted hover:text-red-400"
                    >
                      <Trash2 size={15} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <Toggle
            label="开启自动屏蔽"
            checked={autoCleanOnPaste}
            onChange={onChangeAutoClean}
          />
        </div>

        <footer className="shrink-0 border-t border-white/[0.06] px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="action-secondary w-full rounded-xl"
          >
            完成
          </button>
        </footer>
      </div>
    </Dialog>
  );
}
