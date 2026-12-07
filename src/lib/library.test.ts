import { describe, expect, it, vi } from 'vitest';
import {
  LIBRARY_FORMAT,
  LIBRARY_VERSION,
  downloadLibrary,
  formatExportFilename,
  parseLibrary,
  serializeLibrary,
} from './library';
import { Script } from '../types';

const sampleScripts: Script[] = [
  {
    id: '5313060D-F121-4174-A5C3-F44AE517D948',
    title: '脚本10',
    content: '正文10',
    createdAt: 1796261066592,
    updatedAt: 1796261066592,
    starred: true,
    folder: '口播',
  },
  {
    id: 'AA42F138-F584-4FCF-9B18-E39FFF0CDEAE',
    title: '脚本06',
    content: '正文06',
    createdAt: 1796261066592,
    updatedAt: 1796267800210,
  },
];

describe('library export & import', () => {
  it('formatExportFilename 生成本地时间 稿件库-YYYY-MM-DD-HHmmss.prompter', () => {
    const date = new Date(2026, 11, 7, 14, 6, 18);
    expect(formatExportFilename(date)).toBe('稿件库-2026-12-07-140618.prompter');
  });

  it('serializeLibrary 输出与 iOS 端一致的 format / version / exportedAt / folders / scripts 结构', () => {
    const now = new Date('2026-12-07T06:06:18.456Z');
    const json = serializeLibrary(sampleScripts, new Set(['AA42F138-F584-4FCF-9B18-E39FFF0CDEAE']), now);
    const parsed = JSON.parse(json);

    expect(Object.keys(parsed)).toEqual(['exportedAt', 'folders', 'format', 'scripts', 'version']);
    expect(parsed.exportedAt).toBe('2026-12-07T06:06:18Z');
    expect(parsed.folders).toEqual(['口播']);
    expect(parsed.format).toBe(LIBRARY_FORMAT);
    expect(parsed.version).toBe(LIBRARY_VERSION);

    expect(parsed.scripts).toEqual([
      {
        content: '正文10',
        createdAt: 1796261066592,
        folder: '口播',
        id: '5313060D-F121-4174-A5C3-F44AE517D948',
        isFilmed: false,
        starred: true,
        title: '脚本10',
        updatedAt: 1796261066592,
      },
      {
        content: '正文06',
        createdAt: 1796261066592,
        id: 'AA42F138-F584-4FCF-9B18-E39FFF0CDEAE',
        isFilmed: true,
        starred: false,
        title: '脚本06',
        updatedAt: 1796267800210,
      },
    ]);
    // 未分组稿件不输出 folder 字段
    expect('folder' in parsed.scripts[1]).toBe(false);
  });

  it('serializeLibrary → parseLibrary 完整往返保留所有字段与已拍状态', () => {
    const filmed = new Set(['AA42F138-F584-4FCF-9B18-E39FFF0CDEAE']);
    const raw = serializeLibrary(sampleScripts, filmed, new Date('2026-12-07T06:06:18Z'));
    const result = parseLibrary(raw);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.scripts).toEqual(sampleScripts);
    expect(result.data.filmedIds).toEqual(['AA42F138-F584-4FCF-9B18-E39FFF0CDEAE']);
    expect(result.data.exportedAt).toBe('2026-12-07T06:06:18Z');
    expect(result.data.skippedCount).toBe(0);
  });

  it('parseLibrary 兼容 UTF-8 BOM、重复 ID 去重、缺失字段补齐并跳过无效条目', () => {
    const raw = '\uFEFF' + JSON.stringify({
      exportedAt: '2026-12-07T06:06:18Z',
      folders: [],
      format: LIBRARY_FORMAT,
      version: LIBRARY_VERSION,
      scripts: [
        { id: 'dup', title: '第一篇', content: 'A', createdAt: 100, updatedAt: 200, isFilmed: true, starred: false },
        { id: 'dup', title: 123, content: 'B', createdAt: 'bad', isFilmed: true, folder: '  带货  ' },
        { id: 'invalid-no-content', title: '坏数据' },
      ],
    });
    const result = parseLibrary(raw, 999);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.scripts).toHaveLength(2);
    expect(result.data.skippedCount).toBe(1);
    expect(result.data.scripts[0].id).toBe('dup');
    expect(result.data.scripts[1].id).not.toBe('dup');
    expect(result.data.scripts[1].title).toBe('未命名稿件');
    expect(result.data.scripts[1].createdAt).toBe(999);
    expect(result.data.scripts[1].updatedAt).toBe(999);
    expect(result.data.scripts[1].folder).toBe('带货');
    expect(result.data.filmedIds).toEqual(['dup', result.data.scripts[1].id]);
  });

  it('parseLibrary 拒绝无效 JSON、错误 format、不支持版本和空稿件库', () => {
    expect(parseLibrary('{broken').ok).toBe(false);
    expect(parseLibrary(JSON.stringify({ format: 'other', version: 1, scripts: [] })).ok).toBe(false);
    expect(parseLibrary(JSON.stringify({ format: LIBRARY_FORMAT, version: 2, scripts: [] })).ok).toBe(false);
    expect(parseLibrary(JSON.stringify({ format: LIBRARY_FORMAT, version: 1, scripts: 'nope' })).ok).toBe(false);
    expect(parseLibrary(JSON.stringify({ format: LIBRARY_FORMAT, version: 1, scripts: [] })).ok).toBe(false);
  });

  it('downloadLibrary 创建 Blob 链接触发 .prompter 文件下载并清理 URL', () => {
    vi.useFakeTimers();
    const createObjectURL = vi.fn(() => 'blob:prompter-test');
    const revokeObjectURL = vi.fn();
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    vi.stubGlobal('URL', { ...URL, createObjectURL, revokeObjectURL });
    try {
      const filename = downloadLibrary(sampleScripts, new Set(), new Date(2026, 11, 7, 14, 6, 18));
      expect(filename).toBe('稿件库-2026-12-07-140618.prompter');
      expect(createObjectURL).toHaveBeenCalledTimes(1);
      expect(clickSpy).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(1000);
      expect(revokeObjectURL).toHaveBeenCalledWith('blob:prompter-test');
    } finally {
      clickSpy.mockRestore();
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });
});
