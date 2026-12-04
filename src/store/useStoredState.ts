import { useCallback, useEffect, useRef, useState } from 'react';
import type { Loaded, SaveError } from './storage';

export function useStoredState<T>(
  load: () => Loaded<T>,
  save: (value: T, recoveryRaw?: string) => SaveError | null,
  merge: (stored: T, initial: T, edited: T) => T,
) {
  const [initial] = useState(load);
  const [value, setValue] = useState(initial.value);
  const [readIssue, setReadIssue] = useState(initial.issue);
  const [saveError, setSaveError] = useState<SaveError | null>(null);
  const currentValue = useRef(value);
  currentValue.current = value;
  const savedValue = useRef<T | undefined>(initial.issue === null ? value : undefined);
  const isSaved = useCallback(() => savedValue.current === currentValue.current, []);
  const lastAttempt = useRef(value);
  const dirty = useRef(false);
  const unreadable = useRef(initial.issue === 'unavailable');
  const recoveryRaw = useRef(initial.issue === 'invalid' ? initial.raw : undefined);

  const retrySave = useCallback(() => {
    let next = value;
    if (unreadable.current) {
      const loaded = load();
      if (loaded.issue === 'unavailable') { setSaveError('unavailable'); return; }
      unreadable.current = false;
      if (!dirty.current) {
        lastAttempt.current = loaded.value;
        savedValue.current = loaded.issue === null ? loaded.value : undefined;
        setValue(loaded.value);
        setReadIssue(loaded.issue);
        recoveryRaw.current = loaded.issue === 'invalid' ? loaded.raw : undefined;
        setSaveError(null);
        return;
      }
      recoveryRaw.current = loaded.raw;
      // Data that was hidden by a read failure must survive edits made before access returned.
      next = merge(loaded.value, initial.value, value);
      lastAttempt.current = next;
      setValue(next);
    }
    const error = save(next, recoveryRaw.current);
    setSaveError(error);
    if (!error) {
      savedValue.current = next;
      recoveryRaw.current = undefined;
      dirty.current = false;
      setReadIssue(null);
    }
  }, [value, initial.value, load, save, merge]);

  useEffect(() => {
    // Loading defaults or sanitized data must not overwrite an existing record, including in StrictMode.
    if (lastAttempt.current === value) return;
    lastAttempt.current = value;
    dirty.current = true;
    retrySave();
  }, [value, retrySave]);

  return { value, setValue, persistence: { readIssue, saveError, retrySave, isSaved } };
}
