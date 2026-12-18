export interface Token {
  id: number;
  char: string;
}

const SPOKEN_CHAR_RE = /^[\p{L}\p{N}]$/u;

/** 判断字符是否为实际口播字（汉字、字母、数字），排除空白与中英文标点符号。 */
export function isSpokenChar(char: string): boolean {
  return SPOKEN_CHAR_RE.test(char);
}

/** 用 Array.from 按码点拆分，正确处理中文与多码点字符。 */
export function tokenize(content: string): Token[] {
  return Array.from(content).map((char, index) => ({ id: index, char }));
}

/** 可读口播字数：仅统计文字与数字，排除空白及中英文标点符号。 */
export function countReadableChars(content: string): number {
  let count = 0;
  for (const ch of content) {
    if (isSpokenChar(ch)) count += 1;
  }
  return count;
}
