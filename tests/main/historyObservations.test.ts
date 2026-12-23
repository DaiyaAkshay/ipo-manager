import { describe, expect, it } from 'vitest';
import {
  buildObservations,
  clampSinceDays,
  parseDbTimestamp,
  readBalanceObservations,
  type BalanceObservation,
  type HistoryAccountRow,
  type HistoryAuditRow,
  type HistoryReportRow,
} from '../../src/main/history/observations';
import { BROKER_ROWS_SQL, REPORT_TO_VIEW_SQL } from '../../src/main/db/portfolioSql';
import { SCHEMA_SQL } from '../../src/main/db/schema';

// Synthetic data only. "Now" is fixed: a 30-day window opens 2026-11-17 12:00 UTC.
const NOW = new Date('2026-12-17T12:00:00.000Z');
const OPTS = { sinceDays: 30, now: NOW };

const BANKS: HistoryAccountRow[] = [
  { id: 10, member_id: 1, code: 'SBI' },
  { id: 11, member_id: 2, code: 'KOTAK' },
];
const BROKERS: HistoryAccountRow[] = [
  { id: 20, member_id: 1, code: 'ZERODHA' },
];

function auditRows(rows: Array<Partial<HistoryAuditRow> & { ts: unknown }>): HistoryAuditRow[] {
  return rows.map((row, i) => ({
    id: i + 1,
    member_id: 1,
    action: 'LOGIN_BANK',
    target: 'SBI',
    status: 'SUCCESS',
    details: 'balance:Savings: ₹521.00',
    ...row,
  }));
}

const times = (obs: BalanceObservation[]) => obs.map(o => o.at);

describe('parseDbTimestamp', () => {
  it('reads SQLite CURRENT_TIMESTAMP text (no zone) as UTC', () => {
    expect(parseDbTimestamp('2026-12-17 09:12:53')).toBe(Date.UTC(2026, 11, 17, 9, 12, 53));
    expect(parseDbTimestamp('2026-12-17T09:12:53')).toBe(Date.UTC(2026, 11, 17, 9, 12, 53));
    expect(parseDbTimestamp('  2026-12-17 09:12:53  ')).toBe(Date.UTC(2026, 11, 17, 9, 12, 53));
  });

  it('accepts ISO strings with Z, offsets and fractional seconds', () => {
    const base = Date.UTC(2026, 11, 17, 9, 12, 53);
    expect(parseDbTimestamp('2026-12-17T09:12:53.000Z')).toBe(base);
    expect(parseDbTimestamp('2026-12-17T14:42:53+05:30')).toBe(base);
    expect(parseDbTimestamp('2026-12-17T14:42:53+0530')).toBe(base);
    expect(parseDbTimestamp('2026-12-17T04:12:53-05:00')).toBe(base);
    expect(parseDbTimestamp('2026-12-17T09:12:53.5Z')).toBe(base + 500);
    expect(parseDbTimestamp('2026-12-17 09:12:53.123456')).toBe(base + 123);
    expect(parseDbTimestamp('2026-12-17')).toBe(Date.UTC(2026, 11, 17));
  });

  it('accepts Date objects and epoch numbers', () => {
    const t = Date.UTC(2026, 11, 17, 9, 12, 53);
    expect(parseDbTimestamp(new Date(t))).toBe(t);
    expect(parseDbTimestamp(t)).toBe(t);
    expect(parseDbTimestamp(t / 1000)).toBe(t); // epoch seconds
  });

  it('returns null for anything unreadable', () => {
    for (const bad of ['', 'yesterday', '17-12-2026 09:12:53', '2026-02-30 10:00:00', '2026-12-17 24:00:00',
      '2026-12-17 09:61:00', null, undefined, {}, Number.NaN, new Date('nope')]) {
      expect(parseDbTimestamp(bad)).toBeNull();
    }
  });
});

describe('clampSinceDays', () => {
  it('keeps the window between 1 and 400 days, 30 when not a number', () => {
    expect(clampSinceDays(30)).toBe(30);
    expect(clampSinceDays(30.9)).toBe(30);
    expect(clampSinceDays('7')).toBe(7);
    expect(clampSinceDays(0)).toBe(1);
    expect(clampSinceDays(-5)).toBe(1);
    expect(clampSinceDays(1000)).toBe(400);
    expect(clampSinceDays(undefined)).toBe(30);
    expect(clampSinceDays(null)).toBe(30);
    expect(clampSinceDays(Number.NaN)).toBe(30);
    expect(clampSinceDays('abc')).toBe(30);
  });
});

