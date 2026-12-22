import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import App from './App';

beforeEach(() => localStorage.clear());

describe('App', () => {
  it('初始显示稿件管理，且为空状态', () => {
    render(<App />);
    expect(screen.getByText(/暂无稿件/)).toBeInTheDocument();
  });

  it('新建稿件 → 进入编辑视图', () => {
    render(<App />);
    // 新建按钮：桌面端显示"新建"，移动端显示"稿"
    const btn = screen.getByRole('button', { name: /新建稿件/ });
    fireEvent.click(btn);
    // 编辑器正文输入框存在
    expect(screen.getByPlaceholderText('在此输入或粘贴提词稿件...')).toBeInTheDocument();
  });

  it('编辑后返回提词器应能渲染', async () => {
    render(<App />);
    const btn = screen.getByRole('button', { name: /新建稿件/ });
    fireEvent.click(btn);
    // 输入正文
    const content = screen.getByPlaceholderText('在此输入或粘贴提词稿件...');
    fireEvent.change(content, { target: { value: '一二三四五' } });
    // 返回列表
    fireEvent.click(screen.getByTitle('返回'));
    // 打开提词器
    await waitFor(() => expect(screen.getByText('未命名稿件')).toBeInTheDocument());
    fireEvent.click(screen.getByText('未命名稿件'));
    // 进入提词器：验证 back 按钮存在
    await waitFor(() => expect(screen.getByLabelText('返回')).toBeInTheDocument());
  });

  it('空行模式拆分默认替换原稿且不显示保留选项', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /新建稿件/ }));
    fireEvent.change(screen.getByPlaceholderText('在此输入或粘贴提词稿件...'), {
      target: { value: '标题甲\n内容甲\n\n标题乙\n内容乙' },
    });
    fireEvent.click(screen.getByRole('button', { name: '智能拆分' }));
    expect(screen.queryByLabelText('保留原稿')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '拆成 2 篇' }));
    await act(async () => { await new Promise((r) => setTimeout(r, 600)); }); // 冲掉防抖保存
    expect(screen.queryByText(/暂无稿件/)).toBeNull();
    const scripts = JSON.parse(localStorage.getItem('prompter_scripts')!);
    expect(scripts).toHaveLength(2);
    expect(scripts.map((s: { title: string }) => s.title)).toEqual(['标题乙', '标题甲']);
  });

  it('关键词模式拆分：在每个关键词前切分、段首保留关键词', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /新建稿件/ }));
    fireEvent.change(screen.getByPlaceholderText('在此输入或粘贴提词稿件...'), {
      target: { value: '开场白\n主持人：大家好' },
    });
    fireEvent.click(screen.getByRole('button', { name: '智能拆分' }));
    fireEvent.click(screen.getByRole('button', { name: '关键词' }));
    fireEvent.change(screen.getByPlaceholderText('输入拆分关键词'), { target: { value: '主持人：' } });
    expect(screen.queryByLabelText('保留原稿')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '拆成 2 篇' }));
    await act(async () => { await new Promise((r) => setTimeout(r, 600)); }); // 冲掉防抖保存
    expect(screen.queryByText(/暂无稿件/)).toBeNull();
    const scripts = JSON.parse(localStorage.getItem('prompter_scripts')!);
    expect(scripts).toHaveLength(2);
    expect(scripts.map((s: { title: string }) => s.title)).toEqual(['主持人：大家好', '开场白']);
  });

  it('智能拆分的产物继承父稿件的文件夹', async () => {
    localStorage.setItem('prompter_scripts', JSON.stringify([
      { id: '1', title: '批次', content: '甲段\n\n乙段', createdAt: 1, updatedAt: 1, folder: '带货' },
    ]));
    render(<App />);
    fireEvent.click(screen.getAllByLabelText('编辑稿件')[0]);
    fireEvent.click(screen.getByRole('button', { name: '智能拆分' }));
    fireEvent.click(screen.getByRole('button', { name: '拆成 2 篇' }));
    await act(async () => { await new Promise((r) => setTimeout(r, 300)); });
    const scripts = JSON.parse(localStorage.getItem('prompter_scripts')!);
    expect(scripts).toHaveLength(2);
    expect(scripts.some((script: { id: string }) => script.id === '1')).toBe(false);
    expect(scripts.every((s: { folder?: string }) => s.folder === '带货')).toBe(true);
  });

  it('新建稿件 → 编辑页归入新分组 → 返回列表卡片带标签且筛选菜单含该文件夹', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /新建稿件/ }));
    fireEvent.change(screen.getByPlaceholderText('在此输入或粘贴提词稿件...'), { target: { value: '内容' } });
    fireEvent.click(screen.getByLabelText('选择分组'));
    fireEvent.click(screen.getByLabelText('新建分组'));
    fireEvent.change(screen.getByLabelText('新分组名'), { target: { value: '带货' } });
    fireEvent.keyDown(screen.getByLabelText('新分组名'), { key: 'Enter' });
    fireEvent.click(screen.getByTitle('返回'));
    // 卡片分组标签出现；筛选菜单内出现同名文件夹项
    await waitFor(() => expect(screen.getByLabelText('移动到文件夹')).toHaveTextContent('带货'));
    fireEvent.click(screen.getByLabelText('筛选'));
    expect(screen.getByRole('menuitemradio', { name: '带货' })).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem('prompter_scripts')!)[0].folder).toBe('带货');
  });

  it('批量删除后撤销可整批恢复', async () => {
    localStorage.setItem('prompter_scripts', JSON.stringify([
      { id: '1', title: '甲', content: '内容一', createdAt: 2, updatedAt: 2 },
      { id: '2', title: '乙', content: '内容二', createdAt: 1, updatedAt: 1 },
    ]));
    render(<App />);
    // 长按进入多选
    const card = screen.getByTestId('content-1').parentElement!;
    fireEvent.pointerDown(card, { clientX: 100, clientY: 50 });
    await act(async () => { await new Promise((r) => setTimeout(r, 550)); });
    fireEvent.pointerUp(card);
    fireEvent.click(screen.getByText('全选'));
    fireEvent.click(screen.getByText(/删除所选 2/));
    fireEvent.click(screen.getByText('确认删除'));
    await waitFor(() => expect(screen.queryByText('甲')).toBeNull());
    expect(screen.queryByText('乙')).toBeNull();
    // 撤销 → 两篇都回来
    fireEvent.click(screen.getByText('撤销删除'));
    await waitFor(() => {
      expect(screen.getByText('甲')).toBeInTheDocument();
      expect(screen.getByText('乙')).toBeInTheDocument();
    });
    expect(JSON.parse(localStorage.getItem('prompter_scripts')!).map((s: { id: string }) => s.id).sort()).toEqual(['1', '2']);
  });

  it('文件夹视图打开稿件返回后，仍停留在该文件夹', () => {
    localStorage.setItem('prompter_scripts', JSON.stringify([
      { id: '1', title: '甲', content: '内容一', createdAt: 2, updatedAt: 2 },
      { id: '2', title: '乙', content: '内容二', createdAt: 1, updatedAt: 1, folder: '口播' },
    ]));
    render(<App />);
    // 通过筛选菜单进入「口播」文件夹
    fireEvent.click(screen.getByLabelText('筛选'));
    fireEvent.click(screen.getByRole('menuitemradio', { name: '口播' }));
    expect(screen.queryByText('甲')).toBeNull(); // 只剩乙
    // 打开乙再返回
    fireEvent.click(screen.getByText('乙'));
    fireEvent.click(screen.getByLabelText('返回'));
    // 仍在文件夹视图：甲仍隐藏、乙在
    expect(screen.queryByText('甲')).toBeNull();
    expect(screen.getByText('乙')).toBeInTheDocument();
  });

  it('从播放页返回列表后，刚打开的卡片保持高亮', () => {
    localStorage.setItem('prompter_scripts', JSON.stringify([
      { id: '1', title: '甲', content: '内容一', createdAt: 2, updatedAt: 2 },
      { id: '2', title: '乙', content: '内容二', createdAt: 1, updatedAt: 1 },
    ]));
    render(<App />);
    fireEvent.click(screen.getByText('乙')); // 打开乙
    fireEvent.click(screen.getByLabelText('返回')); // 返回列表
    const card2 = screen.getByTestId('content-2').parentElement!;
    expect(card2.className).toContain('current');
    const card1 = screen.getByTestId('content-1').parentElement!;
    expect(card1.className).not.toContain('current');
  });

  it('清理已删除稿件的 filmed 残留', () => {
    localStorage.setItem('prompter_filmed', JSON.stringify(['gone']));
    localStorage.setItem('prompter_scripts', JSON.stringify([
      { id: '1', title: 't', content: 'c', createdAt: 1, updatedAt: 1 },
    ]));
    render(<App />);
    // clearStale 应移除不存在的 'gone'
    expect(JSON.parse(localStorage.getItem('prompter_filmed')!)).toEqual([]);
  });

  it('删除后 2 秒内可撤销：恢复稿件与已拍摄标记', async () => {
    localStorage.setItem('prompter_scripts', JSON.stringify([
      { id: '1', title: '甲', content: '内容一', createdAt: 2, updatedAt: 2 },
      { id: '2', title: '乙', content: '内容二', createdAt: 1, updatedAt: 1 },
    ]));
    localStorage.setItem('prompter_filmed', JSON.stringify(['1']));
    render(<App />);
    // 删除第一张卡（按钮 → 退场动画 → 真正删除）
    fireEvent.click(screen.getByTestId('content-1').parentElement!.querySelector('[aria-label="稿件操作"]')!);
    fireEvent.click(screen.getByRole('menuitem', { name: '删除稿件' }));
    fireEvent(screen.getByTestId('content-1').parentElement!, new Event('animationend', { bubbles: true }));
    await waitFor(() => expect(screen.queryByText('甲')).toBeNull());
    // 撤销提示出现（仅「撤销删除」四个字，位于顶部）
    expect(screen.getByText('撤销删除')).toBeInTheDocument();
    // 容器不得阻断点击（回归：曾误加 pointer-events-none 导致按钮点不动）
    expect(screen.getByText('撤销删除').closest('div')!.className).not.toContain('pointer-events-none');
    fireEvent.click(screen.getByText('撤销删除'));
    // 卡片与已拍摄标记均恢复
    await waitFor(() => expect(screen.getByText('甲')).toBeInTheDocument());
    expect(JSON.parse(localStorage.getItem('prompter_scripts')!).map((s: { id: string }) => s.id)).toEqual(['1', '2']);
    expect(JSON.parse(localStorage.getItem('prompter_filmed')!)).toContain('1');
  });

  it('撤销提示 5.5 秒后自动消失', async () => {
    localStorage.setItem('prompter_scripts', JSON.stringify([
      { id: '1', title: '甲', content: '内容一', createdAt: 1, updatedAt: 1 },
    ]));
    render(<App />);
    fireEvent.click(screen.getByTestId('content-1').parentElement!.querySelector('[aria-label="稿件操作"]')!);
    fireEvent.click(screen.getByRole('menuitem', { name: '删除稿件' }));
    fireEvent(screen.getByTestId('content-1').parentElement!, new Event('animationend', { bubbles: true }));
    await waitFor(() => expect(screen.getByText('撤销删除')).toBeInTheDocument());
    await waitFor(() => expect(screen.queryByText('撤销删除')).toBeNull(), { timeout: 6500 });
  }, 8000);
});

