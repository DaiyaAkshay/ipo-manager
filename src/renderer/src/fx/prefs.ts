/**
 * UI preferences for the "fun UI" layer: sound pack, volume, theme, motion,
 * greeting name. Stored per PC in localStorage (never in the vault), validated
 * on every read and write so a corrupt or hand-edited value can never break the
 * app. Works without localStorage (node tests): values then live in memory.
 */
import { useSyncExternalStore } from 'react';

export type SoundPack = 'off' | 'minimal' | 'classic';
export type ThemeName = 'dark' | 'amoled' | 'ledger';

export interface UiPrefs {
  soundPack: SoundPack;
  /** The last pack that was not 'off' — lets a mute toggle restore it. */
  lastSoundPack: 'minimal' | 'classic';
  /** Master volume, 0..1. */
  volume: number;
  /** Speak the bulk-refresh summary aloud ("6 of 7 updated"). */
  speakSummary: boolean;
  theme: ThemeName;
  /** 'reduced' turns every animation off even when Windows allows motion. */
  motion: 'auto' | 'reduced';
  /** Shown in the greeting. Raw (not trimmed) so typing a space works; trim when displaying. */
  userName: string;
  /** Version string of the last "What's new" card the user dismissed. */
  whatsNewSeen: string;
}

export const UI_PREFS_STORAGE_KEY = 'ipo.uiPrefs.v1';

export const SOUND_PACKS: readonly SoundPack[] = ['off', 'minimal', 'classic'];
export const THEME_NAMES: readonly ThemeName[] = ['dark', 'amoled', 'ledger'];

const LAST_PACKS: readonly UiPrefs['lastSoundPack'][] = ['minimal', 'classic'];
const MOTIONS: readonly UiPrefs['motion'][] = ['auto', 'reduced'];
const MAX_NAME_LENGTH = 40;
const MAX_SEEN_LENGTH = 64;

export const DEFAULT_UI_PREFS: UiPrefs = Object.freeze({
  soundPack: 'off',
  lastSoundPack: 'minimal',
  volume: 0.6,
  speakSummary: false,
  theme: 'dark',
  motion: 'auto',
  userName: '',
  whatsNewSeen: '',
});

function isOneOf<T extends string>(list: readonly T[], value: unknown): value is T {
  return typeof value === 'string' && (list as readonly string[]).includes(value);
}

function cleanText(value: string, max: number): string {
  // Control characters (newlines, tabs, NUL…) have no place in a one-line label.
  return value.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, max);
}

/**
 * Validate anything (parsed JSON, a patch) on top of `base`: fields with an
 * unknown enum value or the wrong type are ignored (the base value stays);
 * volume is clamped to 0..1.
 */
export function sanitizeUiPrefs(raw: unknown, base: UiPrefs = DEFAULT_UI_PREFS): UiPrefs {
  const src: Record<string, unknown> =
    raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const out: UiPrefs = { ...base };
  if (isOneOf(SOUND_PACKS, src.soundPack)) out.soundPack = src.soundPack;
  if (isOneOf(LAST_PACKS, src.lastSoundPack)) out.lastSoundPack = src.lastSoundPack;
  if (typeof src.volume === 'number' && Number.isFinite(src.volume)) {
    out.volume = Math.min(1, Math.max(0, src.volume));
  }
  if (typeof src.speakSummary === 'boolean') out.speakSummary = src.speakSummary;
  if (isOneOf(THEME_NAMES, src.theme)) out.theme = src.theme;
  if (isOneOf(MOTIONS, src.motion)) out.motion = src.motion;
  if (typeof src.userName === 'string') out.userName = cleanText(src.userName, MAX_NAME_LENGTH);
  if (typeof src.whatsNewSeen === 'string') out.whatsNewSeen = cleanText(src.whatsNewSeen, MAX_SEEN_LENGTH);
  return out;
}

// ── storage (guarded: missing in node tests, may throw when disabled) ───────

