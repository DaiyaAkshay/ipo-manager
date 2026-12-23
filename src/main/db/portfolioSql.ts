/**
 * SQL for a broker account's portfolio figure, shared by the rows the dashboard
 * shows (ipc.ts members:byFamily) and the balance history behind its trends and
 * "since yesterday" chips (history/observations.ts). One definition, so the two
 * cannot disagree. Strings only: loads without Electron or SQLite.
 */

/**
 * Portfolio value of the stored report whose id is the SQL expression
 * `reportId`: its COMBINED summary, else the sum of its summaries. NULL when
 * the report has no figures.
 */
export function reportValueSql(reportId: string): string {
  return `COALESCE(
      (SELECT s.present_value FROM broker_portfolio_report_summaries s
        WHERE s.report_id = ${reportId} AND s.asset_scope = 'COMBINED' AND s.present_value IS NOT NULL
        ORDER BY s.id LIMIT 1),
      (SELECT SUM(s.present_value) FROM broker_portfolio_report_summaries s
        WHERE s.report_id = ${reportId}))`;
}

/** Whether the stored report `r` has figures. */
const HAS_FIGURES = `EXISTS (SELECT 1 FROM broker_portfolio_report_summaries f
                    WHERE f.report_id = r.id AND f.present_value IS NOT NULL)`;

/**
 * The newest stored report that HAS figures, for the broker_accounts row `ba`.
 * A file the app could not read (still password-protected, a changed layout)
 * is skipped: the account keeps its previous figure and that figure's time,
 * instead of looking freshly updated.
 */
const LATEST_READABLE_REPORT = `
      FROM broker_portfolio_reports r
      WHERE r.broker_account_id = ba.id AND r.member_id = ba.member_id
        AND ${HAS_FIGURES}
      ORDER BY r.downloaded_at DESC, r.id DESC
      LIMIT 1`;

/** A member's broker accounts for the dashboard (one parameter: member id). */
export const BROKER_ROWS_SQL = `
  SELECT ba.id, ba.broker_code, ba.balance, ba.balance_fetched_at,
    ${reportValueSql(`(SELECT r.id ${LATEST_READABLE_REPORT})`)} AS portfolio_value,
    (SELECT r.downloaded_at ${LATEST_READABLE_REPORT}) AS portfolio_fetched_at,
    CASE WHEN password_enc IS NOT NULL AND password_enc != '' THEN 1 ELSE 0 END AS has_password
  FROM broker_accounts ba WHERE ba.member_id = ?`;

/**
 * The report "View" opens (parameters: broker account id, member id): the one
 * behind the figure on the row, or the newest file while none has figures.
 */
export const REPORT_TO_VIEW_SQL = `
  SELECT r.* FROM broker_portfolio_reports r
  WHERE r.broker_account_id = ? AND r.member_id = ?
  ORDER BY ${HAS_FIGURES} DESC, r.downloaded_at DESC, r.id DESC
  LIMIT 1`;
