/**
 * Balance history for the dashboard (trend sparklines, "since yesterday"
 * chips), rebuilt from rows the vault already keeps:
 *
 *  - audit_log: a login that read a balance writes LOGIN_BANK / LOGIN_BROKER
 *    with details "balance:<raw string>" (ipc.ts runLoginInner), and the
 *    in-browser "↻ Balance" button writes BALANCE_REFRESH_BANK /
 *    BALANCE_REFRESH_BROKER the same way;
 *  - broker_portfolio_reports (+ summaries): one portfolio value per stored
 *    holdings report.
 *
 * No new table on purpose: the sync merge (backup/balanceMerge.ts) requires
 * every table except audit_log to match between PCs (balances excepted) and
 * merges audit_log rows by content, so history read from audit_log is the
 * same on every synced PC.
 *
 * buildObservations is pure. readBalanceObservations is the DB wrapper; it
 * only uses a type import of the SQLite module, so this file loads without
 * Electron or the native module (unit tests in tests/main).
 */

import type Database from 'better-sqlite3-multiple-ciphers';

export type BalanceObservation =
  | { kind: 'BANK'; accountId: number; memberId: number; code: string; balance: string; at: string }
  | { kind: 'BROKER'; accountId: number; memberId: number; code: string; balance: string; at: string }
  | { kind: 'BROKER_REPORT'; accountId: number; memberId: number; code: string; portfolioValue: number; at: string };

/** audit_log row as read by readBalanceObservations. */
export interface HistoryAuditRow {
  id: number;
  /** SQLite CURRENT_TIMESTAMP text (UTC, no zone) — or ISO; see parseDbTimestamp. */
  ts: unknown;
  member_id: number | null;
  action: string;
  target: string | null;
  status: string | null;
  details: string | null;
}

/** bank_accounts / broker_accounts row; `code` = bank_code / broker_code. */
export interface HistoryAccountRow {
  id: number;
  member_id: number;
  code: string;
}

export interface HistoryReportRow {
  id: number;
  broker_account_id: number;
  member_id: number;
  downloaded_at: unknown;
  /** REPORT_VALUES_SQL's portfolio_value; null when the report has no figures. */
  portfolio_value: number | null;
}

export interface BuildObservationsOptions {
  /** Window length in days (clamped to 1..HISTORY_MAX_DAYS). */
  sinceDays: number;
  now: Date;
}

export const HISTORY_DEFAULT_DAYS = 30;
export const HISTORY_MAX_DAYS = 400;

/** audit_log actions that carry a balance read, and the account table they belong to. */
export const BALANCE_AUDIT_ACTIONS: Readonly<Record<string, 'BANK' | 'BROKER'>> = Object.freeze({
  LOGIN_BANK: 'BANK',
  BALANCE_REFRESH_BANK: 'BANK',
  LOGIN_BROKER: 'BROKER',
  BALANCE_REFRESH_BROKER: 'BROKER',
});

const BALANCE_PREFIX = 'balance:';
const DAY_MS = 86_400_000;
/** Largest time value a JS Date accepts (±100,000,000 days). */
const MAX_TIME_MS = 8.64e15;

/** Days for the history window: 1..400, HISTORY_DEFAULT_DAYS when not a number. */
export function clampSinceDays(value: unknown): number {
  if (value === null || value === undefined || value === '') return HISTORY_DEFAULT_DAYS;
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n)) return HISTORY_DEFAULT_DAYS;
  return Math.min(HISTORY_MAX_DAYS, Math.max(1, n));
}

const TIMESTAMP_RE =
  /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:[.,](\d+))?)?)?\s*(Z|[+-]\d{2}(?::?\d{2})?)?$/i;

/**
 * Epoch ms for a timestamp read from SQLite, or null when unreadable.
 * CURRENT_TIMESTAMP stores UTC as "YYYY-MM-DD HH:MM:SS" with no zone, so a
 * zone-less value is UTC; ISO text with "Z" or "±hh:mm" is honoured. Numbers
 * are epoch milliseconds (epoch seconds when small).
 */
