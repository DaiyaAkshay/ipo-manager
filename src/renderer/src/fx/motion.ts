/**
 * Reduced motion: on when Windows asks for it ("Animation effects" off →
 * prefers-reduced-motion) OR when the in-app Motion setting is "Reduced".
 * CSS follows the same rule through `:root[data-motion="reduced"]` plus the
 * media query; JS effects (count-up, confetti, theme fade) ask this module.
 */
import { useSyncExternalStore } from 'react';
import { getUiPrefs, subscribeUiPrefs } from './prefs';

const QUERY = '(prefers-reduced-motion: reduce)';

function motionQuery(): MediaQueryList | null {
  try {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return null;
    return window.matchMedia(QUERY);
  } catch {
    return null;
  }
}

/** True when animations should be skipped (OS setting or in-app "Reduced"). */
export function prefersReducedMotion(): boolean {
  if (getUiPrefs().motion === 'reduced') return true;
  return motionQuery()?.matches === true;
}

/** Calls `cb` when either the OS setting or the in-app setting changes. */
export function subscribeReducedMotion(cb: () => void): () => void {
  const unsubscribePrefs = subscribeUiPrefs(() => cb());
  const mql = motionQuery();
  const onChange = () => cb();
  if (mql) {
    if (typeof mql.addEventListener === 'function') mql.addEventListener('change', onChange);
    else if (typeof mql.addListener === 'function') mql.addListener(onChange);
  }
  return () => {
    unsubscribePrefs();
    if (mql) {
      if (typeof mql.removeEventListener === 'function') mql.removeEventListener('change', onChange);
      else if (typeof mql.removeListener === 'function') mql.removeListener(onChange);
    }
  };
}

/** React binding for prefersReducedMotion(); re-renders when either source changes. */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribeReducedMotion, prefersReducedMotion, () => false);
}

/** Mirror the current state onto <html data-motion="reduced|full"> for CSS. */
export function applyMotionAttribute(): void {
  if (typeof document === 'undefined' || !document.documentElement) return;
  document.documentElement.dataset.motion = prefersReducedMotion() ? 'reduced' : 'full';
}
