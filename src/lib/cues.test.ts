import { describe, expect, it } from 'vitest';
import { cueSelection, cueStarts } from './cues';
import { resolveIndexAfterEdit } from './editResolve';

describe('提词与原稿之间的定位', () => {
  it('按码点识别句首，保留全角斜杠断句', () => {
    expect(cueStarts('🎬开场，今天／下一句。\n最后')).toEqual([0, 4, 7, 12]);
  });

  it('略过屏蔽行、行内屏蔽词、表情和 CRLF，选中完整当前句', () => {
    const raw = '注：机位🎥\r\n🎬开场（停顿），\r\n注:下一个镜头\r\n我在等车。再见！';
    const { start, end, cueIndex } = cueSelection(raw, ['注：', '（停顿）'], 7);
    expect(raw.replace(/\r\n/g, '\n').slice(start, end)).toBe('我在等车。');
    expect(cueIndex).toBe(5);
  });

  it('屏蔽规则为空时表情仍按 UTF-16 选中', () => {
    const raw = '🎬开始！第一段。';
    const { start, end } = cueSelection(raw, [], 4);
    expect(raw.slice(start, end)).toBe('第一段。');
  });

  it('表情之后的前文改动也会重新计算续读位置', () => {
    expect(resolveIndexAfterEdit('🎥甲乙丙', '🎥甲新丙', 3)).toBe(0);
    expect(resolveIndexAfterEdit('🎥甲乙丙', '🎥甲乙新', 3)).toBe(3);
  });
});
