import { useCallback } from 'react';
import { loadFilmed, saveFilmed } from './storage';
import { useStoredState } from './useStoredState';

function mergeFilmed(stored: Set<string>, initial: Set<string>, edited: Set<string>): Set<string> {
  return new Set([...stored].filter((id) => !initial.has(id) || edited.has(id)).concat([...edited]));
}

export function useFilmed() {
  const { value: filmedIds, setValue: setFilmedIds, persistence } = useStoredState(loadFilmed, saveFilmed, mergeFilmed);

  const markFilmed = useCallback((id: string) => {
    setFilmedIds((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  }, []);

  const toggleFilmed = useCallback((id: string) => {
    setFilmedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const clearStale = useCallback((validIds: string[]) => {
    const valid = new Set(validIds);
    setFilmedIds((prev) => {
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (valid.has(id)) next.add(id);
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, []);

  const replaceFilmed = useCallback((ids: Iterable<string>) => {
    setFilmedIds(new Set(ids));
  }, []);

  /** 合并导入的已拍摄状态：仅同步本次导入稿件的已拍/未拍标记，不影响其余现有稿件 */
  const applyImportedFilmed = useCallback((importedFilmedIds: Iterable<string>, allImportedIds: Iterable<string>) => {
    const filmedSet = new Set(importedFilmedIds);
    setFilmedIds((prev) => {
      const next = new Set(prev);
      for (const id of allImportedIds) {
        if (filmedSet.has(id)) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }, []);

  const isFilmed = useCallback((id: string) => filmedIds.has(id), [filmedIds]);

  return { filmedIds, persistence, isFilmed, markFilmed, toggleFilmed, clearStale, replaceFilmed, applyImportedFilmed };
}
