import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ChangeChip } from '../../src/renderer/src/components/fx/ChangeChip';
import { CountUp } from '../../src/renderer/src/components/fx/CountUp';
import { FreshnessRing } from '../../src/renderer/src/components/fx/FreshnessRing';
import { Sparkline } from '../../src/renderer/src/components/fx/Sparkline';
import { setUiPrefs, useUiPref } from '../../src/renderer/src/fx/prefs';

// Static (server) rendering: no effects run, so this checks first-render markup.
const html = (el: ReturnType<typeof h>) => renderToStaticMarkup(el);
const rupees = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;
const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();

describe('<CountUp>', () => {
  it('shows the formatted value at once, in a span that screen readers do not announce', () => {
    const out = html(h(CountUp, { value: -125000.4, format: rupees, className: 'big' }));
    expect(out).toBe('<span class="fx-countup big" aria-live="off">₹-1,25,000</span>');
  });
});

describe('<Sparkline>', () => {
  it('renders nothing for fewer than two points', () => {
    expect(html(h(Sparkline, { values: [] }))).toBe('');
    expect(html(h(Sparkline, { values: [42] }))).toBe('');
    expect(html(h(Sparkline, { values: [42, Number.NaN] }))).toBe('');
  });

  it('draws a line, an area and an end dot, with a hover title per point', () => {
    const out = html(h(Sparkline, {
      values: [100, 250, 175], labels: ['2026-12-15', '2026-12-16', '2026-12-17'], formatValue: rupees, ariaLabel: 'Savings, last 30 days',
    }));
    expect(out).toContain('class="fx-sparkline"');
    expect(out).toContain('width="120" height="26"');
    expect(out).toContain('aria-label="Savings, last 30 days"');
    expect(out).toContain('<polyline class="fx-spark-line"');
    expect(out).toContain('class="fx-spark-area"');
    expect(out).toContain('class="fx-spark-dot"');
    expect(out.match(/<rect /g)).toHaveLength(3);
    expect(out).toContain('<title>2026-12-16: ₹250</title>');
  });

  it('describes the trend when no label is given', () => {
    const out = html(h(Sparkline, { values: [1000, 2000], formatValue: rupees, width: 60, height: 20 }));
    expect(out).toContain('aria-label="Trend from ₹1,000 to ₹2,000"');
    expect(out).toContain('viewBox="0 0 60 20"');
  });
});

describe('<FreshnessRing>', () => {
  const ring = (iso: string | null, extra: Record<string, unknown> = {}) =>
    html(h(FreshnessRing, { iso, ...extra }, h('span', { className: 'thumb' }, 'AU')));

  it('wraps the logo without replacing it and sizes the ring', () => {
    // 1.5 h, not 1 h: the shared minute clock was read when the module loaded.
    const out = ring(hoursAgo(1.5), { size: 22 });
    expect(out.startsWith('<span class="fx-ring-wrap fx-ring-fresh" title="Updated 1 hour ago"><span class="thumb">AU</span><svg class="fx-ring"')).toBe(true);
    expect(out).toContain('width="22" height="22"');
    expect(out).toContain('stroke:var(--success)');
    expect(out).toContain('aria-hidden="true"');
  });

  it('turns amber after 0.4 of the limit, red once stale, and dashed grey when never fetched', () => {
    expect(ring(hoursAgo(50))).toContain('stroke:var(--warn)');
    expect(ring(hoursAgo(100))).toContain('stroke:var(--danger)');
    const never = ring(null);
    expect(never).toContain('class="fx-ring-wrap fx-ring-never" title="Never fetched"');
    expect(never).toContain('class="fx-ring-dashed"');
    expect(never).toContain('stroke:var(--text-3)');
    expect(ring(null, { title: 'Custom' })).toContain('title="Custom"');
  });
});

describe('<ChangeChip>', () => {
  it('renders nothing for null or zero', () => {
    expect(html(h(ChangeChip, { delta: null, format: rupees }))).toBe('');
    expect(html(h(ChangeChip, { delta: 0, format: rupees }))).toBe('');
  });

  it('says the direction in words, not colour alone', () => {
    const up = html(h(ChangeChip, { delta: 12400, format: rupees }));
    expect(up).toContain('class="fx-change-chip up"');
    expect(up).toContain('aria-label="Up ₹12,400 since yesterday"');
    expect(up).toContain('▲');
    const down = html(h(ChangeChip, { delta: -500, format: rupees, suffix: 'this week' }));
    expect(down).toContain('class="fx-change-chip down"');
    expect(down).toContain('aria-label="Down ₹500 this week"');
    expect(down).toContain('▼');
  });
});

describe('useUiPref', () => {
  it('reads one field of the preferences', () => {
    function Name() {
      return h('b', null, useUiPref('userName') || '(none)');
    }
    expect(html(h(Name))).toBe('<b>(none)</b>');
    setUiPrefs({ userName: 'Akshay' });
    expect(html(h(Name))).toBe('<b>Akshay</b>');
  });
});
