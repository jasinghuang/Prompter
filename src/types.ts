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

export type ScrollMode = 'manual' | 'auto';

export type TextAlign = 'left' | 'center' | 'right';

/** 智能拆分模式：paragraph=按空行 / keyword=按关键词 */
export type SplitMode = 'paragraph' | 'keyword';

/** 视线引导条纵向位置：top=偏上贴近镜头 / center=居中适配分光镜 */
export type GuidePosition = 'top' | 'center';

/** 开拍倒计时秒数：0=立即开始 / 3=3秒准备缓冲 */
export type CountdownSeconds = 0 | 3;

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
  /** 视线引导带位置，默认 top（贴近横屏/平板上方镜头） */
  guidePosition: GuidePosition;
  /** 开拍前倒计时，默认 0（立即开始） */
  countdownSeconds: CountdownSeconds;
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
  guidePosition: 'top',
  countdownSeconds: 0,
};

export const FONT_SIZE_MIN = 24;
export const FONT_SIZE_MAX = 120;
export const LETTER_SPACING_MIN = 0;
export const LETTER_SPACING_MAX = 0.3;
export const LINE_HEIGHT_MIN = 1.0;
export const LINE_HEIGHT_MAX = 2.5;
export const PADDING_MIN = 4;
export const PADDING_MAX = 20;
