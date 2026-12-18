import { describe, it, expect } from 'vitest';
import { cleanScriptContent, segmentScriptContent, DEFAULT_CLEAN_RULES } from './clean';

describe('cleanScriptContent', () => {
  it('默认规则「注：」可自动删除抖音与小红书版本风险提示整行并清理多余空行', () => {
    const raw = [
      '脚本06-20261119-彭慧慧/-客供-证券开户反复对比？来看看广发证券吧！',
      '证券开户反复对比，想找一家靠谱券商？赶快点击下方链接来咨询吧！',
      '',
      '',
      '注：抖音版本风险提示为：投资有风险，应谨慎至上，风险责任由投资者自行承担。',
      '注：小红书版本风险提示：投资有风险，应谨慎至上，风险责任由投资者自行承担。',
    ].join('\n');

    const { cleaned, removedCount } = cleanScriptContent(raw, DEFAULT_CLEAN_RULES);
    expect(removedCount).toBe(2);
    expect(cleaned).toBe(
      '脚本06-20261119-彭慧慧/-客供-证券开户反复对比？来看看广发证券吧！\n证券开户反复对比，想找一家靠谱券商？赶快点击下方链接来咨询吧！'
    );
  });

  it('兼容英文半角冒号与行首空格', () => {
    const raw = '正文第一句\n  注:这是半角冒号备注\n正文第二句';
    const { cleaned, removedCount } = cleanScriptContent(raw, ['注：']);
    expect(removedCount).toBe(1);
    expect(cleaned).toBe('正文第一句\n正文第二句');
  });

  it('支持精确移除行内固定提示或短语', () => {
    const raw = '开场白（镜头拉近）欢迎大家来到直播间（镜头拉近）';
    const { cleaned, removedCount } = cleanScriptContent(raw, ['（镜头拉近）']);
    expect(removedCount).toBe(2);
    expect(cleaned).toBe('开场白欢迎大家来到直播间');
  });

  it('未命中规则时完全原样返回（不改动原始换行）', () => {
    const raw = '第一段\n\n\n第二段\n';
    const { cleaned, removedCount } = cleanScriptContent(raw, DEFAULT_CLEAN_RULES);
    expect(removedCount).toBe(0);
    expect(cleaned).toBe(raw);
  });

  it('规则为空时不修改正文', () => {
    const raw = '注：保留这段';
    expect(cleanScriptContent(raw, [])).toEqual({ cleaned: raw, removedCount: 0 });
  });
});

describe('segmentScriptContent', () => {
  it('按原文精确分段并标出整行屏蔽与行内短语屏蔽，拼接结果与原文逐字符一致', () => {
    const raw = '开场（停顿）台词\n\n注：抖音风险提示\n  注:小红书风险提示';
    const { segments, maskedCount } = segmentScriptContent(raw, ['注：', '（停顿）']);
    expect(maskedCount).toBe(3);
    expect(segments.map((s) => s.text).join('')).toBe(raw);
    expect(segments.filter((s) => s.masked).map((s) => s.text)).toEqual([
      '（停顿）',
      '注：抖音风险提示',
      '注:小红书风险提示',
    ]);
  });

  it('重叠规则合并为同一屏蔽段且不重复字符', () => {
    const raw = '注：风险提示：投资有风险';
    const { segments, maskedCount } = segmentScriptContent(raw, ['注：', '风险提示：']);
    expect(maskedCount).toBe(1);
    expect(segments).toEqual([{ text: raw, masked: true }]);
  });

  it('未命中或规则为空时返回单段未屏蔽原文', () => {
    const raw = '正常口播台词';
    expect(segmentScriptContent(raw, ['注：'])).toEqual({
      segments: [{ text: raw, masked: false }],
      maskedCount: 0,
    });
    expect(segmentScriptContent(raw, [])).toEqual({
      segments: [{ text: raw, masked: false }],
      maskedCount: 0,
    });
  });
});
