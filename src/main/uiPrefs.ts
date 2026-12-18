/**
 * UI settings the main process acts on itself. The renderer keeps its
 * look-and-sound prefs in localStorage; this file only holds what main needs
 * without asking the renderer — today, whether a bank window waiting for the
 * user raises a Windows notification and flashes the taskbar
 * (userTurnAlerts.ts).
 *
 * Stored as plain JSON in <userData>/data/ui-prefs.json: not secret, readable
 * while the vault is locked, and not part of the synced vault (per PC).
 * No Electron import at load time (unit-tested in tests/main).
 */

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export interface MainUiPrefs {
  /** Windows notification + taskbar flash when a bank window needs the user. */
  desktopAlerts: boolean;
}

export const DEFAULT_MAIN_UI_PREFS: Readonly<MainUiPrefs> = Object.freeze({ desktopAlerts: true });

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};

/** Known keys with valid values from a parsed file; the rest falls back to the defaults. */
export function normalizeMainUiPrefs(raw: unknown): MainUiPrefs {
  const src = asRecord(raw);
  return {
    desktopAlerts: typeof src.desktopAlerts === 'boolean' ? src.desktopAlerts : DEFAULT_MAIN_UI_PREFS.desktopAlerts,
  };
}

/** Apply a renderer patch: only known keys of the right type are taken. */
export function mergeMainUiPrefs(current: MainUiPrefs, patch: unknown): MainUiPrefs {
  const p = asRecord(patch);
  return {
    desktopAlerts: typeof p.desktopAlerts === 'boolean' ? p.desktopAlerts : current.desktopAlerts,
  };
}

/** Next to vault.db, honouring the same IPO_DATA_DIR override as db/connection.ts getDataDir(). */
export function mainUiPrefsPath(): string {
  if (process.env.IPO_DATA_DIR) return join(process.env.IPO_DATA_DIR, 'ui-prefs.json');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { app } = require('electron') as typeof import('electron');
  return join(app.getPath('userData'), 'data', 'ui-prefs.json');
}

let cache: { path: string; prefs: MainUiPrefs } | null = null;

/** Current prefs; the defaults when the file is missing or unreadable. Never throws. */
export function getMainUiPrefs(): MainUiPrefs {
  let path: string;
  try {
    path = mainUiPrefsPath();
  } catch {
    return { ...DEFAULT_MAIN_UI_PREFS };
  }
  if (cache?.path === path) return { ...cache.prefs };
  let prefs: MainUiPrefs = { ...DEFAULT_MAIN_UI_PREFS };
  try {
    if (existsSync(path)) prefs = normalizeMainUiPrefs(JSON.parse(readFileSync(path, 'utf8')));
  } catch (e) {
    console.warn('[UiPrefs] Could not read ui-prefs.json — using defaults:', (e as Error)?.message ?? e);
  }
  cache = { path, prefs };
  return { ...prefs };
}

/**
 * Merge `patch` and save. Returns the prefs now in effect; if the file can't
 * be written they still apply for this session (logged). Never throws.
 */
export function setMainUiPrefs(patch: unknown): MainUiPrefs {
  const next = mergeMainUiPrefs(getMainUiPrefs(), patch);
  let path: string;
  try {
    path = mainUiPrefsPath();
  } catch {
    return { ...next };
  }
  try {
    mkdirSync(dirname(path), { recursive: true });
    const tmp = `${path}.tmp`;
    writeFileSync(tmp, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
    renameSync(tmp, path);
  } catch (e) {
    console.warn('[UiPrefs] Could not save ui-prefs.json (kept for this session):', (e as Error)?.message ?? e);
  }
  cache = { path, prefs: next };
  return { ...next };
}
