import { afterEach, describe, expect, it, vi } from 'vitest';

type FamilyColorModule = typeof import('../../src/renderer/src/fx/familyColor');

async function fresh(): Promise<FamilyColorModule> {
  vi.resetModules();
  return import('../../src/renderer/src/fx/familyColor');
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
afterEach(() => { delete g.localStorage; });

// WCAG relative luminance / contrast, to hold the palette to its promise.
const luminance = (hex: string) => {
  const n = hex.replace('#', '');
  const [r, gg, b] = [0, 2, 4].map(i => parseInt(n.slice(i, i + 2), 16) / 255)
    .map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * gg + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe('FAMILY_PALETTE', () => {
  it('has 10 distinct hex colours', async () => {
    const { FAMILY_PALETTE } = await fresh();
    expect(FAMILY_PALETTE).toHaveLength(10);
    expect(new Set(FAMILY_PALETTE).size).toBe(10);
    for (const c of FAMILY_PALETTE) expect(c).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('reads (≥ 3:1) on the dark, AMOLED and Ledger backgrounds', async () => {
    const { FAMILY_PALETTE } = await fresh();
    for (const c of FAMILY_PALETTE) {
      for (const bg of ['#0b0c10', '#1c2230', '#000000', '#f6f1e7', '#fffdf8']) {
        expect(contrast(c, bg), `${c} on ${bg}`).toBeGreaterThanOrEqual(3);
      }
    }
  });
});

describe('familyAccent', () => {
  it('is stable and in the palette', async () => {
    const { familyAccent, FAMILY_PALETTE } = await fresh();
    for (const id of [1, 2, 3, 7, 10, 11, 123, 99_999, 0, -4, 2.7, Number.NaN]) {
      const c = familyAccent(id);
      expect(FAMILY_PALETTE).toContain(c);
      expect(familyAccent(id)).toBe(c);
    }
  });

  it('does not depend on the order families are asked for', async () => {
    const a = await fresh();
    const forward = [1, 2, 3, 4, 5].map(id => a.familyAccent(id));
    const b = await fresh();
    const backward = [5, 4, 3, 2, 1].map(id => b.familyAccent(id)).reverse();
    expect(backward).toEqual(forward);
  });

  it('gives the first ten family ids ten different colours', async () => {
    const { familyAccent } = await fresh();
    expect(new Set(Array.from({ length: 10 }, (_, i) => familyAccent(i + 1))).size).toBe(10);
  });
});

describe('setFamilyAccent (override)', () => {
  it('overrides one family, normalises the hex, and clears back to the default', async () => {
    const { familyAccent, setFamilyAccent, hasFamilyAccentOverride } = await fresh();
    const before3 = familyAccent(3);
    const before4 = familyAccent(4);
    setFamilyAccent(3, '#ABC');
    expect(familyAccent(3)).toBe('#aabbcc');
    expect(hasFamilyAccentOverride(3)).toBe(true);
    expect(familyAccent(4)).toBe(before4);
    setFamilyAccent(3, null);
    expect(familyAccent(3)).toBe(before3);
    expect(hasFamilyAccentOverride(3)).toBe(false);
  });

  it('ignores anything that is not a hex colour', async () => {
    const { familyAccent, setFamilyAccent } = await fresh();
    const before = familyAccent(2);
    for (const bad of ['red', 'url(x)', '#12345', '#ggg', 'rgb(1,2,3)', '']) setFamilyAccent(2, bad);
    expect(familyAccent(2)).toBe(before);
  });

  it('notifies subscribers on change only', async () => {
    const { setFamilyAccent, subscribeFamilyAccents } = await fresh();
    let calls = 0;
    const off = subscribeFamilyAccents(() => { calls += 1; });
    setFamilyAccent(1, '#112233');
    setFamilyAccent(1, '#112233'); // same colour
    setFamilyAccent(1, 'nope');
    setFamilyAccent(9, null); // nothing to clear
    setFamilyAccent(1, null);
    off();
    setFamilyAccent(1, '#445566');
    expect(calls).toBe(2);
  });

  it("persists to 'ipo.familyColors.v1' and survives a restart", async () => {
    const storage = memoryStorage();
    g.localStorage = storage;
    const first = await fresh();
    first.setFamilyAccent(5, '#123456');
    expect(JSON.parse(storage.map.get('ipo.familyColors.v1')!)).toEqual({ 5: '#123456' });
    const second = await fresh();
    expect(second.familyAccent(5)).toBe('#123456');
  });

  it('ignores corrupt or hand-edited storage', async () => {
    g.localStorage = memoryStorage({ 'ipo.familyColors.v1': '{oops' });
    const a = await fresh();
    expect(a.FAMILY_PALETTE).toContain(a.familyAccent(5));
    g.localStorage = memoryStorage({ 'ipo.familyColors.v1': JSON.stringify({ 5: 'javascript:alert(1)', 6: '#ABCDEF' }) });
    const b = await fresh();
    expect(b.FAMILY_PALETTE).toContain(b.familyAccent(5));
    expect(b.familyAccent(6)).toBe('#abcdef');
  });
});
