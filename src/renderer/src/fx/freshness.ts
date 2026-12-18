/**
 * Freshness of a fetched figure, as drawn by <FreshnessRing>: the ring is full
 * when fresh, drains to a quarter at the stale limit (3 days), then turns red
 * and keeps draining slowly to a sliver. Pure, unit-tested.
 */
import { formatAgeLong, parseTimestamp } from './time';

export type FreshnessState = 'never' | 'fresh' | 'aging' | 'stale';

export interface Freshness {
  state: FreshnessState;
  /** Visible share of the ring, 0..1. */
  fraction: number;
  /** CSS colour (a theme variable). */
  color: string;
  ageMs: number | null;
  /** Default tooltip: "Updated 5 min ago" / "Never fetched". */
  title: string;
}

const HOUR_MS = 3_600_000;
/** After the stale limit the ring drains from 1/4 over this long (then stays at the floor). */
const STALE_DRAIN_MS = 27 * 24 * HOUR_MS;
const STALE_FLOOR = 0.08;

export function freshnessOf(
  iso: string | null | undefined,
  nowMs: number,
  staleAfterHours = 72,
): Freshness {
  const t = parseTimestamp(iso);
  if (!Number.isFinite(t)) {
    return {
      state: 'never',
      fraction: 1,
      color: 'var(--text-3)',
      ageMs: null,
      title: iso ? 'Update time unknown' : 'Never fetched',
    };
  }
  const limitMs = Math.max(1, Number.isFinite(staleAfterHours) ? staleAfterHours : 72) * HOUR_MS;
  const ageMs = Math.max(0, (Number.isFinite(nowMs) ? nowMs : Date.now()) - t); // future (clock skew) = fresh
  const title = `Updated ${formatAgeLong(ageMs)}`; // "Updated just now" under a minute

  if (ageMs <= limitMs) {
    const fraction = 1 - 0.75 * (ageMs / limitMs);
    const fresh = fraction > 0.6;
    return { state: fresh ? 'fresh' : 'aging', fraction, color: fresh ? 'var(--success)' : 'var(--warn)', ageMs, title };
  }
  const fraction = Math.max(STALE_FLOOR, 0.25 * (1 - (ageMs - limitMs) / STALE_DRAIN_MS));
  return { state: 'stale', fraction, color: 'var(--danger)', ageMs, title };
}
