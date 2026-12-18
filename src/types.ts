export type ScriptFilter = { kind: 'all' } | { kind: 'starred' } | { kind: 'folder'; name: string };

export interface Script {
  id: string;
  title: string;
  content: string;
  createdAt: number;
  updatedAt: number;
  /** 星标（收藏），默认无 */
  starred?: boolean;
  /** 所属文件夹名（undefined = 未分组） */
  folder?: string;
}

export type TextAlign = 'left' | 'center' | 'right';

/** 智能拆分模式：paragraph=按空行 / keyword=按关键词 */
export type SplitMode = 'paragraph' | 'keyword';

export interface TeleprompterSettings {
  fontSize: number;
  letterSpacing: number;
  lineHeight: number;
  scrollSpeed: number;
  mirror: boolean;
  /** 阅读区左右内边距（百分比），默认 8 */
  horizontalPadding: number;
  /** 文本对齐，默认 left */
  textAlign: TextAlign;
  /** 智能拆分模式，默认 paragraph（按空行） */
  splitMode: SplitMode;
  /** 智能拆分关键词（空字符串 = 未设置），默认 '' */
  splitKeyword: string;
  /** 自动屏蔽/清理的文本规则（行首前缀删整行或精确匹配剔除） */
  cleanRules: string[];
  /** 粘贴稿件时自动执行清理 */
  autoCleanOnPaste: boolean;
}

export const DEFAULT_SETTINGS: TeleprompterSettings = {
  fontSize: 64,
  letterSpacing: 0.05,
  lineHeight: 1.6,
  scrollSpeed: 160,
  mirror: false,
  horizontalPadding: 8,
  textAlign: 'left',
  splitMode: 'paragraph',
  splitKeyword: '',
  cleanRules: ['注：'],
  autoCleanOnPaste: true,
};

export const FONT_SIZE_MIN = 24;
export const FONT_SIZE_MAX = 120;
export const LETTER_SPACING_MIN = 0;
export const LETTER_SPACING_MAX = 0.3;
export const LINE_HEIGHT_MIN = 1.0;
export const LINE_HEIGHT_MAX = 2.5;
export const PADDING_MIN = 4;
export const PADDING_MAX = 20;