function storage(): Storage | null {
  try {
    const s = (globalThis as { localStorage?: Storage }).localStorage;
    return s && typeof s.getItem === 'function' && typeof s.setItem === 'function' ? s : null;
  } catch {
    return null;
  }
}

function readStored(): UiPrefs {
  const s = storage();
  if (!s) return DEFAULT_UI_PREFS;
  try {
    const raw = s.getItem(UI_PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_UI_PREFS;
    return Object.freeze(sanitizeUiPrefs(JSON.parse(raw)));
  } catch {
    return DEFAULT_UI_PREFS; // corrupt JSON → defaults (rewritten on the next change)
  }
}

function writeStored(prefs: UiPrefs): void {
  const s = storage();
  if (!s) return;
  try {
    s.setItem(UI_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Quota or a disabled store: keep the value in memory for this session.
  }
}

// ── store ───────────────────────────────────────────────────────────────────

let current: UiPrefs | null = null;
const listeners = new Set<(p: UiPrefs) => void>();
let storageListening = false;

function samePrefs(a: UiPrefs, b: UiPrefs): boolean {
  return (Object.keys(a) as Array<keyof UiPrefs>).every(k => Object.is(a[k], b[k]));
}

function emit(prefs: UiPrefs): void {
  for (const cb of Array.from(listeners)) {
    try { cb(prefs); } catch { /* one bad subscriber must not stop the others */ }
  }
}

/** Current preferences (cached; the same object until something changes). */
export function getUiPrefs(): UiPrefs {
  if (!current) current = readStored();
  return current;
}

/**
 * Merge a patch, validate it, persist it and notify subscribers (same tab).
 * Invalid fields are ignored. Choosing a pack other than 'off' also records it
 * as `lastSoundPack`. Returns the new (or unchanged) preferences.
 */
export function setUiPrefs(patch: Partial<UiPrefs>): UiPrefs {
  const prev = getUiPrefs();
  const next = sanitizeUiPrefs(patch, prev);
  if (patch && isOneOf(SOUND_PACKS, patch.soundPack) && patch.soundPack !== 'off') {
    next.lastSoundPack = patch.soundPack;
  }
  if (samePrefs(prev, next)) return prev;
  current = Object.freeze(next);
  writeStored(current);
  emit(current);
  return current;
}

function onStorage(e: StorageEvent): void {
  if (e.key !== null && e.key !== UI_PREFS_STORAGE_KEY) return;
  const fresh = readStored();
  if (current && samePrefs(current, fresh)) return;
  current = fresh;
  emit(fresh);
}

/** Subscribe to changes; returns an unsubscribe function. */
export function subscribeUiPrefs(cb: (p: UiPrefs) => void): () => void {
  listeners.add(cb);
  // Another window of the app changed the prefs → follow it.
  if (!storageListening && typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('storage', onStorage);
    storageListening = true;
  }
  return () => {
    listeners.delete(cb);
    if (!listeners.size && storageListening && typeof window !== 'undefined') {
      window.removeEventListener('storage', onStorage);
      storageListening = false;
    }
  };
}

function subscribeForReact(onChange: () => void): () => void {
  return subscribeUiPrefs(() => onChange());
}

/**
 * React binding: `[prefs, setPrefs]`, re-renders on EVERY change (volume
 * slider drags included). Fine for a settings panel; in a big component that
 * needs one field, prefer useUiPref.
 */
export function useUiPrefs(): [UiPrefs, (patch: Partial<UiPrefs>) => void] {
  const prefs = useSyncExternalStore(subscribeForReact, getUiPrefs, getUiPrefs);
  return [prefs, setUiPrefs];
}

/** One field, e.g. `useUiPref('userName')`: re-renders only when that field changes. */
export function useUiPref<K extends keyof UiPrefs>(key: K): UiPrefs[K] {
  const get = () => getUiPrefs()[key];
  return useSyncExternalStore(subscribeForReact, get, get);
}
