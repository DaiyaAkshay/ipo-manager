/**
 * "ICICI Bank needs you" messages. `turnFor` is the busy key of the login that
 * was running when the message came. Null means no login was running any more:
 * the app has handed the login over to the user (Fyers, Upstox, …), so the
 * message stays for its full time.
 */
export interface TurnMessage { turnFor?: string | null }

/** Leave out the messages whose login is over. Same array when none is. */
export function dropFinishedTurns<T extends TurnMessage>(messages: T[], busy: string | null): T[] {
  const over = (m: T) => !!m.turnFor && m.turnFor !== busy;
  return messages.some(over) ? messages.filter(m => !over(m)) : messages;
}
