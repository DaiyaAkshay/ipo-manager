import { afterEach, describe, expect, it, vi } from 'vitest';

type ThemeModule = typeof import('../../src/renderer/src/fx/theme');

interface FakeDoc {
  documentElement: { dataset: Record<string, string>; classList: { add(c: string): void; remove(c: string): void } };
  startViewTransition?: (cb: () => void) => { ready: Promise<void>; finished: Promise<void>; updateCallbackDone: Promise<void> };
}

/** A minimal <html> stand-in; with `viewTransitions`, callbacks wait until the test runs them. */
function fakeDocument(viewTransitions: boolean) {
  const classes = new Set<string>();
  const pending: Array<() => void> = [];
  const doc: FakeDoc = {
    documentElement: {
      dataset: {},
      classList: { add: c => { classes.add(c); }, remove: c => { classes.delete(c); } },
    },
  };
  if (viewTransitions) {
    doc.startViewTransition = cb => {
      pending.push(cb);
      const settled = Promise.resolve();
      return { ready: settled, finished: settled, updateCallbackDone: settled };
    };
  }
  return { doc, classes, pending, html: doc.documentElement };
}

const g = globalThis as { document?: unknown };

async function loadWith(doc: FakeDoc): Promise<ThemeModule> {
  vi.resetModules();
  g.document = doc;
  return import('../../src/renderer/src/fx/theme');
}

afterEach(() => {
  delete g.document;
  vi.useRealTimers();
});

describe('applyTheme', () => {
  it('applies the saved theme on import and always sets the attribute (dark included)', async () => {
    const { doc, html } = fakeDocument(false);
    const { applyTheme } = await loadWith(doc);
    expect(html.dataset.theme).toBe('dark');
    expect(html.dataset.motion).toBe('full');
    applyTheme('ledger');
    expect(html.dataset.theme).toBe('ledger');
    applyTheme('dark');
    expect(html.dataset.theme).toBe('dark');
    applyTheme('neon' as never);
    expect(html.dataset.theme).toBe('dark');
  });

  it('fades with the theme-fading class for 400 ms when view transitions are missing', async () => {
    vi.useFakeTimers();
    const { doc, html, classes } = fakeDocument(false);
    const { applyTheme } = await loadWith(doc);
    applyTheme('amoled', { animate: true });
    expect(html.dataset.theme).toBe('amoled');
    expect(classes.has('theme-fading')).toBe(true);
    vi.advanceTimersByTime(399);
    expect(classes.has('theme-fading')).toBe(true);
    vi.advanceTimersByTime(1);
    expect(classes.has('theme-fading')).toBe(false);
  });

  it('uses a view transition when available, and the last of quick switches wins', async () => {
    const { doc, html, pending, classes } = fakeDocument(true);
    const { applyTheme } = await loadWith(doc);
    applyTheme('ledger', { animate: true });
    applyTheme('amoled', { animate: true });
    applyTheme('dark', { animate: true }); // the DOM still says dark: must not be skipped
    expect(pending.length).toBeGreaterThanOrEqual(2);
    expect(classes.has('theme-fading')).toBe(false);
    // Skipped transitions still run their callbacks, in any order.
    for (const cb of [...pending].reverse()) cb();
    expect(html.dataset.theme).toBe('dark');
    pending.length = 0;

    applyTheme('ledger', { animate: true });
    applyTheme('amoled', { animate: true });
    for (const cb of pending) cb();
    expect(html.dataset.theme).toBe('amoled');
  });

  it('does nothing when the theme is already applied and nothing is pending', async () => {
    const { doc, pending } = fakeDocument(true);
    const { applyTheme } = await loadWith(doc);
    applyTheme('dark', { animate: true });
    expect(pending).toHaveLength(0);
  });

  it('switches instantly under the in-app Reduced motion setting', async () => {
    const { doc, html, pending, classes } = fakeDocument(true);
    const { applyTheme } = await loadWith(doc);
    const { setUiPrefs } = await import('../../src/renderer/src/fx/prefs');
    setUiPrefs({ motion: 'reduced' });
    applyTheme('ledger', { animate: true });
    expect(html.dataset.theme).toBe('ledger');
    expect(pending).toHaveLength(0);
    expect(classes.has('theme-fading')).toBe(false);
  });
});
