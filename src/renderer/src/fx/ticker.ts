/**
 * One shared minute clock for everything that shows an age (freshness rings,
 * greeting): a single 60 s interval while anything listens — not one timer per
 * ring — plus an immediate tick when the window becomes visible again.
 */
import { useSyncExternalStore } from 'react';

const TICK_MS = 60_000;

let now = Date.now();
let timer: ReturnType<typeof setInterval> | null = null;
const listeners = new Set<() => void>();

function tick(): void {
  now = Date.now();
  for (const cb of Array.from(listeners)) {
    try { cb(); } catch { /* ignore */ }
  }
}

function onVisibility(): void {
  if (typeof document !== 'undefined' && document.visibilityState === 'visible') tick();
}

export function subscribeMinuteTick(cb: () => void): () => void {
  listeners.add(cb);
  if (!timer) {
    now = Date.now(); // we may have been idle for a while
    timer = setInterval(tick, TICK_MS);
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility);
  }
  return () => {
    listeners.delete(cb);
    if (!listeners.size && timer) {
      clearInterval(timer);
      timer = null;
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility);
    }
  };
}

/** Time of the last tick (ms). Stable between ticks, as React's store contract needs. */
export function getMinuteTick(): number {
  if (!timer && Date.now() - now >= TICK_MS) now = Date.now(); // idle: catch up, at most once a minute
  return now;
}

/** Re-renders the caller once a minute; returns the tick time in ms. */
export function useMinuteTick(): number {
  return useSyncExternalStore(subscribeMinuteTick, getMinuteTick, getMinuteTick);
}
