/**
 * Small pure time helpers shared by the FX kit (no DOM, unit-tested).
 */

const SQLITE_UTC = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2}(\.\d+)?)?$/;

/**
 * Parse a vault timestamp to epoch ms (NaN when missing or unusable).
 *
 * Fetch times are written as ISO strings with a zone ("2026-12-17T09:12:53.000Z"),
 * but report times can still be SQLite CURRENT_TIMESTAMP ("2026-09-26 08:30:00"),
 * which is UTC with no zone marker. `new Date()` would read that as local time
 * (5h30m off in IST), so it is normalised to ISO-with-Z first — the same rule as
 * Dashboard's parseDbTime.
 */
export function parseTimestamp(value: string | null | undefined): number {
  if (typeof value !== 'string') return NaN;
  const v = value.trim();
  if (!v) return NaN;
  const normalized = SQLITE_UTC.test(v) ? `${v.replace(' ', 'T')}Z` : v;
  const t = Date.parse(normalized);
  return Number.isFinite(t) ? t : NaN;
}

/**
 * True when a vault timestamp (ISO or SQLite UTC) falls on the same LOCAL
 * calendar day as `now` — e.g. for "All N members fresh today ✓".
 */
export function isSameLocalDay(value: string | null | undefined, now: Date | number): boolean {
  const t = parseTimestamp(value);
  const n = typeof now === 'number' ? now : now?.getTime?.();
  if (!Number.isFinite(t) || typeof n !== 'number' || !Number.isFinite(n)) return false;
  const a = new Date(t);
  const b = new Date(n);
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/**
 * "just now" · "5 min ago" · "3 hours ago" · "4 days ago" — for tooltips.
 * (The Updated cell keeps its own compact "5m ago" format.)
 */
export function formatAgeLong(ageMs: number): string {
  if (!Number.isFinite(ageMs) || ageMs < 60_000) return 'just now';
  const minutes = Math.floor(ageMs / 60_000);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}
