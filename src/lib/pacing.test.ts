import { describe, it, expect } from 'vitest';
import { computeLinePxPerSec, findLineIndexAtFocus, type LineMetric } from './pacing';

const sampleLines: LineMetric[] = [
  { index: 0, center: 100, height: 80, spokenChars: 12 },   // 密字长行
  { index: 12, center: 180, height: 80, spokenChars: 3 },   // 段尾短行（无空行）
  { index: 15, center: 340, height: 80, spokenChars: 10 },  // 前面有空行（gap = 160 > 80 * 1.45）
];

describe('findLineIndexAtFocus', () => {
  it('按 focusY 精准定位所在行', () => {
    expect(findLineIndexAtFocus(sampleLines, 50)).toBe(0);
    expect(findLineIndexAtFocus(sampleLines, 100)).toBe(0);
    expect(findLineIndexAtFocus(sampleLines, 150)).toBe(1);
    expect(findLineIndexAtFocus(sampleLines, 320)).toBe(2);
    expect(findLineIndexAtFocus(sampleLines, 999)).toBe(2);
    expect(findLineIndexAtFocus([], 100)).toBe(-1);
  });
});

describe('computeLinePxPerSec', () => {
  it('密字长行速度慢于短句行，更贴合口播语速', () => {
    // 180 字/分 = 3 字/秒
    const denseSpeed = computeLinePxPerSec(sampleLines, 100, 180, 30);
    const shortSpeed = computeLinePxPerSec(sampleLines, 180, 180, 30);
    // 第 1 行: stepHeight=80, 12字 -> (80/12)*3 = 20 px/s
    expect(denseSpeed).toBeCloseTo(20, 4);
    // 第 2 行: stepHeight=160 (含换段空行), 3+2=5字 -> (160/5)*3 = 96 -> clamp 到 30*2.2 = 66 px/s
    expect(shortSpeed).toBeCloseTo(66, 4);
    expect(shortSpeed).toBeGreaterThan(denseSpeed);
  });

  it('无空行的短行按真实字数加快，且受温和上下限钳位', () => {
    const tightLines: LineMetric[] = [
      { index: 0, center: 100, height: 80, spokenChars: 4 },
      { index: 4, center: 180, height: 80, spokenChars: 16 },
    ];
    // 4 字行: (80/4)*3 = 60；fallback=40 -> 60 在 [20, 88] 内
    expect(computeLinePxPerSec(tightLines, 100, 180, 40)).toBeCloseTo(60, 4);
    // 16 字行: (80/16)*3 = 15；fallback=40 -> 下限 clamp 到 20
    expect(computeLinePxPerSec(tightLines, 180, 180, 40)).toBeCloseTo(20, 4);
  });

  it('行数据为空时回退到 fallbackPxPerSec', () => {
    expect(computeLinePxPerSec([], 100, 180, 35)).toBe(35);
  });
});