describe('buildObservations', () => {
  it('turns balance reads into BANK / BROKER observations with ISO UTC times', () => {
    const rows = auditRows([
      { ts: '2026-12-17 09:12:53', details: 'balance:Savings: ₹521.00' },
      {
        ts: '2026-12-16 08:00:00', action: 'LOGIN_BROKER', target: 'ZERODHA',
        details: 'balance:Funds: ₹211553.00 | Portfolio: ₹4598490.00 | Positions: ₹0.00',
      },
    ]);
    expect(buildObservations(rows, BANKS, BROKERS, [], OPTS)).toEqual([
      {
        kind: 'BROKER', accountId: 20, memberId: 1, code: 'ZERODHA',
        balance: 'Funds: ₹211553.00 | Portfolio: ₹4598490.00 | Positions: ₹0.00',
        at: '2026-12-16T08:00:00.000Z',
      },
      { kind: 'BANK', accountId: 10, memberId: 1, code: 'SBI', balance: 'Savings: ₹521.00', at: '2026-12-17T09:12:53.000Z' },
    ]);
  });

  it('keeps every observation in the window plus each account\'s latest one before it', () => {
    const rows = auditRows([
      { ts: '2026-09-01 10:00:00', details: 'balance:₹1.00' },
      { ts: '2026-10-01 10:00:00', details: 'balance:₹2.00' },
      { ts: '2026-11-17 11:59:59', details: 'balance:₹3.00' }, // last one before the window → baseline
      { ts: '2026-11-17 12:00:00', details: 'balance:₹4.00' }, // exactly at the window start → in
      { ts: '2026-12-10 10:00:00', details: 'balance:₹5.00' },
      // Kotak (member 2) was last read in August: only its latest read is kept.
      { ts: '2026-08-01 10:00:00', member_id: 2, target: 'KOTAK', details: 'balance:Withdrawable: ₹10.00 | Outstanding: ₹20.00' },
      { ts: '2026-08-15 10:00:00', member_id: 2, target: 'KOTAK', details: 'balance:Withdrawable: ₹11.00 | Outstanding: ₹19.00' },
    ]);
    const obs = buildObservations(rows, BANKS, BROKERS, [], OPTS);
    expect(obs.map(o => (o.kind === 'BROKER_REPORT' ? '' : o.balance))).toEqual([
      'Withdrawable: ₹11.00 | Outstanding: ₹19.00', '₹3.00', '₹4.00', '₹5.00',
    ]);
    expect(times(obs)).toEqual([
      '2026-08-15T10:00:00.000Z', '2026-11-17T11:59:59.000Z', '2026-11-17T12:00:00.000Z', '2026-12-10T10:00:00.000Z',
    ]);
  });

  it('keeps a baseline per series: a broker\'s balance and its report each keep their own', () => {
    const rows = auditRows([
      { ts: '2026-10-01 10:00:00', action: 'LOGIN_BROKER', target: 'ZERODHA', details: 'balance:Funds: ₹1.00' },
    ]);
    const reports: HistoryReportRow[] = [
      { id: 1, broker_account_id: 20, member_id: 1, downloaded_at: '2026-09-01 06:00:00', portfolio_value: 100 },
      { id: 2, broker_account_id: 20, member_id: 1, downloaded_at: '2026-10-05 06:00:00', portfolio_value: 200 },
    ];
    const obs = buildObservations(rows, BANKS, BROKERS, reports, OPTS);
    expect(obs.map(o => o.kind)).toEqual(['BROKER', 'BROKER_REPORT']);
    expect(obs[1]).toMatchObject({ portfolioValue: 200, at: '2026-10-05T06:00:00.000Z' });
  });

  it('returns observations in ascending time order, not audit-id order', () => {
    // Rows merged from another PC get new local ids, so ids are not chronological.
    const rows = auditRows([
      { ts: '2026-12-15 10:00:00', details: 'balance:₹3.00' },
      { ts: '2026-12-01 10:00:00', details: 'balance:₹1.00' },
      { ts: '2026-12-10 10:00:00', details: 'balance:₹2.00' },
      // Same second: audit-id order decides (the later write last).
      { ts: '2026-12-16 10:00:00', details: 'balance:₹4.00' },
      { ts: '2026-12-16 10:00:00', action: 'BALANCE_REFRESH_BANK', details: 'balance:₹5.00' },
    ]);
    const obs = buildObservations(rows, BANKS, BROKERS, [], OPTS);
    expect(obs.map(o => (o.kind === 'BROKER_REPORT' ? '' : o.balance))).toEqual(['₹1.00', '₹2.00', '₹3.00', '₹4.00', '₹5.00']);
    const sorted = [...times(obs)].sort();
    expect(times(obs)).toEqual(sorted);
  });

  it('reads the in-browser "↻ Balance" rows (BALANCE_REFRESH_BANK / _BROKER)', () => {
    const rows = auditRows([
      { ts: '2026-12-17 10:00:00', action: 'BALANCE_REFRESH_BANK', target: 'SBI', details: 'balance:₹9,999.00' },
      { ts: '2026-12-17 10:05:00', action: 'BALANCE_REFRESH_BROKER', target: 'ZERODHA', details: 'balance:Funds: ₹5.00' },
    ]);
    expect(buildObservations(rows, BANKS, BROKERS, [], OPTS)).toEqual([
      { kind: 'BANK', accountId: 10, memberId: 1, code: 'SBI', balance: '₹9,999.00', at: '2026-12-17T10:00:00.000Z' },
      { kind: 'BROKER', accountId: 20, memberId: 1, code: 'ZERODHA', balance: 'Funds: ₹5.00', at: '2026-12-17T10:05:00.000Z' },
    ]);
  });

  it('ignores rows that are not a successful balance read', () => {
    const rows = auditRows([
      { ts: '2026-12-17 10:00:00', details: 'login-only' },
      { ts: '2026-12-17 10:00:00', details: 'login-ok-no-balance:Timeout 20000ms exceeded' },
      { ts: '2026-12-17 10:00:00', details: 'login-ok-no-balance' },
      { ts: '2026-12-17 10:00:00', status: 'FAILED', details: 'balance:₹1.00' },
      { ts: '2026-12-17 10:00:00', action: 'DOWNLOAD_DOC', target: 'PAN', details: 'balance:₹1.00' },
      { ts: '2026-12-17 10:00:00', action: 'AU_IPO_PREPARE', target: 'Some IPO', details: 'bank:1 qty:10 amount:1000' },
      { ts: '2026-12-17 10:00:00', action: 'constructor', details: 'balance:₹1.00' },
      { ts: '2026-12-17 10:00:00', details: 'balance:' },
      { ts: '2026-12-17 10:00:00', details: 'balance:   ' },
      { ts: '2026-12-17 10:00:00', details: 'Balance:₹1.00' },
      { ts: '2026-12-17 10:00:00', details: null },
      { ts: '2026-12-17 10:00:00', member_id: null },
      { ts: '2026-12-17 10:00:00', target: null },
      { ts: 'not a time' },
      { ts: null },
    ]);
    expect(buildObservations(rows, BANKS, BROKERS, [], OPTS)).toEqual([]);
  });

  it('attributes rows of a member with two same-code accounts to the lowest id', () => {
    const banks: HistoryAccountRow[] = [
      { id: 7, member_id: 1, code: 'SBI' },
      { id: 3, member_id: 1, code: 'SBI' },
      { id: 5, member_id: 2, code: 'SBI' },
    ];
    const rows = auditRows([
      { ts: '2026-12-17 10:00:00', member_id: 1, details: 'balance:₹1.00' },
      { ts: '2026-12-17 10:01:00', member_id: 2, details: 'balance:₹2.00' },
    ]);
    const obs = buildObservations(rows, banks, [], [], OPTS);
    expect(obs.map(o => [o.accountId, o.memberId])).toEqual([[3, 1], [5, 2]]);
  });

  it('adds one BROKER_REPORT per stored report that has a value', () => {
    const reports: HistoryReportRow[] = [
      { id: 1, broker_account_id: 20, member_id: 1, downloaded_at: '2026-12-10 06:30:00', portfolio_value: 4598490.5 },
      { id: 2, broker_account_id: 20, member_id: 1, downloaded_at: '2026-12-15 06:30:00', portfolio_value: null }, // no figures read
      { id: 3, broker_account_id: 20, member_id: 2, downloaded_at: '2026-12-15 06:30:00', portfolio_value: 1 },    // member mismatch
      { id: 4, broker_account_id: 20, member_id: 1, downloaded_at: 'garbage', portfolio_value: 2 },
      { id: 5, broker_account_id: 20, member_id: 1, downloaded_at: '2026-12-16T01:00:00.000Z', portfolio_value: 0 },
    ];
    expect(buildObservations([], BANKS, BROKERS, reports, OPTS)).toEqual([
      { kind: 'BROKER_REPORT', accountId: 20, memberId: 1, code: 'ZERODHA', portfolioValue: 4598490.5, at: '2026-12-10T06:30:00.000Z' },
      { kind: 'BROKER_REPORT', accountId: 20, memberId: 1, code: 'ZERODHA', portfolioValue: 0, at: '2026-12-16T01:00:00.000Z' },
    ]);
  });

  it('drops rows and reports whose account no longer exists', () => {
    const rows = auditRows([
      { ts: '2026-12-17 10:00:00', target: 'HDFC', details: 'balance:₹1.00' },                     // member 1 has no HDFC
      { ts: '2026-12-17 10:00:00', member_id: 3, details: 'balance:₹1.00' },                      // member 3 is gone
      { ts: '2026-12-17 10:00:00', action: 'LOGIN_BROKER', target: 'SBI', details: 'balance:₹1.00' }, // SBI is a bank, not a broker
      { ts: '2026-12-17 10:00:00', action: 'LOGIN_BROKER', target: 'DHAN', details: 'balance:Funds: ₹1.00' },
    ]);
    const reports: HistoryReportRow[] = [
      { id: 1, broker_account_id: 99, member_id: 1, downloaded_at: '2026-12-10 06:30:00', portfolio_value: 5 },
    ];
    expect(buildObservations(rows, BANKS, BROKERS, reports, OPTS)).toEqual([]);
  });

  it('treats an out-of-range window like the clamped one', () => {
    const rows = auditRows([
      { ts: '2026-12-16 11:00:00', details: 'balance:₹1.00' }, // > 1 day before now → baseline
      { ts: '2026-12-16 13:00:00', details: 'balance:₹2.00' }, // < 1 day before now
      { ts: '2026-12-17 11:00:00', details: 'balance:₹3.00' },
    ]);
    const oneDay = buildObservations(rows, BANKS, BROKERS, [], { sinceDays: 1, now: NOW });
    expect(buildObservations(rows, BANKS, BROKERS, [], { sinceDays: 0, now: NOW })).toEqual(oneDay);
    expect(oneDay.map(o => (o.kind === 'BROKER_REPORT' ? '' : o.balance))).toEqual(['₹1.00', '₹2.00', '₹3.00']);
    const early = auditRows([
      { ts: '2026-12-01 10:00:00', details: 'balance:₹1.00' },
      { ts: '2026-12-02 10:00:00', details: 'balance:₹2.00' },
    ]);
    expect(buildObservations(early, BANKS, BROKERS, [], { sinceDays: 1, now: NOW }).length).toBe(1);
  });
});

