import { describe, it, expect, vi } from 'vitest';
import { render, fireEvent, screen, within, act } from '@testing-library/react';
import { ScriptList } from './ScriptList';
import { Script } from '../types';

const scripts: Script[] = [
  { id: '1', title: '视频脚本', content: '今天介绍产品', createdAt: 1, updatedAt: 100 },
  { id: '2', title: '会议发言', content: '各位同事好', createdAt: 1, updatedAt: 200 },
];

describe('ScriptList', () => {
  it('渲染所有稿件标题', () => {
    render(
      <ScriptList scripts={scripts} filmedIds={new Set()} onToggleFilmed={() => {}} onOpen={() => {}} onEdit={() => {}} onDelete={() => {}} onCreate={() => {}} />
    );
    expect(screen.getByText('视频脚本')).toBeInTheDocument();
    expect(screen.getByText('会议发言')).toBeInTheDocument();
  });

  it('长按卡片 500ms 进入多选并选中该卡；多选中点击切换选中而非打开', () => {
    vi.useFakeTimers();
    try {
      const onOpen = vi.fn();
      render(
        <ScriptList scripts={scripts} filmedIds={new Set()} onOpen={onOpen} onEdit={() => {}} onDelete={() => {}} onCreate={() => {}} onToggleFilmed={() => {}} />
      );
      const card = screen.getByTestId('content-1').parentElement!;
      fireEvent.pointerDown(card, { clientX: 100, clientY: 50 });
      act(() => { vi.advanceTimersByTime(520); });
      fireEvent.pointerUp(card);
      // 多选栏出现，首卡已选中
      expect(screen.getByText('已选 1 篇')).toBeInTheDocument();
      // 长按后的 click 被抑制
      fireEvent.click(screen.getByText('视频脚本'));
      expect(onOpen).not.toHaveBeenCalled();
      // 点击另一张卡 = 切换选中
      fireEvent.click(screen.getByText('会议发言'));
      expect(screen.getByText('已选 2 篇')).toBeInTheDocument();
      expect(onOpen).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('多选：全选 → 确认批量删除 → onBatchDelete 收到全部 id 并退出多选', () => {
    const onBatchDelete = vi.fn();
    render(
      <ScriptList scripts={scripts} filmedIds={new Set()} onBatchDelete={onBatchDelete} onOpen={() => {}} onEdit={() => {}} onDelete={() => {}} onCreate={() => {}} onToggleFilmed={() => {}} />
    );
    // 直接渲染进多选态不可行（内部状态），用长按路径进入
    vi.useFakeTimers();
    const card = screen.getByTestId('content-1').parentElement!;
    fireEvent.pointerDown(card, { clientX: 100, clientY: 50 });
    act(() => { vi.advanceTimersByTime(520); });
    fireEvent.pointerUp(card);
    vi.useRealTimers();
    fireEvent.click(screen.getByText('全选'));
    expect(screen.getByText('已选 2 篇')).toBeInTheDocument();
    fireEvent.click(screen.getByText(/删除所选 2/));
    fireEvent.click(screen.getByText('确认删除'));
    expect(onBatchDelete).toHaveBeenCalledWith(['1', '2']);
    // 退出多选：多选栏消失
    expect(screen.queryByText('全选')).toBeNull();
  });

  it('多选：批量移动弹层应用到全部选中项', () => {
    const onMoveToFolder = vi.fn();
    render(
      <ScriptList scripts={[{ ...scripts[0], folder: '甲' }, { ...scripts[1] }]} filmedIds={new Set()} onMoveToFolder={onMoveToFolder} onOpen={() => {}} onEdit={() => {}} onDelete={() => {}} onCreate={() => {}} onToggleFilmed={() => {}} />
    );
    vi.useFakeTimers();
    const card = screen.getByTestId('content-2').parentElement!;
    fireEvent.pointerDown(card, { clientX: 100, clientY: 50 });
    act(() => { vi.advanceTimersByTime(520); });
    fireEvent.pointerUp(card);
    vi.useRealTimers();
    fireEvent.click(screen.getByText('视频脚本')); // 选中另一张（scripts[0]）
    fireEvent.click(screen.getByText('移动到文件夹'));
    const sheet = screen.getByTestId('folder-sheet');
    expect(screen.getByText('移动 2 篇到文件夹')).toBeInTheDocument();
    fireEvent.click(within(sheet).getByText('甲'));
    expect(onMoveToFolder).toHaveBeenCalledWith('1', '甲');
    expect(onMoveToFolder).toHaveBeenCalledWith('2', '甲');
    expect(screen.queryByTestId('folder-sheet')).toBeNull(); // 完成后退出
  });

  it('卡片有点按反馈（active 轻缩放）', () => {
    render(
      <ScriptList scripts={scripts} filmedIds={new Set()} onToggleFilmed={() => {}} onOpen={() => {}} onEdit={() => {}} onDelete={() => {}} onCreate={() => {}} />
    );
    expect(screen.getByTestId('content-1').parentElement!.className).toContain('active:scale-[0.96]');
  });

  it('highlightId 指定的卡片带「最近打开」高亮（静态金边）', () => {
    render(
      <ScriptList scripts={scripts} filmedIds={new Set()} highlightId="2" onToggleFilmed={() => {}} onOpen={() => {}} onEdit={() => {}} onDelete={() => {}} onCreate={() => {}} />
    );
    const card2 = screen.getByTestId('content-2').parentElement!;
    expect(card2.className).toContain('border-accent/45');
    const card1 = screen.getByTestId('content-1').parentElement!;
    expect(card1.className).not.toContain('border-accent/45');
  });

  it('卡片显示字数与预计口播时长（按传入速度估算）', () => {
    render(
      <ScriptList scripts={scripts} filmedIds={new Set()} speed={160} onToggleFilmed={() => {}} onOpen={() => {}} onEdit={() => {}} onDelete={() => {}} onCreate={() => {}} />
    );
    // 「今天介绍产品」6 个可读字 @ 160 字/分 → 2.25s → 向下取整 00:02
    expect(screen.getByText('6字')).toBeInTheDocument();
    expect(screen.getByText(/约00:02/)).toBeInTheDocument();
  });

  it('不再显示搜索框，直接展示稿件', () => {
    render(
      <ScriptList scripts={scripts} filmedIds={new Set()} onToggleFilmed={() => {}} onOpen={() => {}} onEdit={() => {}} onDelete={() => {}} onCreate={() => {}} />
    );
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.getByText('视频脚本')).toBeInTheDocument();
    expect(screen.getByText('会议发言')).toBeInTheDocument();
  });

  it('新建按钮调用 onCreate', () => {
    const onCreate = vi.fn();
    render(
      <ScriptList scripts={scripts} filmedIds={new Set()} onToggleFilmed={() => {}} onOpen={() => {}} onEdit={() => {}} onDelete={() => {}} onCreate={onCreate} />
    );
    fireEvent.click(screen.getByRole('button', { name: /新建稿件/ }));
    expect(onCreate).toHaveBeenCalled();
  });

  it('卡片点击调用 onOpen', () => {
    const onOpen = vi.fn();
    render(
      <ScriptList scripts={scripts} filmedIds={new Set()} onToggleFilmed={() => {}} onOpen={onOpen} onEdit={() => {}} onDelete={() => {}} onCreate={() => {}} />
    );
    fireEvent.click(screen.getByText('视频脚本'));
    expect(onOpen).toHaveBeenCalledWith('1');
  });

  it('删除按钮触发退场动画，动画结束后才调用 onDelete（无确认弹窗）', () => {
    const onDelete = vi.fn();
    render(
      <ScriptList scripts={scripts} filmedIds={new Set()} onToggleFilmed={() => {}} onOpen={() => {}} onEdit={() => {}} onDelete={onDelete} onCreate={() => {}} />
    );
    fireEvent.click(screen.getByTestId('delete-1'));
    // 退场动画播放中，尚未真正删除
    expect(onDelete).not.toHaveBeenCalled();
    fireEvent(screen.getByTestId('content-1').parentElement!, new Event('animationend', { bubbles: true }));
    expect(onDelete).toHaveBeenCalledWith('1');
    expect(screen.queryByText('确认删除')).toBeNull();
  });

  it('左滑越过 -130 松手进入退场动画，结束后删除（无弹窗）', () => {
    const onDelete = vi.fn();
    render(
      <ScriptList scripts={scripts} filmedIds={new Set()} onToggleFilmed={() => {}} onOpen={() => {}} onEdit={() => {}} onDelete={onDelete} onCreate={() => {}} />
    );
    const card = screen.getByTestId('content-1').parentElement!;
    fireEvent.touchStart(card, { touches: [{ clientX: 160, clientY: 50 }] });
    fireEvent.touchMove(card, { touches: [{ clientX: 10, clientY: 50 }] }); // dx = -150
    fireEvent.touchEnd(card);
    expect(onDelete).not.toHaveBeenCalled(); // 等待退场动画
    fireEvent(card, new Event('animationend', { bubbles: true }));
    expect(onDelete).toHaveBeenCalledWith('1');
    expect(screen.queryByText('确认删除')).toBeNull();
  });

  it('左滑未越过 -130 松手不删除', () => {
    const onDelete = vi.fn();
    render(
      <ScriptList scripts={scripts} filmedIds={new Set()} onToggleFilmed={() => {}} onOpen={() => {}} onEdit={() => {}} onDelete={onDelete} onCreate={() => {}} />
    );
    const card = screen.getByTestId('content-1').parentElement!;
    fireEvent.touchStart(card, { touches: [{ clientX: 100, clientY: 50 }] });
    fireEvent.touchMove(card, { touches: [{ clientX: 30, clientY: 50 }] }); // dx = -70
    fireEvent.touchEnd(card);
    expect(onDelete).not.toHaveBeenCalled();
  });

  it('清空全部按钮调用 onDeleteAll（含确认）', () => {
    const onDeleteAll = vi.fn();
    render(
      <ScriptList scripts={scripts} filmedIds={new Set()} onToggleFilmed={() => {}} onOpen={() => {}} onEdit={() => {}} onDelete={() => {}} onCreate={() => {}} onDeleteAll={onDeleteAll} />
    );
    fireEvent.click(screen.getByLabelText('更多操作'));
    fireEvent.click(screen.getByRole('menuitem', { name: '清空全部稿件' }));
    fireEvent.click(screen.getByText('确认清空'));
    expect(onDeleteAll).toHaveBeenCalled();
  });

  it('空状态显示引导', () => {
    render(
      <ScriptList scripts={[]} filmedIds={new Set()} onToggleFilmed={() => {}} onOpen={() => {}} onEdit={() => {}} onDelete={() => {}} onCreate={() => {}} />
    );
    expect(screen.getByText(/暂无稿件/)).toBeInTheDocument();
  });

  it('滑动中内容层不透明背景（修复重叠），静止时透明', () => {
    render(
      <ScriptList scripts={scripts} filmedIds={new Set()} onToggleFilmed={() => {}} onOpen={() => {}} onEdit={() => {}} onDelete={() => {}} onCreate={() => {}} />
    );
    const contentLayer = screen.getByTestId('content-1');
    // 静止：无内联背景
    expect(contentLayer.style.background).toBe('');
    // 模拟左滑（dx = 50 → 10 = -40）
    const card = contentLayer.parentElement!;
    fireEvent.touchStart(card, { touches: [{ clientX: 50, clientY: 50 }] });
    fireEvent.touchMove(card, { touches: [{ clientX: 10, clientY: 50 }] });
    expect(contentLayer.style.background).not.toBe('');
  });

  it('右滑标记调用 onToggleFilmed', () => {
    const onToggleFilmed = vi.fn();
    render(
      <ScriptList scripts={scripts} filmedIds={new Set()} onToggleFilmed={onToggleFilmed} onOpen={() => {}} onEdit={() => {}} onDelete={() => {}} onCreate={() => {}} />
    );
    const card = screen.getByTestId('content-1').parentElement!;
    fireEvent.touchStart(card, { touches: [{ clientX: 50, clientY: 50 }] });
    fireEvent.touchMove(card, { touches: [{ clientX: 120, clientY: 50 }] }); // dx = 70
    fireEvent.touchEnd(card);
    expect(onToggleFilmed).toHaveBeenCalledWith('1');
  });

  it('filmedIds 受控：已标记稿件显示绿标', () => {
    render(
      <ScriptList scripts={scripts} filmedIds={new Set(['1'])} onToggleFilmed={() => {}} onOpen={() => {}} onEdit={() => {}} onDelete={() => {}} onCreate={() => {}} />
    );
    // 已拍摄稿件标题带 line-through
    const title = screen.getByText('视频脚本');
    expect(title.closest('h3')!.className).toContain('line-through');
  });

  it('排序偏好持久化到 localStorage', () => {
    render(
      <ScriptList scripts={scripts} filmedIds={new Set()} onToggleFilmed={() => {}} onOpen={() => {}} onEdit={() => {}} onDelete={() => {}} onCreate={() => {}} onDeleteAll={() => {}} />
    );
    fireEvent.click(screen.getByRole('button', { name: '标题' }));
    const stored = JSON.parse(localStorage.getItem('prompter_sort')!);
    expect(stored.sort).toBe('title');
    expect(stored.asc).toBe(false);
  });

  it('从 localStorage 恢复排序偏好（读路径）', () => {
    localStorage.setItem('prompter_sort', JSON.stringify({ sort: 'chars', asc: true }));
    render(
      <ScriptList scripts={scripts} filmedIds={new Set()} onToggleFilmed={() => {}} onOpen={() => {}} onEdit={() => {}} onDelete={() => {}} onCreate={() => {}} onDeleteAll={() => {}} />
    );
    // 直出按钮中「字数」处于选中态且指示「升序」
    const charsBtn = screen.getByRole('button', { name: '字数 升序' });
    expect(charsBtn).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: '日期' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('排序记忆在组件重新挂载后保留（往返测试）', () => {
    const { unmount } = render(
      <ScriptList scripts={scripts} filmedIds={new Set()} onToggleFilmed={() => {}} onOpen={() => {}} onEdit={() => {}} onDelete={() => {}} onCreate={() => {}} onDeleteAll={() => {}} />
    );
    // 切换到标题排序
    fireEvent.click(screen.getByRole('button', { name: '标题' }));
    unmount();

    // 重新挂载 — 模拟返回页面
    render(
      <ScriptList scripts={scripts} filmedIds={new Set()} onToggleFilmed={() => {}} onOpen={() => {}} onEdit={() => {}} onDelete={() => {}} onCreate={() => {}} onDeleteAll={() => {}} />
    );
    expect(screen.getByRole('button', { name: '标题 降序' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('星标稿件稳定置顶（组内保持日期排序）', () => {
    const starredScripts: Script[] = [
      { ...scripts[0] }, // id 1, updatedAt 100（新）
      { ...scripts[1], starred: true }, // id 2, updatedAt 200（旧但星标）
    ];
    render(
      <ScriptList scripts={starredScripts} filmedIds={new Set()} onToggleFilmed={() => {}} onOpen={() => {}} onEdit={() => {}} onDelete={() => {}} onCreate={() => {}} />
    );
    const first = document.querySelector('[data-testid^="content-"]')!.textContent!;
    expect(first).toContain('会议发言'); // 星标的在前
  });

  it('点击星标按钮回调 onToggleStar', () => {
    const onToggleStar = vi.fn();
    render(
      <ScriptList scripts={scripts} filmedIds={new Set()} onToggleStar={onToggleStar} onToggleFilmed={() => {}} onOpen={() => {}} onEdit={() => {}} onDelete={() => {}} onCreate={() => {}} />
    );
    // 卡片星标按钮（aria-label，避开 chips 行的「星标」文本）
    fireEvent.click(screen.getAllByLabelText('星标')[0]);
    expect(onToggleStar).toHaveBeenCalledWith('1');
  });

  it('已拍摄沉底、星标（未拍）置顶，层内保持日期排序；星标+已拍摄同样沉底', () => {
    const data: Script[] = [
      { id: '1', title: '普通新', content: '', createdAt: 3, updatedAt: 3 },
      { id: '2', title: '已拍新', content: '', createdAt: 4, updatedAt: 4 },
      { id: '3', title: '星标旧', content: '', createdAt: 1, updatedAt: 1, starred: true },
      { id: '4', title: '星标已拍', content: '', createdAt: 2, updatedAt: 2, starred: true },
    ];
    render(
      <ScriptList scripts={data} filmedIds={new Set(['2', '4'])} onToggleFilmed={() => {}} onOpen={() => {}} onEdit={() => {}} onDelete={() => {}} onCreate={() => {}} />
    );
    const order = [...document.querySelectorAll('[data-testid^="content-"]')].map((el) => el.getAttribute('data-testid'));
    // 星标未拍(3) → 普通未拍(1) → 已拍星标(4) → 已拍(2)（已拍整体沉底，层内星标优先）
    expect(order).toEqual(['content-3', 'content-1', 'content-4', 'content-2']);
  });

  it('筛选菜单从稿件派生文件夹，点选后只显示该文件夹的稿件', () => {
    const foldered: Script[] = [
      { ...scripts[0], folder: '口播' },
      { ...scripts[1] },
    ];
    render(
      <ScriptList scripts={foldered} filmedIds={new Set()} onToggleFilmed={() => {}} onOpen={() => {}} onEdit={() => {}} onDelete={() => {}} onCreate={() => {}} />
    );
    fireEvent.click(screen.getByLabelText('筛选'));
    fireEvent.click(screen.getByRole('menuitemradio', { name: '口播' }));
    expect(screen.getByText('视频脚本')).toBeInTheDocument();
    expect(screen.queryByText('会议发言')).toBeNull();
    // 切回全部恢复
    fireEvent.click(screen.getByLabelText('筛选'));
    fireEvent.click(screen.getByRole('menuitemradio', { name: '全部稿件' }));
    expect(screen.getByText('会议发言')).toBeInTheDocument();
  });

  it('星标过滤只显示星标稿件', () => {
    const starredScripts: Script[] = [
      { ...scripts[0] },
      { ...scripts[1], starred: true },
    ];
    render(
      <ScriptList scripts={starredScripts} filmedIds={new Set()} onToggleFilmed={() => {}} onOpen={() => {}} onEdit={() => {}} onDelete={() => {}} onCreate={() => {}} />
    );
    fireEvent.click(screen.getByLabelText('筛选'));
    fireEvent.click(screen.getByRole('menuitemradio', { name: '星标稿件' }));
    expect(screen.getByText('会议发言')).toBeInTheDocument();
    expect(screen.queryByText('视频脚本')).toBeNull();
  });

  it('筛选触发器显示当前范围名与可见计数，选择文件夹后同步更新', () => {
    const foldered: Script[] = [
      { ...scripts[0], folder: '口播' },
      { ...scripts[1] },
    ];
    render(
      <ScriptList scripts={foldered} filmedIds={new Set()} onToggleFilmed={() => {}} onOpen={() => {}} onEdit={() => {}} onDelete={() => {}} onCreate={() => {}} />
    );
    const trigger = screen.getByLabelText('筛选');
    expect(trigger).toHaveTextContent('全部稿件');
    expect(trigger).toHaveTextContent('2');
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole('menuitemradio', { name: '口播' }));
    const updated = screen.getByLabelText('筛选');
    expect(updated).toHaveTextContent('口播');
    expect(updated).toHaveTextContent('1');
  });

  it('直出排序按钮：点选切换依据，再次点击已选切换升降序', () => {
    render(
      <ScriptList scripts={scripts} filmedIds={new Set()} onToggleFilmed={() => {}} onOpen={() => {}} onEdit={() => {}} onDelete={() => {}} onCreate={() => {}} />
    );
    const order = () => [...document.querySelectorAll('[data-testid^="content-"]')].map((el) => el.getAttribute('data-testid'));
    // 点击「标题」→ 标题降序：「视频脚本」在前（拼音序大于「会议发言」）
    fireEvent.click(screen.getByRole('button', { name: '标题' }));
    expect(screen.getByRole('button', { name: '标题 降序' })).toHaveAttribute('aria-pressed', 'true');
    expect(order()).toEqual(['content-1', 'content-2']);
    // 再次点击「标题」→ 切换为升序
    fireEvent.click(screen.getByRole('button', { name: '标题 降序' }));
    expect(screen.getByRole('button', { name: '标题 升序' })).toHaveAttribute('aria-pressed', 'true');
    expect(order()).toEqual(['content-2', 'content-1']);
    // 切换到「字数」→ 默认降序（6字 在 5字 前）
    fireEvent.click(screen.getByRole('button', { name: '字数' }));
    expect(screen.getByRole('button', { name: '字数 降序' })).toHaveAttribute('aria-pressed', 'true');
    expect(order()).toEqual(['content-1', 'content-2']);
  });

  it('菜单点击外部关闭，选择后自动关闭', () => {
    render(
      <ScriptList scripts={scripts} filmedIds={new Set()} onToggleFilmed={() => {}} onOpen={() => {}} onEdit={() => {}} onDelete={() => {}} onCreate={() => {}} />
    );
    fireEvent.click(screen.getByLabelText('筛选'));
    expect(screen.getByRole('menu')).toBeInTheDocument();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('menu')).toBeNull();
    // 选择后也关闭
    fireEvent.click(screen.getByLabelText('筛选'));
    fireEvent.click(screen.getByRole('menuitemradio', { name: '全部稿件' }));
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('卡片文件夹按钮打开移动弹层并回调 onMoveToFolder', () => {
    const onMoveToFolder = vi.fn();
    render(
      <ScriptList scripts={[{ ...scripts[0], folder: '口播' }, { ...scripts[1], folder: 'vlog' }]} filmedIds={new Set()} onMoveToFolder={onMoveToFolder} onToggleFilmed={() => {}} onOpen={() => {}} onEdit={() => {}} onDelete={() => {}} onCreate={() => {}} />
    );
    fireEvent.click(screen.getAllByLabelText('移动到文件夹')[0]);
    const sheet = screen.getByTestId('folder-sheet');
    expect(within(sheet).getByText('移动到文件夹')).toBeInTheDocument();
    // 移到 vlog（sheet 内选项，避开 chips 行同名元素）
    fireEvent.click(within(sheet).getByText('vlog'));
    expect(onMoveToFolder).toHaveBeenCalledWith('1', 'vlog');
    // 弹层关闭
    expect(screen.queryByTestId('folder-sheet')).toBeNull();
  });

  it('移动弹层内新建文件夹：创建后把稿件移入并出现 chips', () => {
    const onMoveToFolder = vi.fn();
    render(
      <ScriptList scripts={scripts} filmedIds={new Set()} onMoveToFolder={onMoveToFolder} onToggleFilmed={() => {}} onOpen={() => {}} onEdit={() => {}} onDelete={() => {}} onCreate={() => {}} />
    );
    fireEvent.click(screen.getAllByLabelText('移动到文件夹')[0]);
    const sheet = screen.getByTestId('folder-sheet');
    fireEvent.click(within(sheet).getByText('＋ 新建文件夹…'));
    fireEvent.change(screen.getByPlaceholderText('文件夹名称'), { target: { value: '带货' } });
    fireEvent.click(screen.getByText('创建'));
    expect(onMoveToFolder).toHaveBeenCalledWith('1', '带货');
    expect(screen.queryByTestId('folder-sheet')).toBeNull();
  });
});

describe('ScriptList regressions', () => {
  const props = { filmedIds: new Set<string>(), onToggleFilmed: vi.fn(), onOpen: vi.fn(), onEdit: vi.fn(), onDelete: vi.fn(), onCreate: vi.fn() };

  it('默认日期降序为最新在前，再次点击切换升序后最旧在前', () => {
    render(<ScriptList {...props} scripts={[{ ...scripts[0], createdAt: 1 }, { ...scripts[1], createdAt: 2 }]} />);
    const order = () => screen.getAllByTestId(/^content-/).map((el) => el.dataset.testid);
    expect(order()).toEqual(['content-2', 'content-1']);
    fireEvent.click(screen.getByRole('button', { name: '日期 降序' }));
    expect(order()).toEqual(['content-1', 'content-2']);
  });

  it('打开和关闭筛选菜单不会重新测量或中断卡片排列动画', () => {
    let measurements = 0;
    const top = vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
      measurements++;
      return this.parentElement?.classList.contains('grid') ? Array.from(this.parentElement.children).indexOf(this) * 200 : 0;
    });
    const animate = vi.fn(() => ({ cancel: vi.fn() }));
    Object.defineProperty(HTMLElement.prototype, 'animate', { value: animate, configurable: true });
    try {
      render(<ScriptList {...props} scripts={[{ ...scripts[0], createdAt: 1 }, { ...scripts[1], createdAt: 2 }]} />);
      measurements = 0;
      fireEvent.click(screen.getByLabelText('筛选'));
      expect(measurements).toBe(0);
      fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
      expect(measurements).toBe(0);
      fireEvent.click(screen.getByRole('button', { name: '日期 降序' }));
      expect(animate).toHaveBeenCalledTimes(2);
      const firstFrames = animate.mock.calls[0] as unknown as [Keyframe[]];
      expect(firstFrames[0][0].transform).toBe('translate(0px, 200px)');
      measurements = 0;
      fireEvent.click(screen.getByLabelText('筛选'));
      fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
      expect(measurements).toBe(0);
      expect(animate).toHaveBeenCalledTimes(2);
    } finally {
      top.mockRestore();
      delete (HTMLElement.prototype as Partial<HTMLElement>).animate;
    }
  });
});

describe('带类型的稿件筛选', () => {
  const data: Script[] = [
    { id: 'a', title: 'all 文件夹文案', content: '', createdAt: 1, updatedAt: 1, folder: 'all' },
    { id: 'b', title: 'starred 文件夹文案', content: '', createdAt: 1, updatedAt: 1, folder: 'starred' },
    { id: 'c', title: '真正的星标文案', content: '', createdAt: 1, updatedAt: 1, starred: true },
  ];
  const props = { filmedIds: new Set<string>(), onToggleFilmed: vi.fn(), onOpen: vi.fn(), onEdit: vi.fn(), onDelete: vi.fn(), onCreate: vi.fn() };

  it('名为 all / starred 的文件夹与系统全部/星标筛选彼此独立', () => {
    render(<ScriptList {...props} scripts={data} />);
    const pick = (name: string) => {
      fireEvent.click(screen.getByLabelText('筛选'));
      fireEvent.click(screen.getByRole('menuitemradio', { name }));
    };
    pick('all');
    expect(screen.getAllByTestId(/^content-/).map((element) => element.dataset.testid)).toEqual(['content-a']);
    pick('全部稿件');
    expect(screen.getAllByTestId(/^content-/)).toHaveLength(3);
    pick('starred');
    expect(screen.getAllByTestId(/^content-/).map((element) => element.dataset.testid)).toEqual(['content-b']);
    pick('星标稿件');
    expect(screen.getAllByTestId(/^content-/).map((element) => element.dataset.testid)).toEqual(['content-c']);
  });

  it('当前文件夹消失后退回全部，回调输出带 kind 的筛选值', () => {
    const onFilterChange = vi.fn();
    const { rerender } = render(<ScriptList {...props} scripts={data} onFilterChange={onFilterChange} />);
    fireEvent.click(screen.getByLabelText('筛选'));
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'all' }));
    expect(onFilterChange).toHaveBeenLastCalledWith({ kind: 'folder', name: 'all' });
    rerender(<ScriptList {...props} scripts={[data[1], data[2]]} onFilterChange={onFilterChange} />);
    expect(onFilterChange).toHaveBeenLastCalledWith({ kind: 'all' });
    expect(screen.getAllByTestId(/^content-/)).toHaveLength(2);
  });
});


it('分组按钮长按不会进入卡片多选，点击只打开分组弹层', () => {
  vi.useFakeTimers();
  try {
    const onOpen = vi.fn();
    render(<ScriptList scripts={scripts} filmedIds={new Set()} onToggleFilmed={() => {}} onMoveToFolder={() => {}} onOpen={onOpen} onEdit={() => {}} onDelete={() => {}} onCreate={() => {}} />);
    const button = screen.getAllByRole('button', { name: '移动到文件夹' })[0];
    fireEvent.pointerDown(button, { clientX: 200, clientY: 100 });
    act(() => vi.advanceTimersByTime(600));
    fireEvent.pointerUp(button);
    expect(screen.queryByText(/已选/)).toBeNull();
    fireEvent.click(button);
    expect(screen.getByRole('dialog', { name: '移动到文件夹' })).toBeInTheDocument();
    expect(onOpen).not.toHaveBeenCalled();
  } finally { vi.useRealTimers(); }
});

describe('稿件库导出与导入', () => {
  const baseProps = {
    filmedIds: new Set<string>(),
    onToggleFilmed: () => {},
    onOpen: () => {},
    onEdit: () => {},
    onDelete: () => {},
    onCreate: () => {},
  };

  const validLibraryText = JSON.stringify({
    exportedAt: '2026-12-07T06:06:18Z',
    folders: ['口播'],
    format: 'com.jasing.prompter.library',
    version: 1,
    scripts: [
      { id: '1', title: '更新版脚本', content: '新内容', createdAt: 10, updatedAt: 20, isFilmed: true, starred: true, folder: '口播' },
      { id: '3', title: '全新脚本', content: '第三篇', createdAt: 30, updatedAt: 30, isFilmed: false, starred: false },
    ],
  });

  function createTextFile(text: string, name = '稿件库-2026-12-07-140618.prompter') {
    const file = new File([text], name, { type: 'application/json' });
    Object.defineProperty(file, 'text', { value: () => Promise.resolve(text) });
    return file;
  }

  it('更多菜单中点击「导出稿件库」回调 onExportLibrary；无稿件时禁用', () => {
    const onExportLibrary = vi.fn();
    const { rerender } = render(<ScriptList {...baseProps} scripts={scripts} onExportLibrary={onExportLibrary} />);
    fireEvent.click(screen.getByLabelText('更多操作'));
    fireEvent.click(screen.getByRole('menuitem', { name: '导出稿件库' }));
    expect(onExportLibrary).toHaveBeenCalledTimes(1);

    rerender(<ScriptList {...baseProps} scripts={[]} onExportLibrary={onExportLibrary} />);
    fireEvent.click(screen.getByLabelText('更多操作'));
    expect(screen.getByRole('menuitem', { name: '导出稿件库' })).toBeDisabled();
  });

  it('空稿件库导入有效 .prompter 文件直接回调 onImportLibrary(replace)', async () => {
    const onImportLibrary = vi.fn();
    render(<ScriptList {...baseProps} scripts={[]} onImportLibrary={onImportLibrary} />);
    expect(screen.getByRole('button', { name: '导入稿件库' })).toBeInTheDocument();

    const input = screen.getByTestId('import-library-input') as HTMLInputElement;
    await act(async () => {
      fireEvent.change(input, { target: { files: [createTextFile(validLibraryText)] } });
    });
    expect(onImportLibrary).toHaveBeenCalledTimes(1);
    expect(onImportLibrary.mock.calls[0][1]).toBe('replace');
    expect(onImportLibrary.mock.calls[0][0].scripts).toHaveLength(2);
    expect(onImportLibrary.mock.calls[0][0].filmedIds).toEqual(['1']);
  });

  it('已有稿件时导入弹出确认框，展示重复 ID 提示并支持合并与覆盖', async () => {
    const onImportLibrary = vi.fn();
    render(<ScriptList {...baseProps} scripts={scripts} onImportLibrary={onImportLibrary} />);

    const input = screen.getByTestId('import-library-input') as HTMLInputElement;
    await act(async () => {
      fireEvent.change(input, { target: { files: [createTextFile(validLibraryText)] } });
    });

    const dialog = screen.getByRole('dialog', { name: '导入稿件库' });
    expect(within(dialog).getByText(/含 1 篇已拍摄/)).toBeInTheDocument();
    expect(within(dialog).getByText(/其中 1 篇与现有稿件 ID 相同/)).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: /合并导入/ }));
    expect(onImportLibrary).toHaveBeenLastCalledWith(expect.objectContaining({ filmedIds: ['1'] }), 'merge');
    expect(screen.queryByRole('dialog', { name: '导入稿件库' })).toBeNull();

    // 再次导入选覆盖全部
    await act(async () => {
      fireEvent.change(input, { target: { files: [createTextFile(validLibraryText)] } });
    });
    fireEvent.click(screen.getByRole('button', { name: '覆盖全部' }));
    expect(onImportLibrary).toHaveBeenLastCalledWith(expect.objectContaining({ filmedIds: ['1'] }), 'replace');
  });

  it('导入非法文件弹出错误提示框且不触发导入回调', async () => {
    const onImportLibrary = vi.fn();
    render(<ScriptList {...baseProps} scripts={scripts} onImportLibrary={onImportLibrary} />);

    const input = screen.getByTestId('import-library-input') as HTMLInputElement;
    await act(async () => {
      fireEvent.change(input, { target: { files: [createTextFile('not-json', 'bad.prompter')] } });
    });

    const dialog = screen.getByRole('dialog', { name: '导入失败' });
    expect(within(dialog).getByText(/无法解析文件/)).toBeInTheDocument();
    expect(onImportLibrary).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: '知道了' }));
    expect(screen.queryByRole('dialog', { name: '导入失败' })).toBeNull();
  });
});
