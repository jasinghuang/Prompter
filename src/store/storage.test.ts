import { describe, it, expect, beforeEach } from 'vitest';
import { loadScripts, saveScripts, loadSettings, saveSettings, SCRIPTS_KEY, SETTINGS_KEY } from './storage';
import { DEFAULT_SETTINGS } from '../types';

beforeEach(() => localStorage.clear());

describe('scripts 存储', () => {
  it('无数据时返回空数组', () => {
    expect(loadScripts().value).toEqual([]);
  });

  it('保存后可读回', () => {
    const data = [{ id: '1', title: 't', content: 'c', createdAt: 1, updatedAt: 1 }];
    saveScripts(data);
    expect(loadScripts().value).toEqual(data);
  });

  it('JSON 损坏时回退空数组', () => {
    localStorage.setItem(SCRIPTS_KEY, '{not json');
    expect(loadScripts().value).toEqual([]);
  });

  it('解析为非数组时回退空数组', () => {
    localStorage.setItem(SCRIPTS_KEY, '{"a":1}');
    expect(loadScripts().value).toEqual([]);
  });
});

describe('settings 存储', () => {
  it('无数据时返回默认设置', () => {
    expect(loadSettings().value).toEqual(DEFAULT_SETTINGS);
  });

  it('保存后读回并合并默认值（缺字段补默认）', () => {
    saveSettings({ ...DEFAULT_SETTINGS, fontSize: 100 });
    const loaded = loadSettings().value;
    expect(loaded.fontSize).toBe(100);
    expect(loaded.scrollSpeed).toBe(DEFAULT_SETTINGS.scrollSpeed);
  });

  it('JSON 损坏时回退默认设置', () => {
    localStorage.setItem(SETTINGS_KEY, 'broken');
    expect(loadSettings().value).toEqual(DEFAULT_SETTINGS);
  });

  it('已移除功能的旧字段被清理（读完动作/自动暂停）', () => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({
      autoReturnOnComplete: true,
      completeAction: 'restart',
      pauseKeyword: '关键词',
      pauseOnParagraph: true,
    }));
    const loaded = loadSettings().value;
    expect('autoReturnOnComplete' in loaded).toBe(false);
    expect('completeAction' in loaded).toBe(false);
    expect('pauseKeyword' in loaded).toBe(false);
    expect('pauseOnParagraph' in loaded).toBe(false);
  });
});

describe('存储数据校验', () => {
  it('保留可读取正文，恢复缺失/重复 id，清理无效元数据并忽略不可读取项', () => {
    localStorage.setItem(SCRIPTS_KEY, JSON.stringify([
      { id: 'a', title: '保留', content: '正文', createdAt: 1, updatedAt: 2, folder: 'all', starred: false },
      { id: 'a', title: '重复', content: '第二篇', createdAt: -1, updatedAt: '昨天', folder: 12, starred: 'true' },
      { title: 42, content: '缺字段仍保留正文', createdAt: null, updatedAt: 1e20 },
      null, false, { id: 'bad', content: ['不是文字'] },
    ]));
    const loaded = loadScripts();
    expect(loaded.issue).toBe('invalid');
    expect(loaded.value).toHaveLength(3);
    expect(loaded.value[0]).toEqual({ id: 'a', title: '保留', content: '正文', createdAt: 1, updatedAt: 2, folder: 'all', starred: false });
    expect(new Set(loaded.value.map((script) => script.id)).size).toBe(3);
    expect(loaded.value[1]).toMatchObject({ title: '重复', content: '第二篇', createdAt: 0, updatedAt: 0 });
    expect(loaded.value[1]).not.toHaveProperty('folder');
    expect(loaded.value[1]).not.toHaveProperty('starred');
    expect(loaded.value[2]).toMatchObject({ title: '未命名稿件', content: '缺字段仍保留正文', createdAt: 0, updatedAt: 0 });
  });

  it.each([null, [], 123, 'settings'])('非对象设置 %j 回退默认值并报告异常', (input) => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(input));
    expect(loadSettings()).toMatchObject({ value: DEFAULT_SETTINGS, issue: 'invalid' });
  });

  it('设置限定类型、枚举、精度和范围，未知字段不进入应用', () => {
    localStorage.setItem(SETTINGS_KEY, '{"fontSize":999,"letterSpacing":0.12345,"lineHeight":"1.7","horizontalPadding":-4,"scrollSpeed":1e309,"mirror":"false","textAlign":"justify","splitMode":"html","splitKeyword":{},"unknown":true}');
    const { value, issue } = loadSettings();
    expect(issue).toBe('invalid');
    expect(value).toEqual({ ...DEFAULT_SETTINGS, fontSize: 120, letterSpacing: 0.12, horizontalPadding: 4 });
  });

  it('旧版缺失字段补默认值，保留合法的 false、零和小数，旧字段不需要修复提示', () => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ mirror: false, letterSpacing: 0, lineHeight: 1.7, autoReturnOnComplete: true }));
    expect(loadSettings()).toMatchObject({ value: { ...DEFAULT_SETTINGS, mirror: false, letterSpacing: 0, lineHeight: 1.7 }, issue: null });
  });

  it('cleanRules 与 autoCleanOnPaste 正常存取并校验异常类型', () => {
    saveSettings({ ...DEFAULT_SETTINGS, cleanRules: ['注：', '免责声明：'], autoCleanOnPaste: false });
    expect(loadSettings()).toMatchObject({
      value: { ...DEFAULT_SETTINGS, cleanRules: ['注：', '免责声明：'], autoCleanOnPaste: false },
      issue: null,
    });

    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ cleanRules: ['  注： ', '', '注：', 123], autoCleanOnPaste: 'yes' }));
    const loaded = loadSettings();
    expect(loaded.issue).toBe('invalid');
    expect(loaded.value.cleanRules).toEqual(['注：']);
    expect(loaded.value.autoCleanOnPaste).toBe(DEFAULT_SETTINGS.autoCleanOnPaste);
  });
});

it('旧版单一字号在横竖屏通用，修改后可独立保存，行距保留两位小数', () => {
  const raw = JSON.stringify({ fontSize: 67, lineHeight: 1.6, splitKeyword: '主持人' });
  localStorage.setItem(SETTINGS_KEY, raw);
  const { value, issue } = loadSettings();
  expect(issue).toBeNull();
  expect(value).toMatchObject({ fontSize: 67, portraitFontSize: 67, dark: false });
  expect(localStorage.getItem(SETTINGS_KEY)).toBe(raw);
  const updated = { ...value, portraitFontSize: 33, dark: true, lineHeight: 1.35 };
  saveSettings(updated);
  expect(loadSettings()).toMatchObject({ value: updated, issue: null });
});