// ── Against a real (unencrypted, in-memory) vault schema ─────────────────────
// The SQLite module is built for Electron's Node ABI: these run under
// `npm run test:native` and are skipped by plain `vitest run`.
let Database: any = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mod = require('better-sqlite3-multiple-ciphers');
  const probe = new mod(':memory:');
  probe.close();
  Database = mod;
} catch { /* skip below */ }

const describeIfDb = Database ? describe : describe.skip;

describeIfDb('readBalanceObservations (SQLite)', () => {
  function seed() {
    const db = new Database(':memory:');
    db.exec(SCHEMA_SQL);
    db.prepare("INSERT INTO families (id, family_name) VALUES (1, 'Synthetic Family')").run();
    db.prepare("INSERT INTO members (id, family_id, full_name) VALUES (1, 1, 'Member One'), (2, 1, 'Member Two')").run();
    db.prepare("INSERT INTO bank_accounts (id, member_id, bank_code) VALUES (10, 1, 'SBI'), (11, 2, 'AU')").run();
    db.prepare("INSERT INTO broker_accounts (id, member_id, broker_code) VALUES (20, 1, 'ZERODHA'), (21, 2, 'DHAN')").run();
    const audit = db.prepare('INSERT INTO audit_log (ts, member_id, action, target, status, details) VALUES (?, ?, ?, ?, ?, ?)');
    audit.run('2026-12-01 09:00:00', 1, 'LOGIN_BANK', 'SBI', 'SUCCESS', 'balance:Savings: ₹521.00');
    audit.run('2026-12-02 09:00:00', 1, 'LOGIN_BANK', 'SBI', 'SUCCESS', 'login-only');
    audit.run('2026-12-03 09:00:00', 1, 'LOGIN_BANK', 'SBI', 'FAILED', 'balance:₹0.00');
    audit.run('2026-12-04 09:00:00', 2, 'BALANCE_REFRESH_BANK', 'AU', 'SUCCESS', 'balance:₹7,41,903.00');
    audit.run('2026-12-05 09:00:00', 1, 'DOWNLOAD_BROKER_PORTFOLIO', 'ZERODHA', 'SUCCESS', 'C:\\reports\\x.xlsx | parsed summaries:2 holdings:9');
    audit.run('2026-12-06 09:00:00', 2, 'LOGIN_BROKER', 'DHAN', 'SUCCESS', 'balance:Funds: ₹211553.00 | Portfolio: ₹4598490.00 | Positions: ₹0.00');

    const report = db.prepare(`INSERT INTO broker_portfolio_reports
      (id, broker_account_id, member_id, broker_code, report_kind, stored_file_path, downloaded_at)
      VALUES (?, ?, ?, ?, 'HOLDINGS', 'synthetic.xlsx', ?)`);
    const summary = db.prepare(`INSERT INTO broker_portfolio_report_summaries
      (report_id, sheet_name, asset_scope, present_value) VALUES (?, 'Sheet', ?, ?)`);
    // R1: COMBINED wins over the parts.
    report.run(1, 20, 1, 'ZERODHA', '2026-12-07 06:00:00');
    summary.run(1, 'EQUITY', 100.25);
    summary.run(1, 'COMBINED', 1000.5);
    summary.run(1, 'MUTUAL_FUNDS', 50);
    // R2: COMBINED without a value → sum of the parts that have one.
    report.run(2, 20, 1, 'ZERODHA', '2026-12-08 06:00:00');
    summary.run(2, 'COMBINED', null);
    summary.run(2, 'EQUITY', 300);
    // R3 (latest): no COMBINED → sum of the parts, as SQLite sums them.
    report.run(3, 20, 1, 'ZERODHA', '2026-12-09 06:00:00');
    summary.run(3, 'EQUITY', 0.1);
    summary.run(3, 'MUTUAL_FUNDS', 0.2);
    // R4: nothing read (e.g. password-protected) → no observation.
    report.run(4, 21, 2, 'DHAN', '2026-12-10 06:00:00');
    return db;
  }

  it('reads balance rows and per-report portfolio values like the dashboard', () => {
    const db = seed();
    try {
      const obs = readBalanceObservations(db, OPTS);
      expect(obs.map(o => [o.kind, o.accountId, o.at, o.kind === 'BROKER_REPORT' ? o.portfolioValue : o.balance])).toEqual([
        ['BANK', 10, '2026-12-01T09:00:00.000Z', 'Savings: ₹521.00'],
        ['BANK', 11, '2026-12-04T09:00:00.000Z', '₹7,41,903.00'],
        ['BROKER', 21, '2026-12-06T09:00:00.000Z', 'Funds: ₹211553.00 | Portfolio: ₹4598490.00 | Positions: ₹0.00'],
        ['BROKER_REPORT', 20, '2026-12-07T06:00:00.000Z', 1000.5],
        ['BROKER_REPORT', 20, '2026-12-08T06:00:00.000Z', 300],
        ['BROKER_REPORT', 20, '2026-12-09T06:00:00.000Z', db.prepare('SELECT SUM(v) AS s FROM (SELECT 0.1 AS v UNION ALL SELECT 0.2)').get().s],
      ]);
      // The latest report's value is exactly (bit for bit) what the dashboard shows.
      const [zerodha] = db.prepare(BROKER_ROWS_SQL).all(1);
      const latest = obs.filter(o => o.kind === 'BROKER_REPORT' && o.accountId === 20).pop();
      expect(zerodha).toMatchObject({ id: 20, broker_code: 'ZERODHA', portfolio_fetched_at: '2026-12-09 06:00:00', has_password: 0 });
      expect(zerodha.portfolio_value).toBeCloseTo(0.3, 10);
      expect(latest && latest.kind === 'BROKER_REPORT' ? latest.portfolioValue : null).toBe(zerodha.portfolio_value);
      // Dhan's only report had no figures: none on the dashboard either, and no time.
      expect(db.prepare(BROKER_ROWS_SQL).all(2)).toMatchObject([{ id: 21, portfolio_value: null, portfolio_fetched_at: null }]);
    } finally {
      db.close();
    }
  });

  it('keeps the last readable report, on the dashboard and in the history, when a newer one has no figures', () => {
    const db = seed();
    try {
      const add = db.prepare(`INSERT INTO broker_portfolio_reports
        (id, broker_account_id, member_id, broker_code, report_kind, stored_file_path, downloaded_at)
        VALUES (?, 20, 1, 'ZERODHA', 'HOLDINGS', 'synthetic.xlsx', ?)`);
      add.run(5, '2026-12-11 06:00:00'); // password-protected: no summaries at all
      add.run(6, '2026-12-12 06:00:00'); // layout changed: a summary without a value
      db.prepare("INSERT INTO broker_portfolio_report_summaries (report_id, sheet_name, asset_scope, present_value) VALUES (6, 'Sheet', 'COMBINED', NULL)").run();
      const [row] = db.prepare(BROKER_ROWS_SQL).all(1);
      const last = readBalanceObservations(db, OPTS).filter(o => o.kind === 'BROKER_REPORT' && o.accountId === 20).pop();
      expect(row.portfolio_value).toBeCloseTo(0.3, 10);
      expect(row.portfolio_fetched_at).toBe('2026-12-09 06:00:00'); // not the unread report's time
      expect(last).toMatchObject({ portfolioValue: row.portfolio_value, at: '2026-12-09T06:00:00.000Z' });
      // "View" opens the report behind that figure, not the newer unread file.
      expect(db.prepare(REPORT_TO_VIEW_SQL).get(20, 1)).toMatchObject({ id: 3, downloaded_at: '2026-12-09 06:00:00' });
      // Dhan never had a readable one: the newest file, so View can still say so.
      expect(db.prepare(REPORT_TO_VIEW_SQL).get(21, 2)).toMatchObject({ id: 4 });
      expect(db.prepare(REPORT_TO_VIEW_SQL).get(20, 2)).toBeUndefined(); // another member's account
    } finally {
      db.close();
    }
  });

  it('loads only what the window needs, with the same result as reading the whole log', () => {
    const db = seed();
    try {
      // A year of reads in shuffled id order (rows merged from the other PC get
      // later ids), in both time formats, with junk mixed in.
      let state = 20261223;
      const rand = (n: number) => { state = (state * 1103515245 + 12345) % 2147483648; return state % n; };
      const audit = db.prepare('INSERT INTO audit_log (ts, member_id, action, target, status, details) VALUES (?, ?, ?, ?, ?, ?)');
      const kinds = [[1, 'LOGIN_BANK', 'SBI'], [2, 'BALANCE_REFRESH_BANK', 'AU'], [1, 'LOGIN_BROKER', 'ZERODHA'], [2, 'BALANCE_REFRESH_BROKER', 'DHAN'], [3, 'LOGIN_BANK', 'SBI']] as const;
      for (let i = 0; i < 1500; i++) {
        const [member, action, target] = kinds[rand(kinds.length)];
        const isoTs = new Date(NOW.getTime() - rand(365 * 86_400) * 1000 - i).toISOString();
        const ts = rand(4) === 0 ? isoTs : isoTs.slice(0, 19).replace('T', ' ');
        const details = ['balance:', 'login-only', `balance:Savings: ₹${i}.00`, `balance:Savings: ₹${i}.50`, `balance:Funds: ₹${i}.00`][rand(5)];
        audit.run(ts, member, action, target, rand(10) === 0 ? 'FAILED' : 'SUCCESS', details);
      }
      const everything = db.prepare('SELECT id, ts, member_id, action, target, status, details FROM audit_log').all();
      const banks = db.prepare('SELECT id, member_id, bank_code AS code FROM bank_accounts').all();
      const brokers = db.prepare('SELECT id, member_id, broker_code AS code FROM broker_accounts').all();
      for (const sinceDays of [1, 7, 31, 90, 400]) {
        const balancesOnly = (obs: BalanceObservation[]) => obs.filter(o => o.kind !== 'BROKER_REPORT');
        const read = balancesOnly(readBalanceObservations(db, { sinceDays, now: NOW }));
        expect(read.length).toBeGreaterThanOrEqual(4); // at least one per account
        expect(read).toEqual(buildObservations(everything, banks, brokers, [], { sinceDays, now: NOW }));
      }
    } finally {
      db.close();
    }
  });

  it('drops history of a deleted account', () => {
    const db = seed();
    try {
      db.prepare('DELETE FROM bank_accounts WHERE id = 10').run();
      db.prepare('DELETE FROM broker_accounts WHERE id = 20').run(); // cascades to its reports
      const obs = readBalanceObservations(db, OPTS);
      expect(obs.map(o => [o.kind, o.accountId])).toEqual([['BANK', 11], ['BROKER', 21]]);
    } finally {
      db.close();
    }
  });
});
