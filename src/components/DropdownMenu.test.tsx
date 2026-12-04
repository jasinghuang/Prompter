import { useRef, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { DropdownMenu } from './DropdownMenu';

function Harness() {
  const anchor = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  return <>
    <button ref={anchor} onClick={() => setOpen(!open)}>排序</button>
    {open && <DropdownMenu anchor={anchor} align="end" label="排序" onClose={() => setOpen(false)}>
      <button role="menuitemradio" aria-checked={false}>标题</button>
      <button role="menuitemradio" aria-checked={true}>日期</button>
    </DropdownMenu>}
  </>;
}

afterEach(() => vi.restoreAllMocks());

describe('DropdownMenu', () => {
  it('右侧与底部空间不足时仍在视口内，长菜单限制高度并可滚动', () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 319, right: 359, top: 160, bottom: 204, width: 40, height: 44, x: 319, y: 160, toJSON() {} });
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(240);
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(600);
    vi.stubGlobal('innerWidth', 375);
    vi.stubGlobal('innerHeight', 375);
    try {
      render(<Harness />);
      fireEvent.click(screen.getByText('排序'));
      const menu = screen.getByRole('menu');
      const left = parseFloat(menu.style.left);
      const top = parseFloat(menu.style.top);
      const height = parseFloat(menu.style.maxHeight);
      expect(left).toBeGreaterThanOrEqual(12);
      expect(left + 240).toBeLessThanOrEqual(375 - 12);
      expect(top).toBeGreaterThanOrEqual(12);
      expect(top + height).toBeLessThanOrEqual(375 - 12);
      expect(height).toBeLessThan(600);
    } finally { vi.unstubAllGlobals(); }
  });

  it('打开后聚焦选中项，支持方向键，Escape 关闭并返回触发按钮', () => {
    render(<Harness />);
    const trigger = screen.getByText('排序');
    fireEvent.click(trigger);
    expect(screen.getByText('日期')).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    expect(screen.getByText('标题')).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(trigger).toHaveFocus();
  });
});
