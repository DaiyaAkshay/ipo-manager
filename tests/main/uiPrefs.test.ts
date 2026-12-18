import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  DEFAULT_MAIN_UI_PREFS,
  getMainUiPrefs,
  mergeMainUiPrefs,
  normalizeMainUiPrefs,
  setMainUiPrefs,
} from '../../src/main/uiPrefs';

describe('normalizeMainUiPrefs / mergeMainUiPrefs', () => {
  it('defaults desktop alerts to on and ignores invalid values', () => {
    expect(DEFAULT_MAIN_UI_PREFS).toEqual({ desktopAlerts: true });
    for (const raw of [null, undefined, 'x', 42, [], {}, { desktopAlerts: 'no' }, { desktopAlerts: 0 }]) {
      expect(normalizeMainUiPrefs(raw)).toEqual({ desktopAlerts: true });
    }
    expect(normalizeMainUiPrefs({ desktopAlerts: false, other: 1 })).toEqual({ desktopAlerts: false });
  });

  it('takes only known keys of the right type from a patch', () => {
    const current = { desktopAlerts: true };
    expect(mergeMainUiPrefs(current, { desktopAlerts: false })).toEqual({ desktopAlerts: false });
    expect(mergeMainUiPrefs(current, { desktopAlerts: 'false', theme: 'dark' })).toEqual({ desktopAlerts: true });
    expect(mergeMainUiPrefs(current, null)).toEqual({ desktopAlerts: true });
  });
});

describe('getMainUiPrefs / setMainUiPrefs (file)', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'ipo-ui-prefs-'));
    process.env.IPO_DATA_DIR = dir;
  });

  afterEach(() => {
    delete process.env.IPO_DATA_DIR;
    rmSync(dir, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  it('starts with the defaults when there is no file', () => {
    expect(getMainUiPrefs()).toEqual({ desktopAlerts: true });
    expect(existsSync(join(dir, 'ui-prefs.json'))).toBe(false);
  });

  it('saves a patch to ui-prefs.json and reads it back', () => {
    expect(setMainUiPrefs({ desktopAlerts: false })).toEqual({ desktopAlerts: false });
    expect(JSON.parse(readFileSync(join(dir, 'ui-prefs.json'), 'utf8'))).toEqual({ desktopAlerts: false });
    expect(getMainUiPrefs()).toEqual({ desktopAlerts: false });
    expect(setMainUiPrefs({ unknown: true })).toEqual({ desktopAlerts: false });
    expect(existsSync(join(dir, 'ui-prefs.json.tmp'))).toBe(false);
  });

  it('reads a file another session wrote, and survives a corrupt one', () => {
    writeFileSync(join(dir, 'ui-prefs.json'), JSON.stringify({ desktopAlerts: false }));
    expect(getMainUiPrefs()).toEqual({ desktopAlerts: false });

    const other = mkdtempSync(join(tmpdir(), 'ipo-ui-prefs-'));
    try {
      process.env.IPO_DATA_DIR = other;
      writeFileSync(join(other, 'ui-prefs.json'), '{ not json');
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      expect(getMainUiPrefs()).toEqual({ desktopAlerts: true });
    } finally {
      rmSync(other, { recursive: true, force: true });
    }
  });

  it('returns copies that callers cannot use to change the stored prefs', () => {
    const prefs = getMainUiPrefs();
    prefs.desktopAlerts = false;
    expect(getMainUiPrefs()).toEqual({ desktopAlerts: true });
  });
});
