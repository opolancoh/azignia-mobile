/**
 * Temporary (the Perf log): wraps the global timers to count the timeouts waiting, the intervals running and the
 * animation frames asked for, to catch a loop the code review missed. Installed once, at the Perf log's import.
 */
const timeouts = new Set<unknown>();
const intervals = new Set<unknown>();
let frames = 0;

export const timerCounts = () => ({ timeouts: timeouts.size, intervals: intervals.size, frames });

let installed = false;

export function installTimerCounts() {
  if (installed) return;
  installed = true;
  const g = globalThis as unknown as Record<string, (...args: unknown[]) => unknown>;
  const { setTimeout: setT, clearTimeout: clearT, setInterval: setI, clearInterval: clearI, requestAnimationFrame: raf } = g;

  g.setTimeout = (fn: unknown, ms?: unknown, ...args: unknown[]) => {
    const id: unknown = setT(() => {
      timeouts.delete(id);
      if (typeof fn === 'function') fn(...args);
    }, ms);
    timeouts.add(id);
    return id;
  };
  g.clearTimeout = (id: unknown) => {
    timeouts.delete(id);
    return clearT(id);
  };
  g.setInterval = (...args: unknown[]) => {
    const id = setI(...args);
    intervals.add(id);
    return id;
  };
  g.clearInterval = (id: unknown) => {
    intervals.delete(id);
    return clearI(id);
  };
  if (raf) {
    g.requestAnimationFrame = (cb: unknown) => {
      frames++;
      return raf(cb);
    };
  }
}
