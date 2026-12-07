import type { Script } from '../types';

export const LIBRARY_FORMAT = 'com.jasing.prompter.library';
export const LIBRARY_VERSION = 1;

export interface PrompterLibraryScript {
  content: string;
  createdAt: number;
  folder?: string;
  id: string;
  isFilmed: boolean;
  starred: boolean;
  title: string;
  updatedAt: number;
}

export interface PrompterLibraryFile {
  exportedAt: string;
  folders: string[];
  format: typeof LIBRARY_FORMAT;
  scripts: PrompterLibraryScript[];
  version: number;
}

export interface ParsedLibrary {
  scripts: Script[];
  filmedIds: string[];
  exportedAt?: string;
  skippedCount: number;
}

export type ParseLibraryResult =
  | { ok: true; data: ParsedLibrary }
  | { ok: false; error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isValidTimestamp(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 8.64e15;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** 生成本地时间文件名：稿件库-YYYY-MM-DD-HHmmss.prompter */
export function formatExportFilename(date = new Date()): string {
  const y = date.getFullYear();
  const m = pad2(date.getMonth() + 1);
  const d = pad2(date.getDate());
  const hh = pad2(date.getHours());
  const mm = pad2(date.getMinutes());
  const ss = pad2(date.getSeconds());
  return `稿件库-${y}-${m}-${d}-${hh}${mm}${ss}.prompter`;
}

/** 序列化稿件库为兼容 iOS 端的 .prompter JSON（键名按字母序，exportedAt 不含毫秒） */
export function serializeLibrary(scripts: Script[], filmedIds: Set<string>, now = new Date()): string {
  const folders = [
    ...new Set(scripts.map((s) => s.folder?.trim()).filter((f): f is string => !!f)),
  ].sort((a, b) => a.localeCompare(b, 'zh'));

  const serializedScripts: PrompterLibraryScript[] = scripts.map((s) => {
    const folder = s.folder?.trim();
    const item: PrompterLibraryScript = {
      content: s.content,
      createdAt: s.createdAt,
      ...(folder ? { folder } : null),
      id: s.id,
      isFilmed: filmedIds.has(s.id),
      starred: Boolean(s.starred),
      title: s.title,
      updatedAt: s.updatedAt,
    };
    return item;
  });

  const payload: PrompterLibraryFile = {
    exportedAt: now.toISOString().replace(/\.\d{3}Z$/, 'Z'),
    folders,
    format: LIBRARY_FORMAT,
    scripts: serializedScripts,
    version: LIBRARY_VERSION,
  };

  return JSON.stringify(payload);
}

/** 解析并校验 .prompter 稿件库文件 */
export function parseLibrary(rawText: string, now = Date.now()): ParseLibraryResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText.replace(/^\uFEFF/, ''));
  } catch {
    return { ok: false, error: '无法解析文件，请确认是有效的 .prompter 稿件库文件' };
  }

  if (!isRecord(parsed) || parsed.format !== LIBRARY_FORMAT) {
    return { ok: false, error: '文件格式不支持，请选择 Prompter 导出的 .prompter 文件' };
  }

  if (parsed.version !== LIBRARY_VERSION) {
    return { ok: false, error: `不支持的稿件库版本（v${String(parsed.version ?? '未知')}）` };
  }

  if (!Array.isArray(parsed.scripts)) {
    return { ok: false, error: '稿件库文件缺少有效的稿件列表' };
  }

  const scripts: Script[] = [];
  const filmedIds: string[] = [];
  const seenIds = new Set<string>();
  let skippedCount = 0;

  for (const item of parsed.scripts) {
    if (!isRecord(item) || typeof item.content !== 'string') {
      skippedCount++;
      continue;
    }

    const rawId = typeof item.id === 'string' ? item.id.trim() : '';
    const id = rawId && !seenIds.has(rawId) ? rawId : crypto.randomUUID();
    seenIds.add(id);

    const title = typeof item.title === 'string' ? item.title : '未命名稿件';
    const createdAt = isValidTimestamp(item.createdAt) ? item.createdAt : now;
    const updatedAt = isValidTimestamp(item.updatedAt) ? item.updatedAt : createdAt;

    const script: Script = {
      id,
      title,
      content: item.content,
      createdAt,
      updatedAt,
    };
    if (item.starred === true) script.starred = true;
    if (typeof item.folder === 'string' && item.folder.trim()) {
      script.folder = item.folder.trim();
    }
    if (item.isFilmed === true) {
      filmedIds.push(id);
    }
    scripts.push(script);
  }

  if (scripts.length === 0) {
    return { ok: false, error: '该稿件库文件中没有可导入的稿件' };
  }

  return {
    ok: true,
    data: {
      scripts,
      filmedIds,
      exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : undefined,
      skippedCount,
    },
  };
}

/** 触发浏览器下载 .prompter 稿件库文件 */
export function downloadLibrary(scripts: Script[], filmedIds: Set<string>, now = new Date()): string {
  const filename = formatExportFilename(now);
  const json = serializeLibrary(scripts, filmedIds, now);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}
