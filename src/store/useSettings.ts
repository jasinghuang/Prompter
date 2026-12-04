import { useCallback } from 'react';
import { TeleprompterSettings } from '../types';
import { loadSettings, saveSettings } from './storage';
import { useStoredState } from './useStoredState';

function mergeSettings(stored: TeleprompterSettings, initial: TeleprompterSettings, edited: TeleprompterSettings): TeleprompterSettings {
  const changes = Object.fromEntries(Object.entries(edited).filter(([key, value]) => value !== initial[key as keyof TeleprompterSettings]));
  return { ...stored, ...changes };
}

export function useSettings() {
  const { value: settings, setValue: setSettings, persistence } = useStoredState(loadSettings, saveSettings, mergeSettings);

  const updateSettings = useCallback((patch: Partial<TeleprompterSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  return { settings, updateSettings, persistence };
}
