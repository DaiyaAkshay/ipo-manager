import { afterEach, describe, expect, it, vi } from 'vitest';

type PrefsModule = typeof import('../../src/renderer/src/fx/prefs');

/** A fresh copy of the module, so its in-memory cache starts empty. */
async function freshPrefs(): Promise<PrefsModule> {
  vi.resetModules();
  return import('../../src/renderer/src/fx/prefs');
}

function memoryStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    get length() { return map.size; },
    clear: () => map.clear(),
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    key: (i: number) => Array.from(map.keys())[i] ?? null,
    removeItem: (k: string) => { map.delete(k); },
    setItem: (k: string, v: string) => { map.set(k, String(v)); },
  };
}

const g = globalThis as { localStorage?: unknown };

afterEach(() => {
  delete g.localStorage;
});

describe('defaults', () => {
  it('match the contract', async () => {
    const { DEFAULT_UI_PREFS } = await freshPrefs();
    expect(DEFAULT_UI_PREFS).toEqual({
      soundPack: 'off',
      lastSoundPack: 'minimal',
      volume: 0.6,
      speakSummary: false,
      theme: 'dark',
      motion: 'auto',
      userName: '',
      whatsNewSeen: '',
    });
  });

  it('are used when there is no localStorage (node), and changes stay in memory', async () => {
    expect(g.localStorage).toBeUndefined();
    const { getUiPrefs, setUiPrefs, DEFAULT_UI_PREFS } = await freshPrefs();
    expect(getUiPrefs()).toEqual(DEFAULT_UI_PREFS);
    expect(setUiPrefs({ theme: 'ledger' }).theme).toBe('ledger');
    expect(getUiPrefs().theme).toBe('ledger');
  });

  it('survive a localStorage that throws', async () => {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() { throw new Error('denied'); },
    });
    const { getUiPrefs, setUiPrefs, DEFAULT_UI_PREFS } = await freshPrefs();
    expect(getUiPrefs()).toEqual(DEFAULT_UI_PREFS);
    expect(() => setUiPrefs({ volume: 0.2 })).not.toThrow();
    expect(getUiPrefs().volume).toBe(0.2);
  });
});

describe('validation', () => {
  it('clamps volume to 0..1 and ignores non-numbers', async () => {
    const { setUiPrefs, getUiPrefs } = await freshPrefs();
    expect(setUiPrefs({ volume: 1.7 }).volume).toBe(1);
    expect(setUiPrefs({ volume: -3 }).volume).toBe(0);
    expect(setUiPrefs({ volume: 0.35 }).volume).toBe(0.35);
    setUiPrefs({ volume: Number.NaN });
    setUiPrefs({ volume: '0.9' as unknown as number });
    expect(getUiPrefs().volume).toBe(0.35);
  });

  it('rejects unknown enum values and wrong types', async () => {
    const { setUiPrefs, getUiPrefs, DEFAULT_UI_PREFS } = await freshPrefs();
    setUiPrefs({ soundPack: 'loud' as never, theme: 'neon' as never, motion: 'fast' as never, lastSoundPack: 'off' as never });
    setUiPrefs({ speakSummary: 'yes' as never, userName: 42 as never });
    expect(getUiPrefs()).toEqual(DEFAULT_UI_PREFS);
    setUiPrefs({ soundPack: 'classic', theme: 'amoled', motion: 'reduced', speakSummary: true });
    expect(getUiPrefs()).toMatchObject({ soundPack: 'classic', theme: 'amoled', motion: 'reduced', speakSummary: true });
  });

  it('remembers the last pack that was not off', async () => {
    const { setUiPrefs, getUiPrefs } = await freshPrefs();
    setUiPrefs({ soundPack: 'classic' });
    expect(getUiPrefs().lastSoundPack).toBe('classic');
    setUiPrefs({ soundPack: 'off' });
    expect(getUiPrefs()).toMatchObject({ soundPack: 'off', lastSoundPack: 'classic' });
  });

  it('cleans the greeting name (no control characters, max 40) without trimming spaces', async () => {
    const { setUiPrefs } = await freshPrefs();
    expect(setUiPrefs({ userName: 'Akshay\n\tD' }).userName).toBe('AkshayD');
    expect(setUiPrefs({ userName: 'Akshay ' }).userName).toBe('Akshay '); // typing a space must work
    expect(setUiPrefs({ userName: 'x'.repeat(80) }).userName).toHaveLength(40);
  });

  it('sanitizeUiPrefs keeps valid fields and fills the rest from the base', async () => {
    const { sanitizeUiPrefs, DEFAULT_UI_PREFS } = await freshPrefs();
    expect(sanitizeUiPrefs(null)).toEqual(DEFAULT_UI_PREFS);
    expect(sanitizeUiPrefs([1, 2])).toEqual(DEFAULT_UI_PREFS);
    expect(sanitizeUiPrefs({ theme: 'ledger', volume: 9, soundPack: 'nope' })).toEqual({ ...DEFAULT_UI_PREFS, theme: 'ledger', volume: 1 });
  });
});

