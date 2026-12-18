import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Page } from 'playwright';

// Electron stand-ins: app windows and Windows notifications, recorded for the assertions.
const fx = vi.hoisted(() => {
  type Handler = (...args: unknown[]) => void;

  class FakeWindow {
    focused = false;
    destroyed = false;
    failSend = false;
    sent: Array<{ channel: string; payload: unknown }> = [];
    flashes: boolean[] = [];
    onceHandlers = new Map<string, Handler[]>();
    webContents = {
      send: (channel: string, payload: unknown) => {
        if (this.failSend) throw new Error('renderer gone');
        this.sent.push({ channel, payload });
      },
    };
    isDestroyed() { return this.destroyed; }
    isFocused() { return this.focused; }
    flashFrame(flag: boolean) { this.flashes.push(flag); }
    once(event: string, cb: Handler) {
      this.onceHandlers.set(event, [...(this.onceHandlers.get(event) ?? []), cb]);
      return this;
    }
    emit(event: string) {
      const handlers = this.onceHandlers.get(event) ?? [];
      this.onceHandlers.delete(event);
      for (const cb of handlers) cb();
    }
  }

  class FakeNotification {
    static supported = true;
    static instances: FakeNotification[] = [];
    static isSupported() { return FakeNotification.supported; }
    handlers = new Map<string, Handler>();
    shown = false;
    constructor(public options: { title: string; body: string; silent?: boolean }) {
      FakeNotification.instances.push(this);
    }
    on(event: string, cb: Handler) { this.handlers.set(event, cb); return this; }
    show() { this.shown = true; }
    click() { this.handlers.get('click')?.(); }
  }

  return { FakeWindow, FakeNotification, windows: [] as FakeWindow[] };
});

vi.mock('electron', () => ({
  BrowserWindow: { getAllWindows: () => fx.windows },
  Notification: fx.FakeNotification,
}));

import { USER_TURN_CHANNEL, installUserTurnAlerts } from '../../src/main/userTurnAlerts';
import { notifyUserTurn, setUserTurnListener } from '../../src/main/automation/manualStep';
import { setMainUiPrefs } from '../../src/main/uiPrefs';

type FakePage = Page & { closed: boolean; bringToFront: ReturnType<typeof vi.fn> };
function fakePage(): FakePage {
  const page = {
    closed: false,
    isClosed: () => page.closed,
    bringToFront: vi.fn(async () => {}),
  };
  return page as unknown as FakePage;
}

function addWindow(opts: { focused?: boolean } = {}) {
  const win = new fx.FakeWindow();
  win.focused = !!opts.focused;
  fx.windows.push(win);
  return win;
}

const NOW = new Date('2026-12-17T10:00:00.000Z');
const GRACE_MS = 1_500;
let dataDir: string;

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  vi.spyOn(console, 'log').mockImplementation(() => {});
  dataDir = mkdtempSync(join(tmpdir(), 'ipo-user-turn-'));
  process.env.IPO_DATA_DIR = dataDir; // ui-prefs.json goes here (desktop alerts default on)
  fx.windows.length = 0;
  fx.FakeNotification.instances = [];
  fx.FakeNotification.supported = true;
  installUserTurnAlerts();
});

afterEach(() => {
  setUserTurnListener(null);
  vi.useRealTimers();
  vi.restoreAllMocks();
  delete process.env.IPO_DATA_DIR;
  rmSync(dataDir, { recursive: true, force: true });
});