it.each(['all', 'starred'])('文件夹名 %s 不与系统筛选冲突，播放往返后保留过滤范围', (folder) => {
  localStorage.setItem('prompter_onboarded', '1');
  localStorage.setItem('prompter_scripts', JSON.stringify([
    { id: '1', title: '当前文件夹', content: '正文', createdAt: 1, updatedAt: 1, folder },
    { id: '2', title: '其他稿件', content: '', createdAt: 1, updatedAt: 1, starred: true },
  ]));
  render(<App />);
  fireEvent.click(screen.getByLabelText('筛选'));
  fireEvent.click(screen.getByRole('menuitemradio', { name: folder }));
  expect(screen.queryByText('其他稿件')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '当前文件夹' }));
  fireEvent.click(screen.getByLabelText('返回'));
  expect(screen.getByLabelText('筛选')).toHaveTextContent(folder);
  expect(screen.queryByText('其他稿件')).toBeNull();
});

it.each([
  ['NaN', '0'], ['-1', '0'], ['12oops', '0'], ['Infinity', '0'], ['1.5', '0'], ['999', '1'],
])('阅读进度 %s 被校验并限定到正文的码点范围', (position, expected) => {
  localStorage.setItem('prompter_onboarded', '1');
  localStorage.setItem('prompter_scripts', JSON.stringify([{ id: '1', title: '进度校验', content: '😀乙', createdAt: 1, updatedAt: 1 }]));
  localStorage.setItem('prompter_pos_1', position);
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: '进度校验' }));
  fireEvent.click(screen.getByLabelText('返回'));
  expect(localStorage.getItem('prompter_pos_1')).toBe(expected);
});

