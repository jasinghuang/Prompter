export const DEFAULT_CLEAN_RULES: string[] = ['注：'];

export interface CleanResult {
  cleaned: string;
  removedCount: number;
}

export interface CleanSegment {
  text: string;
  masked: boolean;
}

export interface SegmentResult {
  segments: CleanSegment[];
  maskedCount: number;
}

/** Normalize half-width and full-width colons so "注：" also matches "注:". */
function normalizeRuleText(text: string): string {
  return text.replace(/:/g, '：');
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getValidRules(rules: string[]): string[] {
  return [...new Set(rules.map((r) => r.trim()).filter(Boolean))];
}

/**
 * Split original script text into unmasked and masked segments without altering any characters,
 * so the editor can overlay an exact-alignment strikethrough layer over the raw textarea.
 */
export function segmentScriptContent(content: string, rules: string[]): SegmentResult {
  const validRules = getValidRules(rules);
  if (!content || validRules.length === 0) {
    return { segments: content ? [{ text: content, masked: false }] : [], maskedCount: 0 };
  }

  const normalizedRules = validRules.map(normalizeRuleText);
  const intervals: Array<[number, number]> = [];

  // 1. Line-prefix rules mask the entire visible text of the matching line (preserving its newline).
  let offset = 0;
  const rawLines = content.split(/(\r?\n)/);
  for (let i = 0; i < rawLines.length; i += 2) {
    const line = rawLines[i];
    const sep = rawLines[i + 1] ?? '';
    const trimmedStart = line.trimStart();
    if (trimmedStart.length > 0) {
      const normalized = normalizeRuleText(trimmedStart);
      if (normalizedRules.some((rule) => normalized.startsWith(rule))) {
        const leadingWs = line.length - trimmedStart.length;
        intervals.push([offset + leadingWs, offset + line.length]);
      }
    }
    offset += line.length + sep.length;
  }

  // 2. Exact inline / multi-line phrase rules mask every matching span.
  for (const rule of validRules) {
    const pattern = new RegExp(escapeRegExp(rule).replace(/[：:]/g, '[：:]'), 'g');
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(content)) !== null) {
      if (match[0].length > 0) {
        intervals.push([match.index, match.index + match[0].length]);
      }
    }
  }

  if (intervals.length === 0) {
    return { segments: [{ text: content, masked: false }], maskedCount: 0 };
  }

  // Merge overlapping or adjacent intervals so every character belongs to exactly one segment.
  intervals.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  const merged: Array<[number, number]> = [];
  for (const [start, end] of intervals) {
    const prev = merged[merged.length - 1];
    if (prev && start <= prev[1]) {
      prev[1] = Math.max(prev[1], end);
    } else {
      merged.push([start, end]);
    }
  }

  const segments: CleanSegment[] = [];
  let cursor = 0;
  for (const [start, end] of merged) {
    if (start > cursor) {
      segments.push({ text: content.slice(cursor, start), masked: false });
    }
    segments.push({ text: content.slice(start, end), masked: true });
    cursor = end;
  }
  if (cursor < content.length) {
    segments.push({ text: content.slice(cursor), masked: false });
  }

  return { segments, maskedCount: merged.length };
}

/**
 * Strip masked lines and phrases for teleprompter playback and spoken-character counting.
 * 1. Any line whose leading non-whitespace text starts with a rule is removed whole.
 * 2. Remaining exact rule phrases are stripped inline.
 * 3. Excess blank lines left behind by removed blocks are collapsed.
 */
export function cleanScriptContent(content: string, rules: string[], offsets?: number[]): CleanResult {
  // Build UTF-16 source offsets only when the editor needs a selection.
  if (offsets) for (let i = 0; i < content.length; i++) offsets.push(i);
  const validRules = getValidRules(rules);
  if (!content || validRules.length === 0) {
    return { cleaned: content, removedCount: 0 };
  }

  const normalizedRules = validRules.map(normalizeRuleText);
  let removedCount = 0;
  let text = content;
  function strip(pattern: RegExp, remove?: (match: string) => boolean) {
    const kept: number[] = [];
    let cursor = 0;
    text = text.replace(pattern, (match: string, start: number) => {
      if (remove && !remove(match)) return match;
      if (remove) removedCount++;
      if (offsets) {
        for (; cursor < start; cursor++) kept.push(offsets[cursor]);
        cursor += match.length;
      }
      return '';
    });
    if (offsets && cursor) {
      for (; cursor < offsets.length; cursor++) kept.push(offsets[cursor]);
      offsets.length = 0;
      for (const offset of kept) offsets.push(offset);
    }
  }

  strip(/\r(?=\n)/g);
  strip(/^[^\n]+(?:\n|$)/gm, (line) => {
    const normalized = normalizeRuleText(line.trimStart());
    return normalizedRules.some((rule) => normalized.startsWith(rule));
  });
  for (const rule of validRules) {
    strip(new RegExp(escapeRegExp(rule).replace(/[：:]/g, '[：:]'), 'g'), () => true);
  }

  if (!removedCount) {
    if (offsets) for (let i = 0; i < content.length; i++) offsets[i] = i;
    return { cleaned: content, removedCount: 0 };
  }
  strip(/[ \t]+(?=\n)/g);
  strip(/^\n+|\n+$/g);
  strip(/\n+(?=\n\n)/g);
  const cleaned = text;
  return { cleaned, removedCount };
}
