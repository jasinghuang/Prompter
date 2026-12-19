export interface LineMetric {
  /** 该行首字索引 */
  index: number;
  /** 该行中心 Y 坐标（相对内容容器） */
  center: number;
  /** 该行视觉高度 */
  height: number;
  /** 该行实际口播字数（已排除空白与标点） */
  spokenChars: number;
}

/** 换段空行补偿等效字数（留出自然换气时间） */
const PARAGRAPH_BREATH_CHARS = 2;
/** 极短行或纯标点行最小等效字数，防止突然猛窜 */
const MIN_EFFECTIVE_CHARS = 2;

/**
 * 二分查找当前阅读中线对应的行索引。
 */
export function findLineIndexAtFocus(lines: LineMetric[], focusY: number): number {
  if (lines.length === 0) return -1;
  let low = 0;
  let high = lines.length - 1;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (lines[mid].center < focusY) low = mid + 1;
    else high = mid;
  }
  if (low > 0 && focusY - lines[low - 1].center < lines[low].center - focusY) return low - 1;
  return low;
}

/**
 * 根据当前阅读线所在行的真实口播字数计算当下每秒像素速度，
 * 使密字长行放慢、短句行提速、空行留出自然换气，比全篇均速更跟嘴。
 */
export function computeLinePxPerSec(
  lines: LineMetric[],
  focusY: number,
  scrollSpeed: number,
  fallbackPxPerSec: number
): number {
  if (lines.length === 0 || scrollSpeed <= 0) return fallbackPxPerSec;

  const idx = findLineIndexAtFocus(lines, focusY);
  const line = lines[idx];
  const next = lines[idx + 1];

  const baseHeight = line.height > 0 ? line.height : 48;
  const stepHeight = next && next.center > line.center
    ? next.center - line.center
    : baseHeight;

  const hasParagraphGap = stepHeight > baseHeight * 1.45;
  const effectiveChars = Math.max(
    MIN_EFFECTIVE_CHARS,
    line.spokenChars + (hasParagraphGap ? PARAGRAPH_BREATH_CHARS : 0)
  );

  const raw = (stepHeight / effectiveChars) * (scrollSpeed / 60);
  if (fallbackPxPerSec <= 0) return raw;

  // Gentle clamp around whole-script average prevents abrupt visual jumps across extreme lines.
  const minSpeed = fallbackPxPerSec * 0.5;
  const maxSpeed = fallbackPxPerSec * 2.2;
  return Math.min(maxSpeed, Math.max(minSpeed, raw));
}