describe('store', () => {
  it('returns the same object until something changes', async () => {
    const { getUiPrefs, setUiPrefs } = await freshPrefs();
    const a = getUiPrefs();
    expect(getUiPrefs()).toBe(a);
    expect(setUiPrefs({ theme: 'dark' })).toBe(a); // no-op
    const b = setUiPrefs({ theme: 'amoled' });
    expect(b).not.toBe(a);
    expect(getUiPrefs()).toBe(b);
    expect(Object.isFrozen(b)).toBe(true);
  });

  it('notifies subscribers on real changes only, until they unsubscribe', async () => {
    const { setUiPrefs, subscribeUiPrefs } = await freshPrefs();
    const seen: string[] = [];
    const off = subscribeUiPrefs(p => seen.push(p.theme));
    setUiPrefs({ theme: 'ledger' });
    setUiPrefs({ theme: 'ledger' });
    setUiPrefs({ soundPack: 'bogus' as never });
    setUiPrefs({ theme: 'amoled' });
    off();
    setUiPrefs({ theme: 'dark' });
    expect(seen).toEqual(['ledger', 'amoled']);
  });
});

describe('persistence', () => {
  it("writes 'ipo.uiPrefs.v1' and reads it back after a restart", async () => {
    const storage = memoryStorage();
    g.localStorage = storage;
    const first = await freshPrefs();
    first.setUiPrefs({ soundPack: 'minimal', volume: 0.25, userName: 'Akshay' });
    expect(JSON.parse(storage.map.get('ipo.uiPrefs.v1')!)).toMatchObject({ soundPack: 'minimal', volume: 0.25, userName: 'Akshay' });

    const second = await freshPrefs();
    expect(second.getUiPrefs()).toMatchObject({ soundPack: 'minimal', lastSoundPack: 'minimal', volume: 0.25, userName: 'Akshay' });
  });

  it('falls back to defaults on corrupt JSON', async () => {
    g.localStorage = memoryStorage({ 'ipo.uiPrefs.v1': '{not json' });
    const { getUiPrefs, DEFAULT_UI_PREFS } = await freshPrefs();
    expect(getUiPrefs()).toEqual(DEFAULT_UI_PREFS);
  });

  it('keeps the valid parts of a hand-edited value', async () => {
    g.localStorage = memoryStorage({
      'ipo.uiPrefs.v1': JSON.stringify({ soundPack: 'classic', volume: 5, theme: 'sepia', speakSummary: true, extra: 1 }),
    });
    const { getUiPrefs, DEFAULT_UI_PREFS } = await freshPrefs();
    expect(getUiPrefs()).toEqual({ ...DEFAULT_UI_PREFS, soundPack: 'classic', volume: 1, speakSummary: true });
  });
});