it('导入 .prompter 稿件库支持合并与覆盖，并同步已拍摄状态与持久化', async () => {
  localStorage.setItem('prompter_scripts', JSON.stringify([
    { id: 'keep-me', title: '本地保留稿', content: '保留内容', createdAt: 10, updatedAt: 10 },
    { id: 'shared-id', title: '旧版标题', content: '旧内容', createdAt: 20, updatedAt: 20 },
  ]));
  localStorage.setItem('prompter_filmed', JSON.stringify(['keep-me', 'shared-id']));

  const payload = JSON.stringify({
    exportedAt: '2026-12-07T06:06:18Z',
    folders: ['口播'],
    format: 'com.jasing.prompter.library',
    version: 1,
    scripts: [
      { id: 'shared-id', title: '新版标题', content: '新内容', createdAt: 20, updatedAt: 30, isFilmed: false, starred: true, folder: '口播' },
      { id: 'new-id', title: '导入新稿', content: '新增内容', createdAt: 40, updatedAt: 40, isFilmed: true, starred: false },
    ],
  });
  const makeFile = () => {
    const file = new File([payload], '稿件库-2026-12-07-140618.prompter', { type: 'application/json' });
    Object.defineProperty(file, 'text', { value: () => Promise.resolve(payload) });
    return file;
  };

  render(<App />);
  const input = screen.getByTestId('import-library-input');

  // 1. 合并导入：保留 keep-me，更新 shared-id（取消已拍+加星标+进文件夹），新增 new-id（已拍）
  await act(async () => {
    fireEvent.change(input, { target: { files: [makeFile()] } });
  });
  fireEvent.click(screen.getByRole('button', { name: /合并导入/ }));

  expect(screen.getByText('本地保留稿')).toBeInTheDocument();
  expect(screen.getByText('新版标题')).toBeInTheDocument();
  expect(screen.getByText('导入新稿')).toBeInTheDocument();
  expect(screen.queryByText('旧版标题')).toBeNull();
  expect(screen.getByRole('status')).toHaveTextContent('已合并导入 2 篇稿件');
  expect(JSON.parse(localStorage.getItem('prompter_filmed')!).sort()).toEqual(['keep-me', 'new-id']);

  // 2. 覆盖导入：仅保留导入文件中的两篇及对应已拍状态
  await act(async () => {
    fireEvent.change(input, { target: { files: [makeFile()] } });
  });
  fireEvent.click(screen.getByRole('button', { name: '覆盖全部' }));

  expect(screen.queryByText('本地保留稿')).toBeNull();
  expect(screen.getByText('新版标题')).toBeInTheDocument();
  expect(screen.getByText('导入新稿')).toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveTextContent('已导入 2 篇稿件');
  expect(JSON.parse(localStorage.getItem('prompter_filmed')!)).toEqual(['new-id']);
});

it('从换行后的句中改稿，跳过屏蔽行并从修改后的句首续读', () => {
  const content = '注：🎬\n第一句。第二句话很长。第三句。';
  localStorage.setItem('prompter_scripts', JSON.stringify([
    { id: 'cue', title: '定位', content, createdAt: 1, updatedAt: 1 },
  ]));
  localStorage.setItem('prompter_onboarded', '1');
  localStorage.setItem('prompter_pos_cue', '8');
  render(<App/>);
  fireEvent.click(screen.getByText('定位'));
  fireEvent.click(screen.getByLabelText('修改当前句'));
  const body = screen.getByLabelText('稿件正文') as HTMLTextAreaElement;
  expect(body.value.slice(body.selectionStart, body.selectionEnd)).toBe('第二句话很长。');
  fireEvent.change(body, { target: { value: content.replace('第二句话很长。', '改好。') } });
  fireEvent.click(screen.getByText('完成'));
  expect(screen.getByLabelText('开始提词')).toHaveTextContent('第一句。改好。第三句。');
  expect(localStorage.getItem('prompter_pos_cue')).toBe('4');
  expect(JSON.parse(localStorage.getItem('prompter_scripts')!)[0].content).toContain('注：🎬');
});