describe('installUserTurnAlerts', () => {
  it('sends { label, title, message, at } to every app window after a short grace', () => {
    const win = addWindow();
    const other = addWindow({ focused: true });
    notifyUserTurn({ label: 'SBI', title: 'Type the CAPTCHA', message: 'Type it and click LOGIN.', page: fakePage() });

    expect(win.sent).toEqual([]);
    vi.advanceTimersByTime(GRACE_MS);

    const expected = {
      channel: USER_TURN_CHANNEL,
      payload: { label: 'SBI', title: 'Type the CAPTCHA', message: 'Type it and click LOGIN.', at: NOW.toISOString() },
    };
    expect(USER_TURN_CHANNEL).toBe('automation:userTurn');
    expect(win.sent).toEqual([expected]); // no Page object goes over IPC
    expect(other.sent).toEqual([expected]);
  });

  it('shows a silent "<label> needs you" notification; clicking it brings the bank page forward', () => {
    addWindow();
    const page = fakePage();
    notifyUserTurn({ label: 'Kotak', title: 'Type your CRN', message: 'Type your CRN, then press Enter.', page });
    vi.advanceTimersByTime(GRACE_MS);

    expect(fx.FakeNotification.instances).toHaveLength(1);
    const notification = fx.FakeNotification.instances[0];
    expect(notification.options).toEqual({ title: 'Kotak needs you', body: 'Type your CRN, then press Enter.', silent: true });
    expect(notification.shown).toBe(true);

    notification.click();
    expect(page.bringToFront).toHaveBeenCalledTimes(1);

    page.closed = true; // a click after the window closed does nothing
    notification.click();
    expect(page.bringToFront).toHaveBeenCalledTimes(1);
  });

  it('flashes the taskbar of unfocused app windows until their next focus', () => {
    const away = addWindow();
    const focused = addWindow({ focused: true });
    notifyUserTurn({ label: 'SBI', title: 'Type the CAPTCHA', message: 'Type it.' });
    vi.advanceTimersByTime(GRACE_MS);
    notifyUserTurn({ label: 'SBI', title: 'Enter the OTP here', message: 'Type the OTP.' });
    vi.advanceTimersByTime(GRACE_MS);

    expect(away.flashes).toEqual([true, true]);
    expect(focused.flashes).toEqual([]);
    expect(away.onceHandlers.get('focus')).toHaveLength(1); // one stop handler, not one per alert

    away.emit('focus');
    expect(away.flashes).toEqual([true, true, false]);
  });

  it('does not alert the same label + title again within 20 s', () => {
    const win = addWindow();
    const turn = { label: 'AU Bank', title: 'Type the CAPTCHA', message: 'Type it.' };
    notifyUserTurn(turn);
    vi.advanceTimersByTime(GRACE_MS);
    notifyUserTurn(turn);
    vi.advanceTimersByTime(GRACE_MS);
    notifyUserTurn({ ...turn, title: 'Enter the OTP here' });
    vi.advanceTimersByTime(GRACE_MS);
    expect(win.sent.map(s => (s.payload as { title: string }).title)).toEqual(['Type the CAPTCHA', 'Enter the OTP here']);
    expect(fx.FakeNotification.instances).toHaveLength(2);

    vi.advanceTimersByTime(20_000);
    notifyUserTurn(turn);
    vi.advanceTimersByTime(GRACE_MS);
    expect(win.sent).toHaveLength(3);
  });

  it('drops the alert when the bank window closed during the grace (bulk refresh)', () => {
    const win = addWindow();
    const page = fakePage();
    notifyUserTurn({ label: 'Fyers', title: 'Finish logging in', message: 'Type the OTP and PIN.', page });
    page.closed = true;
    vi.advanceTimersByTime(GRACE_MS);
    expect(win.sent).toEqual([]);
    expect(win.flashes).toEqual([]);
    expect(fx.FakeNotification.instances).toHaveLength(0);
  });

  it('with desktop alerts off, only tells the renderer (no notification, no flash)', () => {
    setMainUiPrefs({ desktopAlerts: false });
    const win = addWindow();
    notifyUserTurn({ label: 'SBI', title: 'Type the CAPTCHA', message: 'Type it.' });
    vi.advanceTimersByTime(GRACE_MS);
    expect(win.sent).toHaveLength(1);
    expect(win.flashes).toEqual([]);
    expect(fx.FakeNotification.instances).toHaveLength(0);
  });

  it('still flashes where Windows notifications are unsupported', () => {
    fx.FakeNotification.supported = false;
    const win = addWindow();
    notifyUserTurn({ label: 'SBI', title: 'Type the CAPTCHA', message: 'Type it.' });
    vi.advanceTimersByTime(GRACE_MS);
    expect(fx.FakeNotification.instances).toHaveLength(0);
    expect(win.flashes).toEqual([true]);
  });

  it('skips destroyed windows and keeps going when one renderer fails', () => {
    const destroyed = addWindow();
    destroyed.destroyed = true;
    const broken = addWindow();
    broken.failSend = true;
    const ok = addWindow();
    notifyUserTurn({ label: 'SBI', title: 'Type the CAPTCHA', message: 'Type it.' });
    vi.advanceTimersByTime(GRACE_MS);
    expect(destroyed.sent).toEqual([]);
    expect(destroyed.flashes).toEqual([]);
    expect(ok.sent).toHaveLength(1);
    expect(broken.flashes).toEqual([true]);
    expect(fx.FakeNotification.instances).toHaveLength(1);
  });
});
