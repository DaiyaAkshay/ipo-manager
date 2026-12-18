import { describe, expect, it } from 'vitest';
import { changeChipText } from '../../src/renderer/src/fx/change';
import { sparklineGeometry } from '../../src/renderer/src/fx/sparkline';
import { easeOutCubic, interpolate } from '../../src/renderer/src/fx/tween';

const rupees = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;

describe('changeChipText', () => {
  it('shows nothing for no change', () => {
    expect(changeChipText(null, rupees)).toBeNull();
    expect(changeChipText(undefined, rupees)).toBeNull();
    expect(changeChipText(0, rupees)).toBeNull();
    expect(changeChipText(Number.NaN, rupees)).toBeNull();
    expect(changeChipText(0.3, rupees)).toBeNull(); // formats as ₹0
  });

  it('goes up with ▲ and down with ▼, and says so in words', () => {
    expect(changeChipText(12400, rupees)).toEqual({
      direction: 'up', arrow: '▲', amount: '₹12,400', suffix: 'since yesterday', label: 'Up ₹12,400 since yesterday',
    });
    const down = changeChipText(-250000, rupees, 'this week')!;
    expect(down).toMatchObject({ direction: 'down', arrow: '▼', amount: '₹2,50,000', label: 'Down ₹2,50,000 this week' });
    expect(changeChipText(500, rupees, '')!.label).toBe('Up ₹500');
  });
});

describe('sparklineGeometry', () => {
  it('needs two finite points', () => {
    expect(sparklineGeometry([], 120, 26)).toBeNull();
    expect(sparklineGeometry([5], 120, 26)).toBeNull();
    expect(sparklineGeometry([5, Number.NaN], 120, 26)).toBeNull();
    expect(sparklineGeometry([1, 2], 0, 26)).toBeNull();
  });

  it('spans the box: min at the bottom, max at the top, inside the padding', () => {
    const geo = sparklineGeometry([10, 30, 20], 120, 26)!;
    const [a, b, c] = geo.points;
    expect(a.x).toBeCloseTo(2.5);
    expect(c.x).toBeCloseTo(117.5);
    expect(b.x).toBeCloseTo(60);
    expect(b.y).toBeCloseTo(3); // max → top padding
    expect(a.y).toBeCloseTo(23.5); // min → bottom padding
    expect(c.y).toBeGreaterThan(b.y);
    expect(c.y).toBeLessThan(a.y);
    expect(geo.min).toBe(10);
    expect(geo.max).toBe(30);
    expect(geo.line.split(' ')).toHaveLength(3);
    expect(geo.area.startsWith('M2.5,26')).toBe(true);
    expect(geo.area.endsWith('Z')).toBe(true);
  });

  it('draws a flat series mid-height and keeps original indexes when skipping gaps', () => {
    const flat = sparklineGeometry([7, 7, 7], 100, 20)!;
    expect(flat.points.every(p => p.y === 10)).toBe(true);
    const gappy = sparklineGeometry([1, Number.NaN, 3, Infinity, 2], 100, 20)!;
    expect(gappy.points.map(p => p.index)).toEqual([0, 2, 4]);
  });

  it('copes with negative values', () => {
    const geo = sparklineGeometry([-500, -100, -300], 60, 20)!;
    expect(geo.points[1].y).toBeLessThan(geo.points[0].y);
  });
});

describe('tween', () => {
  it('easeOutCubic runs 0 → 1, fast then gentle, and clamps', () => {
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    expect(easeOutCubic(0.5)).toBeCloseTo(0.875, 10);
    expect(easeOutCubic(-1)).toBe(0);
    expect(easeOutCubic(2)).toBe(1);
    let prev = 0;
    for (let t = 0.05; t <= 1; t += 0.05) {
      const v = easeOutCubic(t);
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
  });

  it('interpolate hits both ends exactly, negatives included', () => {
    expect(interpolate(-1200, 5300, 0)).toBe(-1200);
    expect(interpolate(-1200, 5300, 1)).toBe(5300);
    expect(interpolate(-1200, 5300, 0.5)).toBe(2050);
    expect(interpolate(100, -100, 0.25)).toBe(50);
  });
});