export function parseDbTimestamp(value: unknown): number | null {
  if (value instanceof Date) {
    const t = value.getTime();
    return Number.isFinite(t) ? t : null;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    const ms = Math.abs(value) < 1e11 ? value * 1000 : value;
    return Math.abs(ms) <= MAX_TIME_MS ? ms : null;
  }
  if (typeof value !== 'string') return null;

  const m = TIMESTAMP_RE.exec(value.trim());
  if (!m) return null;
  const [, y, mo, d, h = '0', mi = '0', s = '0', frac = '', zone = ''] = m;
  const year = Number(y), month = Number(mo), day = Number(d);
  const hour = Number(h), minute = Number(mi), second = Number(s);
  if (hour > 23 || minute > 59 || second > 59) return null;
  const millis = frac ? Number(`${frac}00`.slice(0, 3)) : 0;

  let t = Date.UTC(year, month - 1, day, hour, minute, second, millis);
  const check = new Date(t);
  // Date.UTC rolls 2026-02-30 over to March: reject impossible dates instead.
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null;

  if (zone && zone.toUpperCase() !== 'Z') {
    const sign = zone.startsWith('-') ? -1 : 1;
    const digits = zone.slice(1).replace(':', '');
    const offsetMin = Number(digits.slice(0, 2)) * 60 + (digits.length > 2 ? Number(digits.slice(2, 4)) : 0);
    t -= sign * offsetMin * 60_000;
  }
  return Number.isFinite(t) && Math.abs(t) <= MAX_TIME_MS ? t : null;
}

const accountKey = (memberId: number, code: string) => `${memberId}\u0000${code}`;

/**
 * (member_id, code) → account. audit_log rows only record the member and the
 * bank/broker code, so a member holding two accounts with the same code (not
 * possible from the member form, which upserts by code, but possible from an
 * import) can't be told apart: the row is attributed to the LOWEST id, the
 * account created first.
 */
function indexAccounts(rows: HistoryAccountRow[]): Map<string, HistoryAccountRow> {
  const index = new Map<string, HistoryAccountRow>();
  for (const row of rows) {
    const key = accountKey(row.member_id, row.code);
    const seen = index.get(key);
    if (!seen || row.id < seen.id) index.set(key, row);
  }
  return index;
}

interface Entry {
  atMs: number;
  /** Input order, for a stable sort of same-second observations. */
  seq: number;
  /** One series per account and value type: a baseline is kept per series. */
  series: string;
  obs: BalanceObservation;
}

/**
 * Observations in ascending `at` order (ties keep audit-id / report-id order):
 * every one with at >= now - sinceDays, plus — per account and per series
 * (balance; broker report) — its latest one before that window, so a consumer
 * knows each account's value when the window opens.
 *
 * Dropped: audit rows that are not a successful balance read, rows whose
 * account no longer exists (matched on member_id + code), reports without a
 * value or whose broker account is gone, and unreadable timestamps.
 */
