/**
 * The user can close the bank's Chrome window at any moment. Playwright then
 * fails with "Target page, context or browser has been closed", or an adapter
 * that was only waiting returns as if the login had worked. Both mean the same
 * thing to the user, so both are reported in the same plain words.
 *
 * No Electron or Playwright imports, so it stays unit-testable.
 */

const CLOSED_RE = /Target page, context or browser has been closed|Target closed|Page closed/i;

const closedMessage = (name: string): string => `The ${name} window was closed before the app had finished.`;

/** Call after login(): with every tab gone, the login did not finish. */
export function assertWindowOpen(context: { pages(): Array<{ isClosed(): boolean }> }, name: string): void {
  if (!context.pages().some(page => !page.isClosed())) throw new Error(closedMessage(name));
}

/** What to show and log when a login or a report download failed. */
export function automationErrorMessage(error: unknown, name: string): string {
  const message = (error as Error | null | undefined)?.message || String(error);
  // A Chrome that never started uses the same words: keep its real reason.
  if (/launchPersistentContext/.test(message) || !CLOSED_RE.test(message)) return message;
  return closedMessage(name);
}
