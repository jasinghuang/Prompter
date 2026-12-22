import { describe, it, expect, vi } from 'vitest';
import { render, fireEvent, screen } from '@testing-library/react';
import { SettingsPanel } from './SettingsPanel';
import { DEFAULT_SETTINGS } from '../types';

const baseProps = {
  open: true,
  settings: DEFAULT_SETTINGS,
  onChange: vi.fn(),
  onClose: vi.fn(),
};

describe('SettingsPanel', () => {
  it('打开时聚焦面板标题，关闭按钮不自动获得焦点', () => {
    render(<SettingsPanel {...baseProps} />);
    expect(screen.getByRole('heading', { name: '提词设置' })).toHaveFocus();
    expect(screen.getByRole('button', { name: '关闭设置' })).not.toHaveFocus();
  });

  it('open=false 时不渲染', () => {
    const { container } = render(<SettingsPanel {...baseProps} open={false} />);
    expect(container.querySelector('input[type="range"]')).toBeNull();
  });

  it('拖动字号滑块调用 onChange({ fontSize })', () => {
    const onChange = vi.fn();
    render(<SettingsPanel {...baseProps} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('字号'), { target: { value: '90' } });
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ fontSize: 90 }));
  });

  it('拖动边距滑块调用 onChange({ horizontalPadding })', () => {
    const onChange = vi.fn();
    render(<SettingsPanel {...baseProps} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('边距'), { target: { value: '15' } });
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ horizontalPadding: 15 }));
  });

  it('点击居中对齐按钮调用 onChange({ textAlign: "center" })', () => {
    const onChange = vi.fn();
    render(<SettingsPanel {...baseProps} onChange={onChange} />);
    fireEvent.click(screen.getByLabelText('居中对齐'));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ textAlign: 'center' }));
  });

  it('点击镜像开关的文字也能切换', () => {
    const onChange = vi.fn();
    render(<SettingsPanel {...baseProps} onChange={onChange} />);
    fireEvent.click(screen.getByText('镜像翻转'));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ mirror: true }));
  });

  it('五个滑条，不重复显示拍摄和相机入口', () => {
    render(<SettingsPanel {...baseProps} />);
    expect(screen.getAllByRole('slider')).toHaveLength(5);
    expect(screen.queryByRole('button', { name: /增大|减小|拍摄|前置镜子/ })).toBeNull();
    expect(screen.getByRole('switch', { name: '暗色模式' })).toBeEnabled();
  });

  it('速度预设快捷按钮已移除', () => {
    render(<SettingsPanel {...baseProps} />);
    for (const name of ['龟速', '标准', '快语', '极速']) {
      expect(screen.queryByText(name)).toBeNull();
    }
  });

  it('镜像翻转不再渲染小字说明', () => {
    render(<SettingsPanel {...baseProps} />);
    expect(screen.queryByText('用于分光镜反射')).toBeNull();
  });

  it('自动暂停不再渲染小字说明', () => {
    render(<SettingsPanel {...baseProps} />);
    expect(screen.queryByText('滚动到关键词时暂停')).toBeNull();
    expect(screen.queryByText('遇到空行时暂停')).toBeNull();
    expect(screen.queryByText('未启用')).toBeNull();
  });

  it('面板标题与可访问名称一致', () => {
    render(<SettingsPanel {...baseProps} />);
    expect(screen.getByRole('dialog', { name: '提词设置' })).toHaveTextContent('提词设置');
  });

  it('已移除拍摄预设与视线引导选项', () => {
    render(<SettingsPanel {...baseProps} />);
    expect(screen.queryByText('拍摄预设')).toBeNull();
    expect(screen.queryByText('视线引导')).toBeNull();
    expect(screen.queryByText('分光镜')).toBeNull();
  });

  it('拖动字间距滑块调用 onChange({ letterSpacing })', () => {
    const onChange = vi.fn();
    render(<SettingsPanel {...baseProps} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('字间距'), { target: { value: '0.12' } });
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ letterSpacing: 0.12 }));
  });
});