export function buildObservations(
  auditRows: HistoryAuditRow[],
  banks: HistoryAccountRow[],
  brokers: HistoryAccountRow[],
  reports: HistoryReportRow[],
  opts: BuildObservationsOptions,
): BalanceObservation[] {
  const bankIndex = indexAccounts(banks);
  const brokerIndex = indexAccounts(brokers);
  const brokerById = new Map(brokers.map(b => [b.id, b]));

  const entries: Entry[] = [];
  let seq = 0;

  for (const row of [...auditRows].sort((a, b) => a.id - b.id)) {
    const kind = Object.prototype.hasOwnProperty.call(BALANCE_AUDIT_ACTIONS, row.action)
      ? BALANCE_AUDIT_ACTIONS[row.action]
      : undefined;
    if (!kind || row.status !== 'SUCCESS') continue;
    if (typeof row.details !== 'string' || !row.details.startsWith(BALANCE_PREFIX)) continue;
    // Same raw string runLoginInner stored in bank_accounts/broker_accounts.balance.
    const balance = row.details.slice(BALANCE_PREFIX.length);
    if (!balance.trim()) continue;
    if (row.member_id === null || row.member_id === undefined || !row.target) continue;
    const account = (kind === 'BANK' ? bankIndex : brokerIndex).get(accountKey(Number(row.member_id), row.target));
    if (!account) continue;
    const atMs = parseDbTimestamp(row.ts);
    if (atMs === null) continue;
    entries.push({
      atMs,
      seq: seq++,
      series: `${kind}:${account.id}`,
      obs: {
        kind,
        accountId: account.id,
        memberId: account.member_id,
        code: account.code,
        balance,
        at: new Date(atMs).toISOString(),
      },
    });
  }

  for (const report of [...reports].sort((a, b) => a.id - b.id)) {
    // A report saved without readable figures (password-protected, unknown
    // layout) has no value: skipped, so the history keeps the previous one.
    const value = report.portfolio_value;
    if (typeof value !== 'number' || !Number.isFinite(value)) continue;
    // Same pairing as the dashboard query: broker_account_id AND member_id.
    const account = brokerById.get(report.broker_account_id);
    if (!account || account.member_id !== report.member_id) continue;
    const atMs = parseDbTimestamp(report.downloaded_at);
    if (atMs === null) continue;
    entries.push({
      atMs,
      seq: seq++,
      series: `BROKER_REPORT:${account.id}`,
      obs: {
        kind: 'BROKER_REPORT',
        accountId: account.id,
        memberId: account.member_id,
        code: account.code,
        portfolioValue: value,
        at: new Date(atMs).toISOString(),
      },
    });
  }

  const byTime = (a: Entry, b: Entry) => a.atMs - b.atMs || a.seq - b.seq;
  entries.sort(byTime);

  const sinceMs = opts.now.getTime() - clampSinceDays(opts.sinceDays) * DAY_MS;
  const baselines = new Map<string, Entry>();
  const inWindow: Entry[] = [];
  for (const entry of entries) {
    if (entry.atMs >= sinceMs) inWindow.push(entry);
    else baselines.set(entry.series, entry); // ascending, so the last one wins
  }
  return [...baselines.values(), ...inWindow].sort(byTime).map(e => e.obs);
}

/**
 * Portfolio value per stored report — the same CASE that the members:byFamily
 * handler in ipc.ts uses for an account's latest report (keep the two in
 * step): the first COMBINED summary with a present value, else the sum of all
 * present values; NULL when the report has none. Computed in SQL so the
 * latest observation matches the dashboard's figure exactly (SQLite's SUM).
 */
const REPORT_VALUES_SQL = `
  SELECT r.id, r.broker_account_id, r.member_id, r.downloaded_at,
    CASE
      WHEN EXISTS (
        SELECT 1
        FROM broker_portfolio_report_summaries s
        WHERE s.report_id = r.id
          AND s.asset_scope = 'COMBINED'
          AND s.present_value IS NOT NULL
      ) THEN (
        SELECT s.present_value
        FROM broker_portfolio_report_summaries s
        WHERE s.report_id = r.id
          AND s.asset_scope = 'COMBINED'
          AND s.present_value IS NOT NULL
        ORDER BY s.id
        LIMIT 1
      )
      ELSE (
        SELECT SUM(s.present_value)
        FROM broker_portfolio_report_summaries s
        WHERE s.report_id = r.id
          AND s.present_value IS NOT NULL
      )
    END AS portfolio_value
  FROM broker_portfolio_reports r
  ORDER BY r.id
`;

/** Read the vault and build the observations (IPC 'history:observations'). */
export function readBalanceObservations(db: Database.Database, opts: BuildObservationsOptions): BalanceObservation[] {
  const actions = Object.keys(BALANCE_AUDIT_ACTIONS);
  const auditRows = db.prepare(`
    SELECT id, ts, member_id, action, target, status, details
    FROM audit_log
    WHERE action IN (${actions.map(() => '?').join(', ')})
      AND status = 'SUCCESS'
      AND substr(details, 1, ${BALANCE_PREFIX.length}) = '${BALANCE_PREFIX}'
    ORDER BY id
  `).all(...actions) as HistoryAuditRow[];
  const banks = db.prepare('SELECT id, member_id, bank_code AS code FROM bank_accounts').all() as HistoryAccountRow[];
  const brokers = db.prepare('SELECT id, member_id, broker_code AS code FROM broker_accounts').all() as HistoryAccountRow[];
  const reports = db.prepare(REPORT_VALUES_SQL).all() as HistoryReportRow[];
  return buildObservations(auditRows, banks, brokers, reports, opts);
}
