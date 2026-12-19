import {
  Script, TeleprompterSettings, DEFAULT_SETTINGS,
  FONT_SIZE_MIN, FONT_SIZE_MAX, LETTER_SPACING_MIN, LETTER_SPACING_MAX,
  LINE_HEIGHT_MIN, LINE_HEIGHT_MAX, PADDING_MIN, PADDING_MAX,
} from '../types';
import { SPEED_MIN, SPEED_MAX } from '../lib/speed';

export const SCRIPTS_KEY = 'prompter_scripts';
export const SETTINGS_KEY = 'prompter_settings';
export const FILMED_KEY = 'prompter_filmed';

export type SaveError = 'quota' | 'unavailable';
export type ReadIssue = 'invalid' | 'unavailable' | null;
export interface Loaded<T> {
  value: T;
  issue: ReadIssue;
  raw?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function read<T>(key: string, fallback: T, validate: (value: unknown) => { value: T; invalid: boolean }): Loaded<T> {
  let raw: string | null;
  try { raw = localStorage.getItem(key); }
  catch { return { value: fallback, issue: 'unavailable' }; }
  if (raw === null) return { value: fallback, issue: null };
  try {
    const result = validate(JSON.parse(raw));
    return { value: result.value, issue: result.invalid ? 'invalid' : null, raw };
  } catch {
    return { value: fallback, issue: 'invalid', raw };
  }
}

export function writeJSON(key: string, value: unknown, recoveryRaw?: string): SaveError | null {
  try {
    const serialized = JSON.stringify(value);
    // A repair must never replace the only copy of the original data.
    if (recoveryRaw !== undefined) localStorage.setItem(key + '_recovery', recoveryRaw);
    localStorage.setItem(key, serialized);
    return null;
  } catch (error) {
    return error instanceof DOMException && (error.name === 'QuotaExceededError' || error.name === 'NS_ERROR_DOM_QUOTA_REACHED')
      ? 'quota' : 'unavailable';
  }
}

export function loadScripts(): Loaded<Script[]> {
  return read(SCRIPTS_KEY, [], (parsed) => {
    if (!Array.isArray(parsed)) return { value: [], invalid: true };
    const value: Script[] = [];
    const ids = new Set<string>();
    let invalid = false;
    const timestamp = (input: unknown, fallback: number) => {
      if (typeof input === 'number' && Number.isSafeInteger(input) && input >= 0 && input <= 8.64e15) return input;
      invalid = true;
      return fallback;
    };
    for (const item of parsed) {
      if (!isRecord(item) || typeof item.content !== 'string') { invalid = true; continue; }
      const id = typeof item.id === 'string' && item.id.trim() && !ids.has(item.id) ? item.id : crypto.randomUUID();
      const title = typeof item.title === 'string' ? item.title : '未命名稿件';
      if (id !== item.id || title !== item.title) invalid = true;
      ids.add(id);
      const createdAt = timestamp(item.createdAt, 0);
      const script: Script = { id, title, content: item.content, createdAt, updatedAt: timestamp(item.updatedAt, createdAt) };
      if (typeof item.starred === 'boolean') script.starred = item.starred;
      else if (item.starred !== undefined) invalid = true;
      if (typeof item.folder === 'string' && item.folder.trim()) script.folder = item.folder;
      else if (item.folder !== undefined) invalid = true;
      value.push(script);
    }
    return { value, invalid };
  });
}

export function saveScripts(scripts: Script[], recoveryRaw?: string): SaveError | null {
  return writeJSON(SCRIPTS_KEY, scripts, recoveryRaw);
}

export function loadSettings(): Loaded<TeleprompterSettings> {
  return read(SETTINGS_KEY, { ...DEFAULT_SETTINGS }, (parsed) => {
    const value = { ...DEFAULT_SETTINGS };
    if (!isRecord(parsed)) return { value, invalid: true };
    let invalid = false;
    const number = (key: keyof TeleprompterSettings, min: number, max: number, precision: number) => {
      const input = parsed[key];
      if (input === undefined) return DEFAULT_SETTINGS[key] as number;
      if (typeof input !== 'number' || !Number.isFinite(input)) { invalid = true; return DEFAULT_SETTINGS[key] as number; }
      const result = +Math.min(max, Math.max(min, input)).toFixed(precision);
      if (result !== input) invalid = true;
      return result;
    };
    value.fontSize = number('fontSize', FONT_SIZE_MIN, FONT_SIZE_MAX, 0);
    // A single saved size applied to both orientations before independent sizing.
    if (parsed.portraitFontSize !== undefined) {
      value.portraitFontSize = number('portraitFontSize', FONT_SIZE_MIN, FONT_SIZE_MAX, 0);
    } else if (parsed.fontSize === value.fontSize) {
      value.portraitFontSize = value.fontSize;
    }
    if (typeof parsed.dark === 'boolean') value.dark = parsed.dark;
    else if (parsed.dark !== undefined) invalid = true;
    value.letterSpacing = number('letterSpacing', LETTER_SPACING_MIN, LETTER_SPACING_MAX, 2);
    value.lineHeight = number('lineHeight', LINE_HEIGHT_MIN, LINE_HEIGHT_MAX, 2);
    value.horizontalPadding = number('horizontalPadding', PADDING_MIN, PADDING_MAX, 0);
    value.scrollSpeed = number('scrollSpeed', SPEED_MIN, SPEED_MAX, 0);
    if (typeof parsed.mirror === 'boolean') value.mirror = parsed.mirror;
    else if (parsed.mirror !== undefined) invalid = true;
    if (parsed.textAlign === 'left' || parsed.textAlign === 'center' || parsed.textAlign === 'right') value.textAlign = parsed.textAlign;
    else if (parsed.textAlign !== undefined) invalid = true;
    if (parsed.splitMode === 'paragraph' || parsed.splitMode === 'keyword') value.splitMode = parsed.splitMode;
    else if (parsed.splitMode !== undefined) invalid = true;
    if (typeof parsed.splitKeyword === 'string') value.splitKeyword = parsed.splitKeyword;
    else if (parsed.splitKeyword !== undefined) invalid = true;
    if (Array.isArray(parsed.cleanRules) && parsed.cleanRules.every((r) => typeof r === 'string')) {
      value.cleanRules = parsed.cleanRules.map((r) => r.trim()).filter(Boolean);
    } else if (parsed.cleanRules !== undefined) {
      invalid = true;
    }
    if (typeof parsed.autoCleanOnPaste === 'boolean') value.autoCleanOnPaste = parsed.autoCleanOnPaste;
    else if (parsed.autoCleanOnPaste !== undefined) invalid = true;
    return { value, invalid };
  });
}

export function saveSettings(settings: TeleprompterSettings, recoveryRaw?: string): SaveError | null {
  return writeJSON(SETTINGS_KEY, settings, recoveryRaw);
}

export function loadFilmed(): Loaded<Set<string>> {
  return read(FILMED_KEY, new Set<string>(), (parsed) => {
    if (!Array.isArray(parsed)) return { value: new Set<string>(), invalid: true };
    const ids = parsed.filter((id): id is string => typeof id === 'string' && !!id.trim());
    return { value: new Set(ids), invalid: ids.length !== parsed.length };
  });
}

export function saveFilmed(ids: Set<string>, recoveryRaw?: string): SaveError | null {
  return writeJSON(FILMED_KEY, [...ids], recoveryRaw);
}
