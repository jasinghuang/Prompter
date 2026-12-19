import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useAutoScroll } from './useAutoScroll';

let nowMs = 0;
let rafQueue: FrameRequestCallback[] = [];

beforeEach(() => {
  nowMs = 0;
  rafQueue = [];
  vi.stubGlobal('performance', { now: () => nowMs });
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    rafQueue.push(cb);
    return rafQueue.length;
  });
  vi.stubGlobal('cancelAnimationFrame', () => {});
});
afterEach(() => vi.unstubAllGlobals());

function tickFrames(frames: number, frameMs: number) {
  for (let i = 0; i < frames; i++) {
    nowMs += frameMs;
    const queue = rafQueue.slice();
    rafQueue = [];
    queue.forEach((cb) => cb(nowMs));
  }
}

function makeViewport() {
  const el = { scrollTop: 0, scrollHeight: 2000, clientHeight: 800 } as unknown as HTMLElement;
  return el;
}

describe('useAutoScroll', () => {
  it('running=false 时不位移', () => {
    const vp = makeViewport();
    renderHook(() =>
      useAutoScroll({ running: false, pxPerSec: 100, getViewport: () => vp, getMaxOffset: () => 1000, onTick: () => {}, onReachEnd: () => {} })
    );
    tickFrames(20, 50);
    expect(vp.scrollTop).toBe(0);
  });

  it('running=true 时按 pxPerSec 连续位移', () => {
    const vp = makeViewport();
    renderHook(() =>
      useAutoScroll({ running: true, pxPerSec: 100, getViewport: () => vp, getMaxOffset: () => 1000, onTick: () => {}, onReachEnd: () => {} })
    );
    tickFrames(10, 50); // 500ms × 100px/s = 50px
    expect(vp.scrollTop).toBe(50);
  });

  it('支持亚像素位移', () => {
    const vp = makeViewport();
    renderHook(() =>
      useAutoScroll({ running: true, pxPerSec: 10, getViewport: () => vp, getMaxOffset: () => 1000, onTick: () => {}, onReachEnd: () => {} })
    );
    tickFrames(1, 16); // 16ms × 10px/s = 0.16px
    expect(vp.scrollTop).toBeCloseTo(0.16, 2);
  });

  it('到达 maxOffset 触发 onReachEnd 并夹到 max', () => {
    const onReachEnd = vi.fn();
    const vp = makeViewport();
    renderHook(() =>
      useAutoScroll({ running: true, pxPerSec: 1000, getViewport: () => vp, getMaxOffset: () => 100, onTick: () => {}, onReachEnd })
    );
    tickFrames(10, 50);
    expect(vp.scrollTop).toBe(100);
    expect(onReachEnd).toHaveBeenCalled();
  });

  it('onTick 回调最新 scrollTop', () => {
    const onTick = vi.fn();
    const vp = makeViewport();
    renderHook(() =>
      useAutoScroll({ running: true, pxPerSec: 100, getViewport: () => vp, getMaxOffset: () => 1000, onTick, onReachEnd: () => {} })
    );
    tickFrames(10, 50);
    expect(onTick).toHaveBeenLastCalledWith(50);
  });
  it('传入 getPxPerSec 时按当前位置动态平滑调整滚动速率', () => {
    const vp = makeViewport();
    // First 50px uses slower speed (50 px/s), once scrolled past 50px ramps up to 200 px/s
    const getPxPerSec = (scrollTop: number) => (scrollTop < 50 ? 50 : 200);
    renderHook(() =>
      useAutoScroll({
        running: true,
        pxPerSec: 100,
        getPxPerSec,
        getViewport: () => vp,
        getMaxOffset: () => 2000,
        onTick: () => {},
        onReachEnd: () => {},
      })
    );
    // Start at scrollTop=0 -> speed starts at 50 px/s -> 1s moves ~50px
    tickFrames(20, 50);
    expect(vp.scrollTop).toBeCloseTo(50, 0);

    // Now past 50px -> smoothed speed ramps smoothly toward 200 px/s over the next second
    const before = vp.scrollTop;
    tickFrames(20, 50);
    const moved = vp.scrollTop - before;
    expect(moved).toBeGreaterThan(150);
    expect(moved).toBeLessThan(200);
  });
});

it('后台恢复的大帧间隔不跳过稿件或直接读完', () => {
  const vp = makeViewport();
  const onReachEnd = vi.fn();
  renderHook(() => useAutoScroll({ running: true, pxPerSec: 100, getViewport: () => vp, getMaxOffset: () => 100, onTick: () => {}, onReachEnd }));
  tickFrames(1, 5000);
  expect(vp.scrollTop).toBeLessThan(10);
  expect(onReachEnd).not.toHaveBeenCalled();
});

it('仅有一行的短稿也会停留到读完，且只结束一次', () => {
  const vp = makeViewport();
  const onReachEnd = vi.fn();
  renderHook(() => useAutoScroll({
    running: true, pxPerSec: 20, getViewport: () => vp, getMaxOffset: () => 0,
    getTailMs: () => 1000, onTick: vi.fn(), onReachEnd,
  }));
  tickFrames(19, 50);
  expect(onReachEnd).not.toHaveBeenCalled();
  tickFrames(10, 50);
  expect(onReachEnd).toHaveBeenCalledTimes(1);
});
