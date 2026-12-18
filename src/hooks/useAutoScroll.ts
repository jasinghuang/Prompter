import { useEffect, useRef } from 'react';

interface Options {
  running: boolean;
  /** 基准每秒位移像素数 */
  pxPerSec: number;
  /** 可选：根据当前 scrollTop 动态返回目标每秒像素数（按行真实字数跟嘴变速） */
  getPxPerSec?: (scrollTop: number) => number;
  getViewport: () => HTMLElement | null;
  getMaxOffset: () => number;
  onTick: (scrollTop: number) => void;
  onReachEnd: () => void;
}

const SMOOTH_TAU_MS = 180;

/**
 * 自动滚动：用 requestAnimationFrame 更新 viewport.scrollTop，
 * 走浏览器原生滚动通道，与手动拖拽共享同一 scrollTop，无缝切换。
 */
export function useAutoScroll({ running, pxPerSec, getPxPerSec, getViewport, getMaxOffset, onTick, onReachEnd }: Options) {
  const onTickRef = useRef(onTick);
  onTickRef.current = onTick;
  const onReachEndRef = useRef(onReachEnd);
  onReachEndRef.current = onReachEnd;
  const getPxPerSecRef = useRef(getPxPerSec);
  getPxPerSecRef.current = getPxPerSec;
  const scrollRef = useRef(0);

  useEffect(() => {
    if (!running || pxPerSec <= 0) return;

    let last = performance.now();
    let id = 0;
    let ended = false;
    let currentSpeed = getPxPerSecRef.current ? getPxPerSecRef.current(scrollRef.current) : pxPerSec;

    const tick = (now: number) => {
      const vp = getViewport();
      if (vp) {
        // Resuming a throttled/background tab must not skip a large portion of the script.
        const delta = Math.min(now - last, 64);
        last = now;
        const max = getMaxOffset();
        const targetSpeed = getPxPerSecRef.current ? getPxPerSecRef.current(scrollRef.current) : pxPerSec;
        if (getPxPerSecRef.current && delta > 0) {
          const alpha = 1 - Math.exp(-delta / SMOOTH_TAU_MS);
          currentSpeed += (targetSpeed - currentSpeed) * alpha;
        } else {
          currentSpeed = targetSpeed;
        }
        const next = scrollRef.current + (currentSpeed * delta) / 1000;
        if (next >= max) {
          vp.scrollTop = max;
          scrollRef.current = max;
          onTickRef.current(max);
          if (!ended) {
            ended = true;
            onReachEndRef.current();
          }
          return;
        }
        vp.scrollTop = next;
        scrollRef.current = next;
        onTickRef.current(next);
      }
      id = requestAnimationFrame(tick);
    };

    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [running, pxPerSec, getViewport, getMaxOffset]);

  return scrollRef;
}
