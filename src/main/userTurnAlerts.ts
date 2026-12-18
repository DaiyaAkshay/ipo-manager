/**
 * "Your turn" alerts. Adapters report through automation/manualStep.ts
 * (notifyUserTurn) when a bank window needs the user — an OTP or CAPTCHA to
 * type, a security step, a click the app could not make. Here that becomes:
 *
 *  - the renderer event 'automation:userTurn' { label, title, message, at }
 *    (the renderer plays the sound from the user's sound pack), always;
 *  - when desktop alerts are on (uiPrefs.ts, default on): a Windows
 *    notification "<label> needs you" whose click brings that bank page to
 *    the front, and a flashing taskbar button while the app window is not
 *    focused (stopped on its next focus).
 */

import { BrowserWindow, Notification } from 'electron';
import { createUserTurnThrottle, setUserTurnListener, type UserTurnEvent } from './automation/manualStep';
import { getMainUiPrefs } from './uiPrefs';

/** IPC push channel; payload is UserTurnPayload. */
export const USER_TURN_CHANNEL = 'automation:userTurn';

export interface UserTurnPayload {
  label: string;
  title: string;
  message: string;
  /** ISO 8601 UTC time the adapter raised it. */
  at: string;
}

/** The same label + title again within this window is not alerted again. */
const THROTTLE_MS = 20_000;
/**
 * Alerts go out after this delay and are dropped if the bank page closed in
 * the meantime: a bulk refresh closes the window as soon as login() returns,
 * which for brokers whose login only fills the form (Fyers, Upstox, …) is
 * right after they raised "finish logging in".
 */
const GRACE_MS = 1_500;
/** Recent notifications stay referenced so their click handlers aren't garbage-collected. */
const MAX_LIVE_NOTIFICATIONS = 10;

const liveNotifications: Notification[] = [];
const flashingWindows = new WeakSet<BrowserWindow>();

/** Register the alert listener. Call once, after app 'ready'. */
export function installUserTurnAlerts(): void {
  const throttle = createUserTurnThrottle(THROTTLE_MS);
  setUserTurnListener((e) => {
    const at = new Date().toISOString();
    setTimeout(() => {
      try {
        if (pageClosed(e)) return;
        if (!throttle(e)) return;
        deliver(e, at);
      } catch (err) {
        console.warn('[UserTurn] Could not raise the alert:', (err as Error)?.message ?? err);
      }
    }, GRACE_MS);
  });
}

function pageClosed(e: UserTurnEvent): boolean {
  if (!e.page) return false;
  try { return e.page.isClosed(); } catch { return true; }
}

function deliver(e: UserTurnEvent, at: string): void {
  console.log(`[UserTurn] ${e.label}: ${e.title}`);
  const payload: UserTurnPayload = { label: e.label, title: e.title, message: e.message, at };
  for (const win of BrowserWindow.getAllWindows()) {
    try { if (!win.isDestroyed()) win.webContents.send(USER_TURN_CHANNEL, payload); } catch { /* renderer gone */ }
  }
  if (!getMainUiPrefs().desktopAlerts) return;
  showNotification(e);
  flashTaskbar();
}

function showNotification(e: UserTurnEvent): void {
  if (!Notification.isSupported()) return;
  // Silent: the sound comes from the renderer's sound pack (Off by default),
  // so Windows' own chime would play on top of it.
  const notification = new Notification({ title: `${e.label} needs you`, body: e.message, silent: true });
  notification.on('click', () => {
    const page = e.page;
    try {
      if (page && !page.isClosed()) page.bringToFront().catch(() => {});
    } catch { /* best effort */ }
  });
  notification.on('failed', (_event, error) => {
    console.warn('[UserTurn] Windows notification failed:', error);
  });
  liveNotifications.push(notification);
  if (liveNotifications.length > MAX_LIVE_NOTIFICATIONS) liveNotifications.shift();
  notification.show();
}

function flashTaskbar(): void {
  for (const win of BrowserWindow.getAllWindows()) {
    try {
      if (win.isDestroyed() || win.isFocused()) continue;
      win.flashFrame(true);
      if (flashingWindows.has(win)) continue;
      flashingWindows.add(win);
      win.once('focus', () => {
        flashingWindows.delete(win);
        if (!win.isDestroyed()) win.flashFrame(false);
      });
    } catch { /* window closing */ }
  }
}
