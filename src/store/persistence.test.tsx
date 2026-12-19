import { StrictMode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import App from '../App';
import { useScripts } from './useScripts';
import { useSettings } from './useSettings';
import { useFilmed } from './useFilmed';
import { SCRIPTS_KEY, SETTINGS_KEY, FILMED_KEY } from './storage';

const script = { id: 'old', title: '原稿', content: '原始正文', createdAt: 1, updatedAt: 2 };
const target = (): Storage => Object.prototype.hasOwnProperty.call(localStorage, 'setItem') ? localStorage : Object.getPrototypeOf(localStorage);
const quota = () => new DOMException('Full', 'QuotaExceededError');
afterEach(() => vi.restoreAllMocks());

describe('存储失败与恢复', () => {
  it('StrictMode 挂载不回写默认值或清洗后的数据', () => {
    const raw = JSON.stringify([script, null]);
    localStorage.setItem(SCRIPTS_KEY, raw);
    const write = vi.spyOn(target(), 'setItem');
    const { result } = renderHook(() => useScripts(), { wrapper: StrictMode });
    expect(result.current.scripts).toEqual([script]);
    expect(result.current.persistence.readIssue).toBe('invalid');
    expect(write).not.toHaveBeenCalled();
    expect(localStorage.getItem(SCRIPTS_KEY)).toBe(raw);
  });

  it('空间不足保留最新修改和旧存档，重试保存最新版本并清除错误', () => {
    localStorage.setItem(SCRIPTS_KEY, JSON.stringify([script]));
    const { result } = renderHook(() => useScripts());
    const write = vi.spyOn(target(), 'setItem').mockImplementation(() => { throw quota(); });
    act(() => result.current.updateScript('old', '修改一', '第一版'));
    expect(result.current.persistence.saveError).toBe('quota');
    act(() => result.current.updateScript('old', '修改二', '最新正文'));
    expect(result.current.scripts[0].content).toBe('最新正文');
    expect(JSON.parse(localStorage.getItem(SCRIPTS_KEY)!)).toEqual([script]);
    write.mockRestore();
    act(() => result.current.persistence.retrySave());
    expect(result.current.persistence.saveError).toBeNull();
    expect(JSON.parse(localStorage.getItem(SCRIPTS_KEY)!)[0]).toMatchObject({ title: '修改二', content: '最新正文' });
  });

  it('修复必须先备份，备份失败不覆盖原数据，恢复后可完成修复', () => {
    const raw = JSON.stringify([script, false]);
    localStorage.setItem(SCRIPTS_KEY, raw);
    const { result } = renderHook(() => useScripts());
    const write = vi.spyOn(target(), 'setItem').mockImplementation(() => { throw quota(); });
    act(() => result.current.persistence.retrySave());
    expect(write).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledWith(SCRIPTS_KEY + '_recovery', raw);
    expect(localStorage.getItem(SCRIPTS_KEY)).toBe(raw);
    expect(result.current.persistence.saveError).toBe('quota');
    write.mockRestore();
    act(() => result.current.persistence.retrySave());
    expect(localStorage.getItem(SCRIPTS_KEY + '_recovery')).toBe(raw);
    expect(JSON.parse(localStorage.getItem(SCRIPTS_KEY)!)).toEqual([script]);
    expect(result.current.persistence.readIssue).toBeNull();
  });

  it('读取被拒绝后，未编辑时重试重新读取旧稿，不保存空数组', () => {
    const raw = JSON.stringify([script]);
    localStorage.setItem(SCRIPTS_KEY, raw);
    const read = vi.spyOn(target(), 'getItem').mockImplementation(() => { throw new DOMException('Blocked', 'SecurityError'); });
    const write = vi.spyOn(target(), 'setItem');
    const { result } = renderHook(() => useScripts());
    expect(result.current.persistence.readIssue).toBe('unavailable');
    expect(result.current.scripts).toEqual([]);
    read.mockRestore();
    act(() => result.current.persistence.retrySave());
    expect(result.current.scripts).toEqual([script]);
    expect(result.current.persistence.readIssue).toBeNull();
    expect(write).not.toHaveBeenCalled();
  });

  it('读取失败期间新建的稿件，在权限恢复后与原稿合并保存', () => {
    const raw = JSON.stringify([script]);
    localStorage.setItem(SCRIPTS_KEY, raw);
    const read = vi.spyOn(target(), 'getItem').mockImplementation(() => { throw new DOMException('Blocked', 'SecurityError'); });
    const { result } = renderHook(() => useScripts());
    act(() => result.current.importScript('临时新稿', '仍在页面中'));
    expect(result.current.persistence.saveError).toBe('unavailable');
    read.mockRestore();
    act(() => result.current.persistence.retrySave());
    const saved = JSON.parse(localStorage.getItem(SCRIPTS_KEY)!);
    expect(saved).toHaveLength(2);
    expect(saved.map((item: { title: string }) => item.title)).toEqual(['临时新稿', '原稿']);
    expect(localStorage.getItem(SCRIPTS_KEY + '_recovery')).toBe(raw);
    expect(result.current.persistence.saveError).toBeNull();
  });

  it('读取权限恢复后，设置只合并已更改的字段，保留原设置中的其他值', () => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ fontSize: 100, mirror: true, scrollSpeed: 200 }));
    const read = vi.spyOn(target(), 'getItem').mockImplementation(() => { throw new DOMException('Blocked', 'SecurityError'); });
    const { result } = renderHook(() => useSettings());
    act(() => result.current.updateSettings({ fontSize: 80 }));
    read.mockRestore();
    act(() => result.current.persistence.retrySave());
    expect(result.current.settings).toMatchObject({ fontSize: 80, mirror: true, scrollSpeed: 200 });
    expect(JSON.parse(localStorage.getItem(SETTINGS_KEY)!)).toMatchObject({ fontSize: 80, mirror: true, scrollSpeed: 200 });
  });

  it('已拍摄标记只接受非空字符串，并保留异常原始数据备份', () => {
    const raw = JSON.stringify(['a', 12, null, '', 'b', 'a']);
    localStorage.setItem(FILMED_KEY, raw);
    const { result } = renderHook(() => useFilmed());
    expect([...result.current.filmedIds]).toEqual(['a', 'b']);
    expect(result.current.persistence.readIssue).toBe('invalid');
    act(() => result.current.persistence.retrySave());
    expect(localStorage.getItem(FILMED_KEY + '_recovery')).toBe(raw);
    expect(JSON.parse(localStorage.getItem(FILMED_KEY)!)).toEqual(['a', 'b']);
  });

  it('无法写入设置会报告权限错误，恢复后重试保留内存中的设置', () => {
    const { result } = renderHook(() => useSettings());
    const write = vi.spyOn(target(), 'setItem').mockImplementation(() => { throw new DOMException('Blocked', 'SecurityError'); });
    act(() => result.current.updateSettings({ mirror: true }));
    expect(result.current.settings.mirror).toBe(true);
    expect(result.current.persistence.saveError).toBe('unavailable');
    write.mockRestore();
    act(() => result.current.persistence.retrySave());
    expect(result.current.persistence.saveError).toBeNull();
    expect(JSON.parse(localStorage.getItem(SETTINGS_KEY)!).mirror).toBe(true);
  });
});

