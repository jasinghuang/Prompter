import type { ReadIssue, SaveError } from '../store/storage';

interface Item {
  label: string;
  readIssue: ReadIssue;
  saveError: SaveError | null;
  retrySave: () => void;
}

export function StorageNotice({ items }: { items: Item[] }) {
  const issues = items.filter((item) => item.readIssue || item.saveError);
  if (!issues.length) return null;
  return (
    <div role="alert" className="space-y-3 rounded-2xl border border-accent/30 bg-raised p-3">
      {issues.map(({ label, readIssue, saveError, retrySave }) => {
        const action = saveError ? '重试保存' : readIssue === 'unavailable' ? '重试读取' : '备份并修复';
        const message = saveError
          ? `${saveError === 'quota' ? '本地存储空间不足' : '浏览器无法写入本地存储'}，${label}的修改尚未保存。请勿刷新或关闭页面。`
          : readIssue === 'unavailable'
            ? `无法读取本地${label}，请恢复浏览器存储权限后重试。`
            : `本地${label}存在异常数据，已加载可读取的内容。修复保存前会保留原始备份。`;
        return (
          <div key={label} className="flex flex-wrap items-center gap-2">
            <p className="min-w-0 flex-1 basis-48 text-sm leading-relaxed text-text-primary">{message}</p>
            <button
              onClick={retrySave}
              aria-label={`${action}${label}`}
              className="min-h-11 shrink-0 rounded-full bg-white/10 px-3 text-control text-white transition-colors hover:bg-white/15"
            >{action}</button>
          </div>
        );
      })}
    </div>
  );
}
