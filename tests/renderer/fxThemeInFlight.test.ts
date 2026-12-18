import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * The theme picker calls applyTheme(theme, { animate: true }) and then saves
 * the setting, whose subscriber (useThemeSync) calls applyTheme again with the
 * same theme. The second call must not start a second view transition: that
 * would skip the first one and the cross-fade would be lost.
 */

type ThemeModule = typeof import('../../src/renderer/src/fx/theme');

function fakeDocument() {
  const pending: Array<() => void> = [];
  const html = {
    dataset: {} as Record<string, string>,
    classList: { add: (_: string) => undefined, remove: (_: string) => undefined },
  };
  const doc = {
    documentElement: html,
    startViewTransition: (cb: () => void) => {
      pending.push(cb);
      const settled = Promise.resolve();
      return { ready: settled, finished: settled, updateCallbackDone: settled };
    },
  };
  return { doc, html, pending };
}

const g = globalThis as { document?: unknown };

async function loadWith(doc: unknown): Promise<ThemeModule> {
  vi.resetModules();
  g.document = doc;
  return import('../../src/renderer/src/fx/theme');
}

afterEach(() => {
  delete g.document;
});

describe('applyTheme while a switch is on its way', () => {
  it('does not start a second transition for the same theme', async () => {
    const { doc, html, pending } = fakeDocument();
    const { applyTheme } = await loadWith(doc);
    applyTheme('ledger', { animate: true });
    applyTheme('ledger', { animate: true }); // the settings subscriber, same theme
    expect(pending).toHaveLength(1);
    pending[0]();
    expect(html.dataset.theme).toBe('ledger');
    // Landed: asking again is a no-op, as before.
    applyTheme('ledger', { animate: true });
    expect(pending).toHaveLength(1);
  });

  it('still lets a different theme take over, and the last request wins', async () => {
    const { doc, html, pending } = fakeDocument();
    const { applyTheme } = await loadWith(doc);
    applyTheme('ledger', { animate: true });
    applyTheme('amoled', { animate: true });
    applyTheme('amoled', { animate: true }); // duplicate of the newest request
    applyTheme('ledger', { animate: true }); // back again: must not be swallowed
    expect(pending).toHaveLength(3);
    for (const cb of pending) cb();
    expect(html.dataset.theme).toBe('ledger');
  });

  it('applies again once the earlier transition has landed', async () => {
    const { doc, html, pending } = fakeDocument();
    const { applyTheme } = await loadWith(doc);
    applyTheme('amoled', { animate: true });
    pending[0]();
    applyTheme('dark', { animate: true });
    expect(pending).toHaveLength(2);
    pending[1]();
    expect(html.dataset.theme).toBe('dark');
  });
});
