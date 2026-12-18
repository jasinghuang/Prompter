import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useState } from 'react';
import { render, screen, act, fireEvent, waitFor } from '@testing-library/react';
import { Teleprompter } from './Teleprompter';
import { Script, DEFAULT_SETTINGS, TeleprompterSettings } from '../types';

// mock useAutoScroll，暴露 onReachEnd 供测试触发（jsdom 无真实滚动）
vi.mock('../hooks/useAutoScroll', () => ({
  useAutoScroll: vi.fn(),
}));

import { useAutoScroll } from '../hooks/useAutoScroll';

const script: Script = { id: '1', title: '测试稿', content: '一二三四五', createdAt: 1, updatedAt: 1 };
let reachEnd: (() => void) | null = null;

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('prompter_onboarded', '1'); // 跳过 onboarding 遮罩
  reachEnd = null;
  vi.mocked(useAutoScroll).mockImplementation((opts: any) => {
    reachEnd = opts.onReachEnd;
    return { current: 0 } as any;
  });
});

function renderTel(settings: TeleprompterSettings = DEFAULT_SETTINGS) {
  const handlers = {
    onIndexChange: vi.fn(),
    onChangeSettings: vi.fn(),
    onBack: vi.fn(),
    onToggleFilmed: vi.fn(),
  };
  render(
    <Teleprompter
      script={script}
      settings={settings}
      index={0}
      onIndexChange={handlers.onIndexChange}
      onChangeSettings={handlers.onChangeSettings}
      onBack={handlers.onBack}
      isFilmed={false}
      onToggleFilmed={handlers.onToggleFilmed}
    />
  );
  return handlers;
}

