import { cleanScriptContent } from './clean';

export function cueStarts(text: string): number[] {
  const starts: number[] = [];
  let boundary = true;
  Array.from(text).forEach((char, i) => {
    if (/[，。！？；、／\n,!?;”」』）]/u.test(char)) boundary = true;
    else if (boundary && char.trim()) {
      starts.push(i);
      boundary = false;
    }
  });
  return starts;
}

export function cueSelection(content: string, rules: string[], index: number) {
  const offsets: number[] = [];
  const { cleaned } = cleanScriptContent(content, rules, offsets);
  const starts = cueStarts(cleaned);
  const from = starts.filter((i) => i <= index).pop() ?? starts[0] ?? 0;
  const to = starts.find((i) => i > from);
  const chars = Array.from(cleaned);
  const prefix = chars.slice(0, from).join('').length;
  const length = chars.slice(from, to).join('').replace(/[\s／]+$/u, '').length;
  const start = offsets[prefix] ?? 0;
  const end = length ? offsets[prefix + length - 1] + 1 : start;
  // Textarea selection offsets count a CRLF pair as a single newline.
  const textareaOffset = (i: number) => content.slice(0, i).replace(/\r\n/g, '\n').length;
  return { start: textareaOffset(start), end: textareaOffset(end), cueIndex: from };
}
