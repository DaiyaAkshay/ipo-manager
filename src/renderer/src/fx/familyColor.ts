/**
 * Family accent colours: a 3 px card edge, an 8 px sidebar dot and the Holdings
 * & Funds family rows. Each family gets a deterministic default; the user can
 * pick another in Edit Family (stored per PC in localStorage).
 */
import { useCallback, useSyncExternalStore, type CSSProperties } from 'react';

/**
 * Ten hues, ordered round the colour wheel. Each is ≥ 3.2:1 against the dark
 * page (#0b0c10), dark cards (#1c2230), AMOLED black, and the Ledger page
 * (#f6f1e7) and cards (#fffdf8) — WCAG's 3:1 for graphical marks on every theme.
 */
export const FAMILY_PALETTE: string[] = [
  '#d25465', // rose
  '#bc742c', // orange
  '#9d8325', // gold
  '#569030', // olive
  '#308f53', // green
  '#2f8c84', // teal
  '#3583b7', // azure
  '#6375d2', // blue
  '#9663d2', // violet
  '#ca48a7', // magenta
];

export const FAMILY_COLORS_STORAGE_KEY = 'ipo.familyColors.v1';

/**
 * Palette slot for a family id: a multiplicative hash, (3·id + 3) mod 10.
 * It depends on the id alone, so colours never shuffle when families are
 * reordered, and consecutive ids (families get autoincrement ids) land three
 * slots — about 108° of hue — apart, so the first ten families never share a
 * colour (a random-looking hash would collide for most 5-family households).
 */
export function familyPaletteIndex(familyId: number): number {
  const n = FAMILY_PALETTE.length;
  if (!Number.isFinite(familyId)) return 0;
  const id = Math.trunc(familyId) % n; // keeps the product small for any id
  return (((id * 3 + 3) % n) + n) % n;
}

/** '#abc' / '#AABBCC' → '#aabbcc'; anything else → null (no CSS injection). */
export function normalizeHexColor(color: unknown): string | null {
  if (typeof color !== 'string') return null;
  const m = color.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return null;
  const hex = m[1].toLowerCase();
  return hex.length === 3 ? `#${hex[0]}${hex[0]}${hex[1]}${hex[1]}${hex[2]}${hex[2]}` : `#${hex}`;
}

// ── overrides store ────────────────────────────────────────────────────────

function storage(): Storage | null {
  try {
    const s = (globalThis as { localStorage?: Storage }).localStorage;
    return s && typeof s.getItem === 'function' && typeof s.setItem === 'function' ? s : null;
  } catch {
    return null;
  }
}

function readOverrides(): Map<number, string> {
  const out = new Map<number, string>();
  const s = storage();
  if (!s) return out;
  try {
    const parsed: unknown = JSON.parse(s.getItem(FAMILY_COLORS_STORAGE_KEY) || '{}');
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
        const id = Number(key);
        const color = normalizeHexColor(value);
        if (Number.isFinite(id) && color) out.set(id, color);
      }
    }
  } catch {
    // corrupt JSON → no overrides
  }
  return out;
}

function writeOverrides(map: Map<number, string>): void {
  const s = storage();
  if (!s) return;
  try {
    s.setItem(FAMILY_COLORS_STORAGE_KEY, JSON.stringify(Object.fromEntries(map)));
  } catch {
    // keep it in memory for this session
  }
}

let overrides: Map<number, string> | null = null;
let version = 0;
const listeners = new Set<() => void>();

function getOverrides(): Map<number, string> {
  if (!overrides) overrides = readOverrides();
  return overrides;
}

function notify(): void {
  version += 1;
  for (const cb of Array.from(listeners)) {
    try { cb(); } catch { /* ignore */ }
  }
}

/** The family's colour: the user's choice, else its palette default. */
export function familyAccent(familyId: number): string {
  return getOverrides().get(familyId) ?? FAMILY_PALETTE[familyPaletteIndex(familyId)];
}

/** True when the user picked this family's colour (vs. the default). */
export function hasFamilyAccentOverride(familyId: number): boolean {
  return getOverrides().has(familyId);
}

/** Set (hex colour) or clear (null) a family's colour. Invalid colours are ignored. */
export function setFamilyAccent(familyId: number, color: string | null): void {
  if (!Number.isFinite(familyId)) return;
  const map = getOverrides();
  if (color === null) {
    if (!map.delete(familyId)) return;
  } else {
    const hex = normalizeHexColor(color);
    if (!hex || map.get(familyId) === hex) return;
    map.set(familyId, hex);
  }
  writeOverrides(map);
  notify();
}

/**
 * Inline style that exposes the colour to the .fx-family-* classes:
 * `<div className="family-accordion fx-family-edge" style={familyAccentStyle(accentOf(family.id))}>`.
 */
export function familyAccentStyle(color: string): CSSProperties {
  return { '--family-accent': color } as CSSProperties;
}

function onStorage(e: StorageEvent): void {
  if (e.key !== null && e.key !== FAMILY_COLORS_STORAGE_KEY) return;
  overrides = readOverrides();
  notify();
}

/** Subscribe to colour changes; returns an unsubscribe function. */
export function subscribeFamilyAccents(cb: () => void): () => void {
  listeners.add(cb);
  if (listeners.size === 1 && typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('storage', onStorage);
  }
  return () => {
    listeners.delete(cb);
    if (!listeners.size && typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
      window.removeEventListener('storage', onStorage);
    }
  };
}

const getVersion = () => version;

/** React binding: a lookup `(familyId) => colour` that changes identity on every edit. */
export function useFamilyAccents(): (familyId: number) => string {
  const v = useSyncExternalStore(subscribeFamilyAccents, getVersion, getVersion);
  // `v` is only the change signal: a new function identity re-renders memoised users.
  return useCallback((familyId: number) => familyAccent(familyId), [v]);
}
