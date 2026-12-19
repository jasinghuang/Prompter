import { describe, it, expect, vi } from 'vitest';
import { render, fireEvent, screen } from '@testing-library/react';
import { Controls } from './Controls';

const baseProps = {
  fontSize: 64,
  speed: 160,
  visible: true,
  onFontSizeChange: vi.fn(),
  onSpeedChange: vi.fn(),
};

describe('Controls', () => {
  it('渲染字号和速度滑块', () => {
    render(<Controls {...baseProps} />);
    expect(screen.getByLabelText('字号')).toBeInTheDocument();
    expect(screen.getByLabelText('速度')).toBeInTheDocument();
  });

  it('拖动字号滑块调用 onFontSizeChange', () => {
    const onFontSizeChange = vi.fn();
    render(<Controls {...baseProps} onFontSizeChange={onFontSizeChange} />);
    fireEvent.change(screen.getByLabelText('字号'), { target: { value: '48' } });
    expect(onFontSizeChange).toHaveBeenCalledWith(48);
  });

  it('拖动速度滑块调用 onSpeedChange', () => {
    const onSpeedChange = vi.fn();
    render(<Controls {...baseProps} onSpeedChange={onSpeedChange} />);
    fireEvent.change(screen.getByLabelText('速度'), { target: { value: '240' } });
    expect(onSpeedChange).toHaveBeenCalledWith(240);
  });

  it('字号和速度的可访问值与显示一致', () => {
    render(<Controls {...baseProps} fontSize={72} speed={200} />);
    for (const [label, value] of [['字号', '72'], ['速度', '200 字/分']]) {
      expect(screen.getByLabelText(label)).toHaveAttribute('aria-valuetext', value);
      expect(screen.getByText(value)).toBeVisible();
    }
  });

  it('visible=false 时工具栏隐藏且不可交互', () => {
    render(<Controls {...baseProps} visible={false} />);
    const bar = document.querySelector('.transport') as HTMLElement;
    expect(bar.className).toContain('pointer-events-none');
  });

  it('每个参数自成一组（标签+胶囊+滑块），两组间无分隔元素', () => {
    render(<Controls {...baseProps} />);
    const fontSlider = screen.getByLabelText('字号');
    const speedSlider = screen.getByLabelText('速度');
    // 滑块与胶囊同组
    expect(fontSlider.parentElement?.contains(screen.getByText('64'))).toBe(true);
    expect(speedSlider.parentElement?.contains(screen.getByText('160 字/分'))).toBe(true);
    // 两组分开且无分隔竖线（lucide 装饰图标自带 aria-hidden，只查 div 分隔元素）
    expect(fontSlider.parentElement).not.toBe(speedSlider.parentElement);
    const bar = document.querySelector('.transport') as HTMLElement;
    expect(bar.querySelector('div[aria-hidden="true"]')).toBeNull();
  });
});
