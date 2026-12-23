import { describe, expect, it } from 'vitest';
import { assertWindowOpen, automationErrorMessage } from '../../src/main/automation/windowClosed';

const tabs = (...closed: boolean[]) => ({ pages: () => closed.map(c => ({ isClosed: () => c })) });
const CLOSED = 'The Dhan window was closed before the app had finished.';

describe('assertWindowOpen', () => {
  it('passes while any tab is open: some brokers finish the login in a second tab', () => {
    expect(() => assertWindowOpen(tabs(false), 'Dhan')).not.toThrow();
    expect(() => assertWindowOpen(tabs(true, false), 'Dhan')).not.toThrow();
  });
  it('fails in plain words when the window is gone', () => {
    expect(() => assertWindowOpen(tabs(), 'Dhan')).toThrow(CLOSED);
    expect(() => assertWindowOpen(tabs(true), 'Dhan')).toThrow(CLOSED);
  });
});

describe('automationErrorMessage', () => {
  it('replaces Playwright\'s closed-window errors', () => {
    expect(automationErrorMessage(new Error('page.waitForTimeout: Target page, context or browser has been closed'), 'Dhan')).toBe(CLOSED);
    expect(automationErrorMessage(new Error('page.goto: Page closed'), 'Dhan')).toBe(CLOSED);
  });
  it('keeps every other reason, also when Chrome never started', () => {
    const start = 'browserType.launchPersistentContext: Target page, context or browser has been closed\nBrowser logs: profile in use';
    expect(automationErrorMessage(new Error(start), 'Dhan')).toBe(start);
    expect(automationErrorMessage(new Error('Portfolio report download returned no file'), 'Dhan')).toBe('Portfolio report download returned no file');
    expect(automationErrorMessage('plain text', 'Dhan')).toBe('plain text');
    expect(automationErrorMessage(undefined, 'Dhan')).toBe('undefined');
  });
});
