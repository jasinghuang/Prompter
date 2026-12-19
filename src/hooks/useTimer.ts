import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * 墙钟计时器。start 起算、stop 停（不清零）、reset 停表并归零（回到顶部=新一条开拍）。
 * elapsedSeconds 每秒更新一次（向下取整显示用）。
 */
export function useTimer(initialSeconds = 0) {
  const [elapsedSeconds, setElapsedSeconds] = useState(initialSeconds);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const clear = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  const start = useCallback(() => {
    clear();
    intervalRef.current = setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
  }, [clear]);

  const stop = useCallback(() => {
    clear();
  }, [clear]);

  const reset = useCallback(() => {
    clear();
    setElapsedSeconds(0);
  }, [clear]);

  useEffect(() => clear, [clear]);

  return { elapsedSeconds, start, stop, reset };
}
