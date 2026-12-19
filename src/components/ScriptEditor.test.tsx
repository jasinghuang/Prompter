import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, fireEvent, screen, act, within } from '@testing-library/react';
import { ScriptEditor } from './ScriptEditor';
import { Script } from '../types';

const makeScript = (over: Partial<Script> = {}): Script => ({
  id: '1', title: '原标题', content: '原内容', createdAt: 1, updatedAt: 1, ...over,
});

const makeProps = (over: Record<string, unknown> = {}) => ({
  script: makeScript(),
  folder: undefined,
  folders: ['口播', 'vlog'] as string[],
  onFolderChange: vi.fn(),
  splitMode: 'paragraph' as const,
  splitKeyword: '',
  onSplitModeChange: vi.fn(),
  onSplitKeywordChange: vi.fn(),
  onSave: vi.fn(),
  onBack: vi.fn(),
  onSplit: vi.fn(),
  ...over,
});

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function enterSplitPreview() {
  fireEvent.click(screen.getByRole('button', { name: '智能拆分' }));
}

function openFolderModal() {
  fireEvent.click(screen.getByLabelText('选择分组'));
}

describe('ScriptEditor', () => {
  it('编辑标题 500ms 后触发 onSave（防抖）', () => {
    const onSave = vi.fn();
    render(<ScriptEditor {...makeProps({ onSave })} />);
    const title = screen.getByDisplayValue('原标题');
    fireEvent.change(title, { target: { value: '新标题' } });
    expect(onSave).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(500));
    expect(onSave).toHaveBeenCalledWith('1', '新标题', '原内容');
  });

  it('编辑正文 500ms 后触发 onSave', () => {
    const onSave = vi.fn();
    render(<ScriptEditor {...makeProps({ onSave })} />);
    const content = screen.getByDisplayValue('原内容');
    fireEvent.change(content, { target: { value: '新内容' } });
    act(() => vi.advanceTimersByTime(500));
    expect(onSave).toHaveBeenCalledWith('1', '原标题', '新内容');
  });

  it('点击顶栏「完成」按钮立即保存并调用 onBack', () => {
    const onBack = vi.fn();
    const onSave = vi.fn();
    render(<ScriptEditor {...makeProps({ onBack, onSave })} />);
    fireEvent.click(screen.getByTitle('返回'));
    expect(onSave).toHaveBeenCalledWith('1', '原标题', '原内容');
    expect(onBack).toHaveBeenCalled();
  });

  it('标题与正文输入框无边框且禁用焦点外框描边', () => {
    render(<ScriptEditor {...makeProps()} />);
    const titleEl = screen.getByLabelText('稿件标题');
    const bodyEl = screen.getByPlaceholderText('在此输入或粘贴提词稿件...');
    expect(titleEl.className).toContain('border-0');
    expect(titleEl.className).toContain('focus-visible:outline-none');
    expect(bodyEl.className).toContain('border-0');
    expect(bodyEl.className).toContain('focus-visible:outline-none');
    expect(bodyEl.className).toContain('text-ink');
  });

  it('底栏粘贴按钮读取剪贴板内容并写入正文', async () => {
    const readText = vi.fn().mockResolvedValue('粘贴的新口播台词');
    Object.defineProperty(navigator, 'clipboard', {
      value: { readText },
      configurable: true,
    });
    render(<ScriptEditor {...makeProps({ script: makeScript({ content: '' }) })} />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '粘贴' }));
    });
    expect(readText).toHaveBeenCalled();
    expect(screen.getByDisplayValue('粘贴的新口播台词')).toBeInTheDocument();
  });

  it('底栏分组按钮打开分组弹层，点选文件夹触发 onFolderChange', () => {
    const onFolderChange = vi.fn();
    render(<ScriptEditor {...makeProps({ onFolderChange })} />);
    expect(screen.getByLabelText('选择分组')).toHaveTextContent('未归入文件夹');
    openFolderModal();
    const sheet = screen.getByTestId('editor-folder-sheet');
    fireEvent.click(within(sheet).getByText('口播'));
    expect(onFolderChange).toHaveBeenCalledWith('口播');
  });

  it('分组弹层内联新建分组，回车提交并遵守中文 IME isComposing 防误触', () => {
    const onFolderChange = vi.fn();
    render(<ScriptEditor {...makeProps({ onFolderChange })} />);
    openFolderModal();
    fireEvent.click(screen.getByLabelText('新建分组'));
    const input = screen.getByLabelText('新分组名');
    fireEvent.change(input, { target: { value: '带货' } });
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true });
    expect(onFolderChange).not.toHaveBeenCalled();
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onFolderChange).toHaveBeenCalledWith('带货');
  });

  it('点击底栏「拆分」原位进入拆分预览（无弹窗），正文间出现「第 2 篇 / 第 3 篇」分隔线，点「拆成 3 篇」直接拆分', () => {
    const onSplit = vi.fn();
    const text = '第一段正文\n\n第二段正文\n\n第三段正文';
    render(<ScriptEditor {...makeProps({ script: makeScript({ content: text }), onSplit })} />);
    enterSplitPreview();

    const preview = screen.getByTestId('inline-split-preview');
    expect(within(preview).getByTestId('split-divider-2')).toHaveTextContent('第 2 篇');
    expect(within(preview).getByTestId('split-divider-3')).toHaveTextContent('第 3 篇');
    expect(screen.queryByRole('dialog')).toBeNull();

    const confirmBtn = screen.getByRole('button', { name: '拆成 3 篇' });
    expect(confirmBtn).not.toBeDisabled();
    fireEvent.click(confirmBtn);
    expect(onSplit).toHaveBeenCalledWith(text, { keepOriginal: true });
  });

  it('原位拆分预览：点左侧 × 退出预览回到正文编辑', () => {
    render(<ScriptEditor {...makeProps({ script: makeScript({ content: '甲\n\n乙' }) })} />);
    enterSplitPreview();
    expect(screen.getByTestId('inline-split-preview')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('退出拆分预览'));
    expect(screen.queryByTestId('inline-split-preview')).toBeNull();
    expect(screen.getByPlaceholderText('在此输入或粘贴提词稿件...')).toBeInTheDocument();
  });

  it('原位拆分预览：切到关键词模式浮出「拆分词」输入框，未匹配显示禁用态，匹配后点亮「拆成 N 篇」', () => {
    const onSplitModeChange = vi.fn();
    const { rerender } = render(
      <ScriptEditor
        {...makeProps({
          script: makeScript({ content: '开场白\n主持人：大家好\n主持人：今天聊提词器' }),
          onSplitModeChange,
        })}
      />
    );
    enterSplitPreview();
    fireEvent.click(screen.getByRole('button', { name: '关键词' }));
    expect(onSplitModeChange).toHaveBeenCalledWith('keyword');

    rerender(
      <ScriptEditor
        {...makeProps({
          script: makeScript({ content: '开场白\n主持人：大家好\n主持人：今天聊提词器' }),
          splitMode: 'keyword',
          splitKeyword: '不存在词',
          onSplitModeChange,
        })}
      />
    );
    expect(screen.getByText('拆分词')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '未匹配拆分词' })).toBeDisabled();

    rerender(
      <ScriptEditor
        {...makeProps({
          script: makeScript({ content: '开场白\n主持人：大家好\n主持人：今天聊提词器' }),
          splitMode: 'keyword',
          splitKeyword: '主持人：',
          onSplitModeChange,
        })}
      />
    );
    expect(screen.getByTestId('split-divider-2')).toHaveTextContent('第 2 篇');
    expect(screen.getByTestId('split-divider-3')).toHaveTextContent('第 3 篇');
    expect(screen.getByRole('button', { name: '拆成 3 篇' })).not.toBeDisabled();
  });

  it('编辑页顶栏展示实时字数、预估时长与自动保存状态', () => {
    render(<ScriptEditor {...makeProps({ script: makeScript({ content: '一二三四五' }) })} />);
    expect(screen.getByText('5字')).toBeInTheDocument();
    expect(screen.getByText('已自动保存')).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('在此输入或粘贴提词稿件...'), { target: { value: '一二三四五六七八九十' } });
    expect(screen.getByText('10字')).toBeInTheDocument();
    expect(screen.getByText('保存中…')).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(500));
    expect(screen.getByText('已自动保存')).toBeInTheDocument();
  });

  it('底栏粘贴按钮保留原文并对命中规则的内容自动标出删除线与剔除字数', async () => {
    const rawText = [
      '来看看广发证券开户福利吧！',
      '',
      '注：抖音版本风险提示为：投资有风险，应谨慎至上。',
      '注：小红书版本风险提示：投资有风险，应谨慎至上。',
    ].join('\n');
    const readText = vi.fn().mockResolvedValue(rawText);
    Object.defineProperty(navigator, 'clipboard', {
      value: { readText },
      configurable: true,
    });
    render(<ScriptEditor {...makeProps({ script: makeScript({ content: '' }) })} />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '粘贴' }));
    });
    const bodyEl = screen.getByLabelText('稿件正文') as HTMLTextAreaElement;
    expect(bodyEl.value).toBe(rawText);
    expect(screen.getByText('已粘贴 · 2 处已划线屏蔽')).toBeInTheDocument();
    expect(screen.getByText('12字')).toBeInTheDocument();

    const overlay = screen.getByTestId('editor-masked-overlay');
    const maskedSpans = overlay.querySelectorAll('[data-masked="true"]');
    expect(maskedSpans).toHaveLength(2);
    expect(maskedSpans[0].className).toContain('line-through');
    expect(maskedSpans[0].textContent).toBe('注：抖音版本风险提示为：投资有风险，应谨慎至上。');
  });

  it('开启屏蔽词后命中内容直接在正文上呈现删除线且不计入字数，关闭开关立即取消删除线', () => {
    const dirtyText = '正文口播内容\n\n注：抖音版本风险提示：投资有风险';
    const { rerender } = render(
      <ScriptEditor {...makeProps({ script: makeScript({ content: dirtyText }) })} />
    );
    const bodyEl = screen.getByLabelText('稿件正文') as HTMLTextAreaElement;
    expect(bodyEl.value).toBe(dirtyText);
    expect(screen.queryByRole('button', { name: '一键清理' })).toBeNull();
    expect(screen.getByText('6字')).toBeInTheDocument();

    const overlay = screen.getByTestId('editor-masked-overlay');
    expect(overlay.className).not.toContain('invisible');
    const masked = overlay.querySelectorAll('[data-masked="true"]');
    expect(masked).toHaveLength(1);
    expect(masked[0].className).toContain('line-through');

    rerender(
      <ScriptEditor
        {...makeProps({ script: makeScript({ content: dirtyText }), autoCleanOnPaste: false })}
      />
    );
    expect(screen.getByTestId('editor-masked-overlay').className).toContain('invisible');
    expect(screen.getByText('20字')).toBeInTheDocument();
  });

  it('在屏蔽词规则弹窗新增规则后立即对命中正文加删除线，且不显示常用屏蔽词模块', () => {
    const onCleanRulesChange = vi.fn();
    const onAutoCleanOnPasteChange = vi.fn();
    const dirtyText = '口播主体\n\n风险提示：投资需谨慎';
    const { rerender } = render(
      <ScriptEditor
        {...makeProps({
          script: makeScript({ content: dirtyText }),
          cleanRules: ['注：'],
          autoCleanOnPaste: true,
          onCleanRulesChange,
          onAutoCleanOnPasteChange,
        })}
      />
    );

    fireEvent.click(screen.getByLabelText('屏蔽词规则'));
    expect(screen.queryByText(/常用屏蔽词/)).toBeNull();

    const input = screen.getByLabelText('新增屏蔽词');
    fireEvent.change(input, { target: { value: '风险提示：' } });
    fireEvent.click(screen.getByRole('button', { name: '添加' }));
    expect(onCleanRulesChange).toHaveBeenCalledWith(['注：', '风险提示：']);

    fireEvent.click(screen.getByLabelText('删除规则 注：'));
    expect(onCleanRulesChange).toHaveBeenCalledWith([]);

    fireEvent.click(screen.getByRole('switch', { name: '开启自动屏蔽' }));
    expect(onAutoCleanOnPasteChange).toHaveBeenCalledWith(false);

    rerender(
      <ScriptEditor
        {...makeProps({
          script: makeScript({ content: dirtyText }),
          cleanRules: ['注：', '风险提示：'],
          autoCleanOnPaste: true,
          onCleanRulesChange,
          onAutoCleanOnPasteChange,
        })}
      />
    );
    fireEvent.click(screen.getByLabelText('关闭屏蔽词规则'));
    const masked = screen.getByTestId('editor-masked-overlay').querySelectorAll('[data-masked="true"]');
    expect(masked).toHaveLength(1);
    expect(masked[0].textContent).toBe('风险提示：投资需谨慎');
    expect(screen.getByText('4字')).toBeInTheDocument();
  });
});