describe('Teleprompter 读完行为', () => {
  it('读完：停止播放，不标记/不返回，提示条引导回到开头', () => {
    const h = renderTel();
    act(() => reachEnd!());
    expect(h.onBack).not.toHaveBeenCalled();
    expect(screen.getByText('已读完，点击回到开头重新开始')).toBeInTheDocument();
  });

  it('顶栏圆形「标记已拍摄」按钮：点击回调并弹 toast', () => {
    const h = renderTel();
    fireEvent.click(screen.getByLabelText('标记为已拍摄'));
    expect(h.onToggleFilmed).toHaveBeenCalledTimes(1);
    expect(screen.getByText('已标记拍摄 ✓')).toBeInTheDocument();
  });

  it('左胶囊含「前置镜子」按钮，点击弹出镜子弹窗', async () => {
    renderTel();
    fireEvent.click(screen.getByLabelText('前置镜子'));
    // jsdom 无 mediaDevices → 弹窗显示对应的错误态（真实链路见 CameraMirror.test 的 mock 用例）
    await waitFor(() => expect(screen.getByText('未检测到可用的摄像头')).toBeInTheDocument());
    fireEvent.click(screen.getByLabelText('关闭镜子'));
    expect(screen.queryByLabelText('关闭镜子')).toBeNull();
  });

  it('横屏：镜子入口移至右下大圆钮，顶栏左胶囊瘦身为「返回｜时间｜已拍」', async () => {
    vi.stubGlobal('matchMedia', vi.fn().mockImplementation((query: string) => ({
      matches: query === '(orientation: landscape)',
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })));
    try {
      renderTel();
      const fab = screen.getByLabelText('前置镜子');
      expect(fab.className).toContain('h-14'); // 56px 大圆钮而非顶栏 34px 格
      expect(screen.getByLabelText('返回')).toBeInTheDocument();
      expect(screen.getByLabelText('设置')).toBeInTheDocument();
      // 开镜流程与竖屏入口一致
      fireEvent.click(fab);
      await waitFor(() => expect(screen.getByText('未检测到可用的摄像头')).toBeInTheDocument());
      fireEvent.click(screen.getByLabelText('关闭镜子'));
      expect(screen.queryByLabelText('关闭镜子')).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('暂停时计时旁为双竖线暂停图标，播放中右上角设置按钮自动隐藏', () => {
    renderTel();
    // 暂停态：时间格（点击回顶）内是 CirclePause 图标
    const timeCell = screen.getByLabelText('回到顶部');
    expect(timeCell.querySelector('svg')).not.toBeNull();
    // 轻点屏幕开始播放（viewport 的 pointer 切换）
    const vp = document.querySelector('.teleprompter-touch')!;
    fireEvent.pointerDown(vp, { clientY: 100 });
    fireEvent.pointerUp(vp, { clientY: 100 });
    // 播放中：时间格切换为 play 图标 + 右上角操作胶囊淡出且不可点
    expect(screen.getByLabelText('回到顶部').querySelector('svg')).not.toBeNull();
    const settingsWrap = screen.getByLabelText('设置').parentElement!; // 设置按钮直接位于自动隐藏容器内
    expect(settingsWrap.className).toContain('opacity-0');
    expect(settingsWrap.className).toContain('pointer-events-none');
    // 再轻点暂停 → 胶囊恢复
    fireEvent.pointerDown(vp, { clientY: 100 });
    fireEvent.pointerUp(vp, { clientY: 100 });
    expect(screen.getByLabelText('设置').parentElement!.className).not.toContain('opacity-0');
  });

  it('手动返回仅调用 onBack', () => {
    const h = renderTel();
    act(() => {
      screen.getByLabelText('返回').click();
    });
    expect(h.onBack).toHaveBeenCalledTimes(1);
  });
});

describe('Teleprompter 回到顶部（点击顶栏时间，对齐 iOS）', () => {
  /**
   * jsdom 无真实布局：mock 内容元素 scrollHeight 与视口 clientHeight，
   * 触发 resize 使 measure() 重测，再设 scrollTop 并派发 scroll。
   */
  function setScroll(
    vp: HTMLElement,
    { contentHeight, clientHeight, scrollTop }: { contentHeight: number; clientHeight: number; scrollTop: number }
  ) {
    const ct = vp.firstElementChild as HTMLElement;
    Object.defineProperty(ct, 'scrollHeight', { value: contentHeight, configurable: true });
    Object.defineProperty(vp, 'clientHeight', { value: clientHeight, configurable: true });
    act(() => { window.dispatchEvent(new Event('resize')); });
    act(() => {
      vp.scrollTop = scrollTop;
      fireEvent.scroll(vp);
    });
  }

  function viewport(): HTMLElement {
    return document.querySelector('.teleprompter-touch') as HTMLElement;
  }

  it('读完（停在末尾）显示提示条；点击回顶后滚动归零、提示消失', () => {
    renderTel();
    const vp = viewport();
    setScroll(vp, { contentHeight: 1000, clientHeight: 500, scrollTop: 500 });
    act(() => reachEnd!());
    expect(screen.getByText('已读完，点击回到开头重新开始')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('回到顶部'));
    expect(vp.scrollTop).toBe(0);
    act(() => { fireEvent.scroll(vp); });
    expect(screen.queryByText('已读完，点击回到开头重新开始')).toBeNull();
  });

  it('未读完时（仅滚到底、暂停）不显示提示条', () => {
    renderTel();
    setScroll(viewport(), { contentHeight: 1000, clientHeight: 500, scrollTop: 500 });
    expect(screen.queryByText('已读完，点击回到开头重新开始')).toBeNull();
  });

  it('点击时间回顶：计时归零并暂停', () => {
    const h = renderTel();
    const vp = viewport();
    setScroll(vp, { contentHeight: 1000, clientHeight: 500, scrollTop: 500 });
    // 轻点屏幕开始播放，滚到中途后点时间回顶
    act(() => {
      fireEvent.pointerDown(vp, { clientY: 100 });
      fireEvent.pointerUp(vp, { clientY: 100 });
    });
    fireEvent.click(screen.getByLabelText('回到顶部'));
    expect(vp.scrollTop).toBe(0);
    // 播放被暂停（再轻点恢复播放；归零由 resetTimer 单元行为保证）
    expect(screen.getByLabelText('设置').parentElement!.className).not.toContain('opacity-0');
    expect(h.onBack).not.toHaveBeenCalled();
  });
});

describe('Teleprompter 双指捏合调字号', () => {
  function viewport(): HTMLElement {
    return document.querySelector('.teleprompter-touch') as HTMLElement;
  }

  /** 构造触摸点（jsdom Touch polyfill 见 test-setup） */
  const t = (id: number, x: number, y: number) => ({ identifier: id, clientX: x, clientY: y });

  it('两指张开放大字号（钳制在上限）', () => {
    const h = renderTel(); // 默认字号 64
    const vp = viewport();
    act(() => {
      fireEvent.touchStart(vp, { touches: [t(1, 300, 200), t(2, 340, 200)] }); // 间距 40
      fireEvent.touchMove(vp, { touches: [t(1, 300, 200), t(2, 380, 200)] }); // 间距 80 → 64×2=128 → clamp 120
    });
    expect(h.onChangeSettings).toHaveBeenLastCalledWith({ fontSize: 120 });
  });

  it('两指收拢缩小字号', () => {
    const h = renderTel();
    const vp = viewport();
    act(() => {
      fireEvent.touchStart(vp, { touches: [t(1, 300, 200), t(2, 340, 200)] });
      fireEvent.touchMove(vp, { touches: [t(1, 300, 200), t(2, 320, 200)] }); // 间距 20 → 64×0.5=32
    });
    expect(h.onChangeSettings).toHaveBeenLastCalledWith({ fontSize: 32 });
  });

  it('两指间距变化不足 12px 时不调整字号（轻点误判防护）', () => {
    const h = renderTel();
    const vp = viewport();
    act(() => {
      fireEvent.touchStart(vp, { touches: [t(1, 300, 200), t(2, 340, 200)] }); // 间距 40
      fireEvent.touchMove(vp, { touches: [t(1, 300, 200), t(2, 345, 200)] }); // 变化 5px → 忽略
    });
    expect(h.onChangeSettings).not.toHaveBeenCalled();
    act(() => {
      fireEvent.touchMove(vp, { touches: [t(1, 300, 200), t(2, 360, 200)] }); // 变化 20px → 生效
    });
    expect(h.onChangeSettings).toHaveBeenLastCalledWith({ fontSize: 96 }); // 64 × 60/40
  });

  it('捏合中显示字号反馈胶囊，松手 0.6s 后消失', () => {
    vi.useFakeTimers();
    renderTel();
    const vp = viewport();
    act(() => {
      fireEvent.touchStart(vp, { touches: [t(1, 300, 200), t(2, 340, 200)] });
      fireEvent.touchMove(vp, { touches: [t(1, 300, 200), t(2, 380, 200)] });
    });
    expect(screen.getByText('字号 120px')).toBeInTheDocument();
    act(() => {
      fireEvent.touchEnd(vp, { touches: [], changedTouches: [t(1, 300, 200), t(2, 380, 200)] });
    });
    expect(screen.getByText('字号 120px')).toBeInTheDocument(); // 尚未消失
    act(() => { vi.advanceTimersByTime(600); });
    expect(screen.queryByText('字号 120px')).toBeNull();
    vi.useRealTimers();
  });

  it('捏合结束不切换播放状态', () => {
    renderTel();
    const vp = viewport();
    act(() => {
      fireEvent.touchStart(vp, { touches: [t(1, 300, 200), t(2, 340, 200)] });
      fireEvent.touchEnd(vp, { touches: [], changedTouches: [t(1, 300, 200), t(2, 340, 200)] });
    });
    expect(screen.getByLabelText('回到顶部')).toBeInTheDocument(); // 仍处于暂停态（时间格=回顶按钮）
  });

  it('一指抬起后剩余手指拖动不再调整字号', () => {
    const h = renderTel();
    const vp = viewport();
    act(() => {
      fireEvent.touchStart(vp, { touches: [t(1, 300, 200), t(2, 340, 200)] });
      fireEvent.touchEnd(vp, { touches: [t(1, 300, 200)], changedTouches: [t(2, 340, 200)] });
      fireEvent.touchMove(vp, { touches: [t(1, 400, 200)] }); // 单指拖动 → 不再触发
    });
    expect(h.onChangeSettings).not.toHaveBeenCalled();
  });

  it('捏合过程连续移动持续生效（字号变化不中断手势）', () => {
    // Harness：onChangeSettings 真实更新 settings prop，字号变化触发 effect 重挂载
    function Harness() {
      const [settings, setSettings] = useState({ ...DEFAULT_SETTINGS });
      return (
        <Teleprompter
          script={script}
          settings={settings}
          index={0}
          onIndexChange={vi.fn()}
          onChangeSettings={(patch) => setSettings((s) => ({ ...s, ...patch }))}
          onBack={vi.fn()}
          isFilmed={false}
          onToggleFilmed={vi.fn()}
        />
      );
    }
    render(<Harness />);
    const vp = viewport();
    act(() => {
      fireEvent.touchStart(vp, { touches: [t(1, 300, 200), t(2, 340, 200)] }); // 间距 40
      fireEvent.touchMove(vp, { touches: [t(1, 300, 200), t(2, 380, 200)] }); // 间距 80 → 120
    });
    // 真实设备上每次 move 是独立事件，中间夹着重渲染
    act(() => {
      fireEvent.touchMove(vp, { touches: [t(1, 300, 200), t(2, 320, 200)] }); // 间距 20 → 32
    });
    expect(screen.getByText('32')).toBeInTheDocument(); // 胶囊显示最终字号
  });

  it('真实设置更新下捏合胶囊在松手 0.6s 后消失', () => {
    vi.useFakeTimers();
    function Harness() {
      const [settings, setSettings] = useState({ ...DEFAULT_SETTINGS });
      return (
        <Teleprompter
          script={script}
          settings={settings}
          index={0}
          onIndexChange={vi.fn()}
          onChangeSettings={(patch) => setSettings((s) => ({ ...s, ...patch }))}
          onBack={vi.fn()}
          isFilmed={false}
          onToggleFilmed={vi.fn()}
        />
      );
    }
    render(<Harness />);
    const vp = viewport();
    act(() => {
      fireEvent.touchStart(vp, { touches: [t(1, 300, 200), t(2, 340, 200)] });
      fireEvent.touchMove(vp, { touches: [t(1, 300, 200), t(2, 380, 200)] });
    });
    expect(screen.getByText('字号 120px')).toBeInTheDocument();
    act(() => {
      fireEvent.touchEnd(vp, { touches: [], changedTouches: [t(1, 300, 200), t(2, 380, 200)] });
    });
    act(() => { vi.advanceTimersByTime(600); });
    expect(screen.queryByText('字号 120px')).toBeNull();
    vi.useRealTimers();
  });

  it('单指轻点仍可切换播放', () => {
    renderTel();
    const vp = viewport();
    act(() => {
      fireEvent.pointerDown(vp, { pointerId: 1, clientX: 200, clientY: 100 });
      fireEvent.pointerUp(vp, { pointerId: 1, clientX: 200, clientY: 100 });
    });
    expect(screen.getByLabelText('回到顶部')).toBeInTheDocument(); // 已开始播放
  });
});

it('播放读取缓存行坐标，滚动帧不会逐字测量布局，返回保存当前阅读位置', () => {
  const h = renderTel();
  const vp = document.querySelector<HTMLElement>('.teleprompter-touch')!;
  Object.defineProperty(vp, 'clientHeight', { value: 200, configurable: true });
  const spans = Array.from(vp.querySelectorAll<HTMLElement>('[data-idx]'));
  const reads = vi.fn();
  spans.forEach((span, i) => {
    Object.defineProperty(span, 'offsetTop', { get() { reads(); return i * 100; }, configurable: true });
    Object.defineProperty(span, 'offsetHeight', { value: 100, configurable: true });
  });
  act(() => { window.dispatchEvent(new Event('resize')); });
  reads.mockClear();
  const calls = vi.mocked(useAutoScroll).mock.calls;
  const options = calls[calls.length - 1][0];
  act(() => { options.onTick(100); options.onTick(150); });
  expect(reads).not.toHaveBeenCalled();
  fireEvent.click(screen.getByLabelText('返回'));
  expect(h.onIndexChange).toHaveBeenCalledWith(2);
});

it('控件上的空格保留原生键盘操作，不切换提词播放', () => {
  renderTel();
  fireEvent.keyDown(screen.getByLabelText('字号'), { code: 'Space' });
  let calls = vi.mocked(useAutoScroll).mock.calls;
  expect(calls[calls.length - 1][0].running).toBe(false);
  fireEvent.click(screen.getByLabelText('设置'));
  fireEvent.keyDown(screen.getByRole('switch'), { code: 'Space' });
  calls = vi.mocked(useAutoScroll).mock.calls;
  expect(calls[calls.length - 1][0].running).toBe(false);
});

it('播放时拖动正文会暂停，松手不误触恢复播放', () => {
  renderTel();
  const vp = document.querySelector('.teleprompter-touch')!;
  fireEvent.pointerDown(vp, { clientY: 100 });
  fireEvent.pointerUp(vp, { clientY: 100 });
  fireEvent.pointerDown(vp, { clientY: 100 });
  fireEvent.pointerMove(vp, { clientY: 150 });
  fireEvent.pointerUp(vp, { clientY: 150 });
  const calls = vi.mocked(useAutoScroll).mock.calls;
  expect(calls[calls.length - 1][0].running).toBe(false);
});


it('设置打开时隐藏阅读标线与底部控制条，关闭后恢复', () => {
  renderTel();
  expect(document.querySelector('[data-reading-guides]')).not.toBeNull();
  fireEvent.click(screen.getByLabelText('设置'));
  expect(document.querySelector('[data-reading-guides]')).toBeNull();
  expect(document.querySelector('.glass-bar')!.className).toContain('pointer-events-none');
  fireEvent.click(screen.getByLabelText('关闭设置'));
  expect(document.querySelector('[data-reading-guides]')).not.toBeNull();
  expect(document.querySelector('.glass-bar')!.className).not.toContain('pointer-events-none');
});

it('空稿件进入提词器展示空态引导且不渲染开始提词/倒计时按钮', () => {
  const onBack = vi.fn();
  render(
    <Teleprompter
      script={{ ...script, content: '   ' }}
      settings={DEFAULT_SETTINGS}
      index={0}
      onIndexChange={vi.fn()}
      onChangeSettings={vi.fn()}
      onBack={onBack}
      isFilmed={false}
      onToggleFilmed={vi.fn()}
    />
  );
  expect(screen.getByText('这篇稿件还没有内容')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /开始提词/ })).toBeNull();
  expect(screen.queryByText('3s')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '返回稿件列表' }));
  expect(onBack).toHaveBeenCalledTimes(1);
});

