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
export function cleanScriptContent(content: string, rules: string[]): CleanResult {
  const validRules = getValidRules(rules);
  if (!content || validRules.length === 0) {
    return { cleaned: content, removedCount: 0 };
  }

  const normalizedRules = validRules.map(normalizeRuleText);
  const lines = content.split(/\r?\n/);
  const keptLines: string[] = [];
  let removedCount = 0;

  for (const line of lines) {
    const trimmedStart = normalizeRuleText(line.trimStart());
    const matchesPrefix = trimmedStart.length > 0 && normalizedRules.some((rule) => trimmedStart.startsWith(rule));
    if (matchesPrefix) {
      removedCount += 1;
      continue;
    }
    keptLines.push(line);
  }

  let text = keptLines.join('\n');

  for (const rule of validRules) {
    const pattern = new RegExp(escapeRegExp(rule).replace(/[：:]/g, '[：:]'), 'g');
    text = text.replace(pattern, () => {
      removedCount += 1;
      return '';
    });
  }

  if (removedCount === 0) {
    return { cleaned: content, removedCount: 0 };
  }

  const cleaned = text
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^\n+|\n+$/g, '');

  return { cleaned, removedCount };
}
