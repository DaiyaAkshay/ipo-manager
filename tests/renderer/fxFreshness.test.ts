import { describe, expect, it } from 'vitest';
import { freshnessOf } from '../../src/renderer/src/fx/freshness';
import { formatAgeLong, parseTimestamp } from '../../src/renderer/src/fx/time';

const NOW = Date.UTC(2026, 11, 17, 9, 0, 0);
const H = 3_600_000;
const ago = (ms: number) => new Date(NOW - ms).toISOString();

describe('parseTimestamp', () => {
  it('reads ISO strings and SQLite UTC strings alike', () => {
    expect(parseTimestamp('2026-12-17T09:12:53.000Z')).toBe(Date.UTC(2026, 11, 17, 9, 12, 53));
    expect(parseTimestamp('2026-12-17 09:12:53')).toBe(Date.UTC(2026, 11, 17, 9, 12, 53));
    expect(parseTimestamp(' 2026-12-17 09:12 ')).toBe(Date.UTC(2026, 11, 17, 9, 12, 0));
  });

  it('is NaN for missing or unusable values', () => {
    for (const v of [null, undefined, '', '   ', 'yesterday', 42 as unknown as string]) {
      expect(Number.isNaN(parseTimestamp(v))).toBe(true);
    }
  });
});

describe('formatAgeLong', () => {
  it('reads naturally', () => {
    expect(formatAgeLong(30_000)).toBe('just now');
    expect(formatAgeLong(5 * 60_000)).toBe('5 min ago');
    expect(formatAgeLong(H)).toBe('1 hour ago');
    expect(formatAgeLong(3 * H)).toBe('3 hours ago');
    expect(formatAgeLong(24 * H)).toBe('1 day ago');
    expect(formatAgeLong(4 * 24 * H + 5 * H)).toBe('4 days ago');
  });
});

describe('freshnessOf', () => {
  it('never fetched → dashed grey, full', () => {
    for (const v of [null, undefined, '']) {
      expect(freshnessOf(v, NOW)).toEqual({ state: 'never', fraction: 1, color: 'var(--text-3)', ageMs: null, title: 'Never fetched' });
    }
    expect(freshnessOf('garbage', NOW)).toMatchObject({ state: 'never', title: 'Update time unknown' });
  });

  it('is full and green when just fetched (and for future clock skew)', () => {
    expect(freshnessOf(ago(0), NOW)).toMatchObject({ state: 'fresh', fraction: 1, color: 'var(--success)', title: 'Updated just now' });
    expect(freshnessOf(new Date(NOW + 5 * 60_000).toISOString(), NOW)).toMatchObject({ state: 'fresh', fraction: 1, ageMs: 0 });
  });

  it('drains linearly to a quarter at 72 h, green above 0.6 and amber below', () => {
    const day = freshnessOf(ago(24 * H), NOW);
    expect(day.fraction).toBeCloseTo(0.75, 10);
    expect(day).toMatchObject({ state: 'fresh', color: 'var(--success)', title: 'Updated 1 day ago' });

    const aging = freshnessOf(ago(40 * H), NOW);
    expect(aging.fraction).toBeCloseTo(1 - 0.75 * (40 / 72), 10);
    expect(aging).toMatchObject({ state: 'aging', color: 'var(--warn)' });

    const limit = freshnessOf(ago(72 * H), NOW);
    expect(limit.fraction).toBeCloseTo(0.25, 10);
    expect(limit.state).toBe('aging');
  });

  it('turns red once stale and keeps draining to a sliver', () => {
    const justStale = freshnessOf(ago(72 * H + 1000), NOW);
    expect(justStale.state).toBe('stale');
    expect(justStale.color).toBe('var(--danger)');
    expect(justStale.fraction).toBeCloseTo(0.25, 4);

    const halfway = freshnessOf(ago(72 * H + 13.5 * 24 * H), NOW);
    expect(halfway.fraction).toBeCloseTo(0.125, 10);

    expect(freshnessOf(ago(60 * 24 * H), NOW).fraction).toBe(0.08);
  });

  it('honours a custom stale limit and SQLite timestamps', () => {
    expect(freshnessOf(ago(30 * H), NOW, 24).state).toBe('stale');
    const sqlite = freshnessOf('2026-12-17 06:00:00', NOW); // UTC, 3 h before NOW
    expect(sqlite.ageMs).toBe(3 * H);
    expect(sqlite.title).toBe('Updated 3 hours ago');
  });
});