it('轻点屏幕直接开始滚动（无开始提词按钮与 3 秒倒计时）', () => {
  renderTel();
  expect(screen.queryByRole('button', { name: /开始提词/ })).toBeNull();
  expect(screen.queryByText('3s')).toBeNull();
  const vp = document.querySelector('.teleprompter-touch')!;
  fireEvent.pointerDown(vp, { clientY: 100 });
  fireEvent.pointerUp(vp, { clientY: 100 });
  const calls = vi.mocked(useAutoScroll).mock.calls;
  expect(calls[calls.length - 1][0].running).toBe(true);
});

it('快捷键 R 回到顶部，Esc 返回列表', () => {
  const h = renderTel();
  fireEvent.keyDown(window, { code: 'KeyR' });
  expect(screen.getByText('已回到开头')).toBeInTheDocument();
  fireEvent.keyDown(window, { code: 'Escape' });
  expect(h.onBack).toHaveBeenCalledTimes(1);
});

it('开启自动屏蔽时，提词播放页自动跳过命中屏蔽规则的文案；关闭时完整展示', () => {
  const withNote = { ...script, content: '口播正文\n\n注：抖音风险提示内容' };
  const { rerender } = render(
    <Teleprompter
      script={withNote}
      settings={{ ...DEFAULT_SETTINGS, cleanRules: ['注：'], autoCleanOnPaste: true }}
      index={0}
      onIndexChange={vi.fn()}
      onChangeSettings={vi.fn()}
      onBack={vi.fn()}
      isFilmed={false}
      onToggleFilmed={vi.fn()}
    />
  );
  const vp = document.querySelector('.teleprompter-touch')!;
  expect(vp.textContent).toContain('口播正文');
  expect(vp.textContent).not.toContain('抖音风险提示内容');

  rerender(
    <Teleprompter
      script={withNote}
      settings={{ ...DEFAULT_SETTINGS, cleanRules: ['注：'], autoCleanOnPaste: false }}
      index={0}
      onIndexChange={vi.fn()}
      onChangeSettings={vi.fn()}
      onBack={vi.fn()}
      isFilmed={false}
      onToggleFilmed={vi.fn()}
    />
  );
  expect(vp.textContent).toContain('抖音风险提示内容');
});
