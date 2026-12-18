import type { ReactNode } from 'react';
import { freshnessOf } from '../../fx/freshness';
import { useMinuteTick } from '../../fx/ticker';

export interface FreshnessRingProps {
  /** When the figure was fetched (ISO, or SQLite "YYYY-MM-DD HH:MM:SS" UTC). */
  iso: string | null | undefined;
  /** Ring diameter in px (default 26). */
  size?: number;
  /** Age at which the figure counts as stale (default 72 h). */
  staleAfterHours?: number;
  /** Tooltip; default "Updated <age> ago" / "Never fetched". */
  title?: string;
  children: ReactNode;
}

/**
 * Wraps a logo with a ring that drains as the data ages: full when fresh,
 * a quarter left at the stale limit, red once stale; dashed grey when never
 * fetched. The ring is an overlay centred on the logo, so the logo's layout box
 * does not change at all (rings wider than the logo draw into the surrounding
 * padding). All rings share one 60 s ticker.
 */
export function FreshnessRing({ iso, size = 26, staleAfterHours = 72, title, children }: FreshnessRingProps) {
  const now = useMinuteTick();
  const f = freshnessOf(iso, now, staleAfterHours);

  const s = Math.max(8, Number.isFinite(size) ? size : 26);
  const stroke = s >= 24 ? 2 : 1.5;
  const r = (s - stroke) / 2;
  const c = s / 2;
  const circumference = 2 * Math.PI * r;
  const arc = Math.max(0, Math.min(1, f.fraction)) * circumference;

  return (
    <span className={`fx-ring-wrap fx-ring-${f.state}`} title={title ?? f.title}>
      {children}
      <svg
        className="fx-ring"
        width={s}
        height={s}
        viewBox={`0 0 ${s} ${s}`}
        style={{ marginLeft: -s / 2, marginTop: -s / 2 }}
        aria-hidden="true"
        focusable="false"
      >
        {f.state === 'never' ? (
          <circle
            className="fx-ring-dashed"
            cx={c}
            cy={c}
            r={r}
            fill="none"
            strokeWidth={stroke}
            strokeDasharray="2 2.5"
            style={{ stroke: 'var(--text-3)' }}
          />
        ) : (
          <>
            <circle className="fx-ring-track" cx={c} cy={c} r={r} fill="none" stroke="currentColor" strokeOpacity={0.2} strokeWidth={stroke} />
            <circle
              className="fx-ring-arc"
              cx={c}
              cy={c}
              r={r}
              fill="none"
              strokeWidth={stroke}
              strokeLinecap="round"
              strokeDasharray={`${arc.toFixed(2)} ${circumference.toFixed(2)}`}
              transform={`rotate(-90 ${c} ${c})`}
              style={{ stroke: f.color }}
            />
          </>
        )}
      </svg>
    </span>
  );
}