describe('拆分中的屏蔽预览', () => {
  const content = '开场（停顿）继续\n注：切到远景\n\n主持人：你好\n注:结束';
  const script = makeScript({ content });
  const props = makeProps({ script, cleanRules: ['注：', '（停顿）'] });

  it.each([
    ['paragraph', ''],
    ['keyword', '主持人：'],
    ['keyword', '不存在的关键词'],
    ['keyword', ''],
  ] as const)('模式 %s（%s）沿用原稿的删除线，切换屏蔽后即时重绘', (splitMode, splitKeyword) => {
    const mode = { splitMode, splitKeyword };
    const { rerender } = render(<ScriptEditor {...props} {...mode} />);
    enterSplitPreview();
    const preview = screen.getByTestId('inline-split-preview');
    const masked = () => [...preview.querySelectorAll('[data-masked]')];
    expect(masked().map((node) => node.textContent)).toEqual(['（停顿）', '注：切到远景', '注:结束']);
    masked().forEach((node) => expect(node).toHaveClass('line-through'));
    rerender(<ScriptEditor {...props} {...mode} autoCleanOnPaste={false} />);
    expect(masked()).toHaveLength(0);
    expect(preview).toHaveTextContent('开场（停顿）继续');
    fireEvent.click(screen.getByLabelText('退出拆分预览'));
    expect(screen.getByLabelText('稿件正文')).toHaveValue(content);
  });

  it('拆分词和屏蔽词重合时保留高亮与整行删除线，提交时原文不变', () => {
    const onSplit = vi.fn();
    render(<ScriptEditor {...props} splitMode="keyword" splitKeyword="主持人：" cleanRules={['主持人：']} onSplit={onSplit} />);
    enterSplitPreview();
    const preview = screen.getByTestId('inline-split-preview');
    const keyword = within(preview).getByText('主持人：');
    expect(keyword).toHaveClass('bg-accent-muted');
    expect(keyword.closest('[data-masked]')).toHaveTextContent('主持人：你好');
    fireEvent.click(screen.getByRole('button', { name: '拆成 2 篇' }));
    expect(onSplit).toHaveBeenCalledWith(content, { keepOriginal: true });
  });
});