describe('App 存储反馈', () => {
  it('只有稿件读取失败时，不把已读取的拍摄标记误当成过期数据删除', () => {
    localStorage.setItem(SCRIPTS_KEY, JSON.stringify([script]));
    localStorage.setItem(FILMED_KEY, '["old"]');
    const realRead = localStorage.getItem.bind(localStorage);
    const read = vi.spyOn(target(), 'getItem').mockImplementation((key: string) => {
      if (key === SCRIPTS_KEY) throw new DOMException('Blocked', 'SecurityError');
      return realRead(key);
    });
    const write = vi.spyOn(target(), 'setItem');
    render(<App />);
    expect(screen.getByRole('alert')).toHaveTextContent('无法读取本地稿件');
    expect(write).not.toHaveBeenCalled();
    read.mockRestore();
    fireEvent.click(screen.getByRole('button', { name: '重试读取稿件' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(localStorage.getItem(FILMED_KEY)).toBe('["old"]');
    expect(write).not.toHaveBeenCalled();
  });

  it('浏览器完全拒绝读取时仍能打开应用，且不误清理已拍摄标记', () => {
    localStorage.setItem(FILMED_KEY, '["old"]');
    const read = vi.spyOn(target(), 'getItem').mockImplementation(() => { throw new DOMException('Blocked', 'SecurityError'); });
    const write = vi.spyOn(target(), 'setItem');
    render(<App />);
    expect(screen.getByRole('alert')).toHaveTextContent('无法读取本地稿件');
    expect(screen.getByRole('alert')).toHaveTextContent('无法读取本地设置');
    expect(write).not.toHaveBeenCalled();
    read.mockRestore();
    expect(localStorage.getItem(FILMED_KEY)).toBe('["old"]');
  });

  it('稿件失败提示跨页面保留，设置保存成功不会清除它；重试保存最新稿件', () => {
    localStorage.setItem(SCRIPTS_KEY, JSON.stringify([script]));
    localStorage.setItem('prompter_onboarded', '1');
    const realWrite = localStorage.setItem.bind(localStorage);
    const write = vi.spyOn(target(), 'setItem').mockImplementation((key: string, value: string) => {
      if (key === SCRIPTS_KEY) throw quota();
      realWrite(key, value);
    });
    render(<App />);
    fireEvent.click(screen.getByLabelText('编辑稿件'));
    fireEvent.change(screen.getByRole('textbox', { name: '稿件正文' }), { target: { value: '未保存的新正文' } });
    fireEvent.click(screen.getByText('完成'));
    expect(screen.getByRole('alert')).toHaveTextContent('稿件的修改尚未保存');
    const before = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(before);
    expect(before.defaultPrevented).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: '原稿' }));
    fireEvent.click(screen.getByLabelText('设置'));
    const drawer = within(screen.getByRole('dialog', { name: '提词设置' }));
    fireEvent.change(drawer.getByRole('slider', { name: '字号' }), { target: { value: '80' } });
    expect(drawer.getByRole('alert')).toHaveTextContent('稿件的修改尚未保存');
    write.mockRestore();
    fireEvent.click(drawer.getByRole('button', { name: '重试保存稿件' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(JSON.parse(localStorage.getItem(SCRIPTS_KEY)!)[0].content).toBe('未保存的新正文');
    expect(JSON.parse(localStorage.getItem(SETTINGS_KEY)!).portraitFontSize).toBe(80);
    fireEvent.click(screen.getByLabelText('关闭设置'));
    fireEvent.click(screen.getByLabelText('返回'));
    const after = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(after);
    expect(after.defaultPrevented).toBe(false);
  });

  it('删除保存失败时不提前清理拍摄标记，稿件重试成功后才清理', () => {
    localStorage.setItem(SCRIPTS_KEY, JSON.stringify([script]));
    localStorage.setItem(FILMED_KEY, '["old"]');
    const realWrite = localStorage.setItem.bind(localStorage);
    const write = vi.spyOn(target(), 'setItem').mockImplementation((key: string, value: string) => {
      if (key === SCRIPTS_KEY) throw quota();
      realWrite(key, value);
    });
    render(<App />);
    const card = screen.getByTestId('content-old').parentElement!;
    fireEvent.click(screen.getByLabelText('稿件操作'));
    fireEvent.click(screen.getByRole('menuitem', { name: '删除稿件' }));
    fireEvent(card, new Event('animationend', { bubbles: true }));
    expect(screen.getByRole('alert')).toHaveTextContent('稿件的修改尚未保存');
    expect(localStorage.getItem(FILMED_KEY)).toBe('["old"]');
    expect(JSON.parse(localStorage.getItem(SCRIPTS_KEY)!)).toEqual([script]);
    write.mockRestore();
    fireEvent.click(screen.getByRole('button', { name: '重试保存稿件' }));
    expect(JSON.parse(localStorage.getItem(SCRIPTS_KEY)!)).toEqual([]);
    expect(JSON.parse(localStorage.getItem(FILMED_KEY)!)).toEqual([]);
  });

  it('损坏的稿件提示修复，修复前不覆盖原值，修复后有原始备份', () => {
    const raw = '{broken';
    localStorage.setItem(SCRIPTS_KEY, raw);
    render(<App />);
    expect(screen.getByRole('alert')).toHaveTextContent('本地稿件存在异常数据');
    expect(localStorage.getItem(SCRIPTS_KEY)).toBe(raw);
    fireEvent.click(screen.getByRole('button', { name: '备份并修复稿件' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(localStorage.getItem(SCRIPTS_KEY + '_recovery')).toBe(raw);
    expect(JSON.parse(localStorage.getItem(SCRIPTS_KEY)!)).toEqual([]);
  });
});
