/**
 * Theme switching. The theme lives on <html data-theme="dark|amoled|ledger">.
 * Convention: applyTheme ALWAYS sets the attribute, including data-theme="dark"
 * (it never removes it). Dark has no override block in themes.css, so
 * data-theme="dark" and no attribute both render today's look exactly.
 *
 * Importing this module applies the saved theme and motion attribute at once,
 * before React renders, so a Ledger (light) user never sees a dark flash.
 */
import { useEffect, useLayoutEffect } from 'react';
import { getUiPrefs, subscribeUiPrefs, THEME_NAMES, type ThemeName } from './prefs';
import { applyMotionAttribute, prefersReducedMotion, subscribeReducedMotion } from './motion';

const FADE_CLASS = 'theme-fading';
const FADE_MS = 400;
let fadeTimer: ReturnType<typeof setTimeout> | null = null;
/**
 * The theme most recently asked for. A view transition applies its change a
 * frame later (or, when skipped, in a queued task), so the DOM can lag behind:
 * every pending callback applies THIS value, so the last request always wins.
 */
let requested: ThemeName | null = null;
/**
 * View transitions started whose callback has not run yet. While one is on its
 * way to `requested`, asking for that same theme again must not start another
 * transition: a new one skips the running one, and the fade is lost (the theme
 * picker calls applyTheme, then saves the setting, whose subscriber in
 * useThemeSync calls applyTheme again with the same name).
 */
let inFlight = 0;

function root(): HTMLElement | null {
  return typeof document !== 'undefined' && document.documentElement ? document.documentElement : null;
}

/**
 * Apply a theme. With `animate`, the change cross-fades: through
 * document.startViewTransition when available, otherwise by putting
 * `theme-fading` on <html> for 400 ms (its transition rules live in
 * themes.css). Under reduced motion the switch is instant. Unknown names fall
 * back to 'dark'. Re-applying the current theme does nothing. Quick successive
 * calls (a keyboard run through the theme picker) end on the last one asked for.
 */
export function applyTheme(theme: ThemeName, opts: { animate?: boolean } = {}): void {
  const el = root();
  if (!el) return;
  const name: ThemeName = (THEME_NAMES as readonly string[]).includes(theme) ? theme : 'dark';
  // A switch to this very theme is already on its way.
  if (requested === name && inFlight > 0) return;
  // Nothing to do only when it is on screen AND no other switch is still pending.
  if (el.dataset.theme === name && (requested === null || requested === name)) return;
  requested = name;

  const set = () => { el.dataset.theme = requested ?? name; };
  if (!opts.animate || prefersReducedMotion()) {
    set();
    return;
  }

  type Settles = { ready?: Promise<unknown>; finished?: Promise<unknown>; updateCallbackDone?: Promise<unknown> };
  const start = (document as unknown as { startViewTransition?: (cb: () => void) => Settles | undefined })
    .startViewTransition;
  if (typeof start === 'function') {
    let landed = false;
    const land = () => {
      if (landed) return;
      landed = true;
      inFlight = Math.max(0, inFlight - 1);
    };
    inFlight += 1;
    try {
      const vt = start.call(document, () => {
        land();
        set();
      });
      // A skipped transition (window hidden, a newer switch) still runs `set`,
      // but rejects these promises — keep that out of the console.
      const quiet = () => undefined;
      vt?.ready?.catch(quiet);
      vt?.finished?.catch(quiet);
      vt?.updateCallbackDone?.catch(quiet);
      return;
    } catch {
      land(); // the transition never started
      // fall through to the class-based fade
    }
  }

  el.classList.add(FADE_CLASS);
  set();
  if (fadeTimer) clearTimeout(fadeTimer);
  fadeTimer = setTimeout(() => {
    el.classList.remove(FADE_CLASS);
    fadeTimer = null;
  }, FADE_MS);
}

// useLayoutEffect warns when rendered on a server; there is none here, but keep
// the hook safe to import anywhere.
const useIsoLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

/**
 * Keep <html data-theme> and <html data-motion> in step with the preferences
 * (and with the Windows reduce-motion setting). Call once, near the top of App.
 * The first application is instant; later theme changes fade.
 *
 * It works through subscriptions, not React state, so it never re-renders the
 * component that calls it: dragging the volume slider or typing a name does
 * not re-render App and the whole dashboard under it.
 */
export function useThemeSync(): void {
  useIsoLayoutEffect(() => {
    applyTheme(getUiPrefs().theme); // instant (normally already applied at import)
    applyMotionAttribute();
    const offPrefs = subscribeUiPrefs(p => applyTheme(p.theme, { animate: true })); // no-op unless the theme changed
    const offMotion = subscribeReducedMotion(applyMotionAttribute); // in-app setting or Windows setting
    return () => {
      offPrefs();
      offMotion();
    };
  }, []);
}

// Apply the saved look before the first render (see header comment).
if (root()) {
  try {
    applyTheme(getUiPrefs().theme);
    applyMotionAttribute();
  } catch {
    // never block start-up over a cosmetic preference
  }
}
