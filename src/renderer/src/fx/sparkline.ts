/** Sparkline geometry (pure, unit-tested). */

export interface SparkPoint {
  x: number;
  y: number;
  value: number;
  /** Index in the caller's `values` (non-finite values are skipped). */
  index: number;
}

export interface SparkGeometry {
  points: SparkPoint[];
  /** `points` attribute for the <polyline>. */
  line: string;
  /** Closed path for the faint area under the line. */
  area: string;
  min: number;
  max: number;
}

const round = (n: number) => Math.round(n * 100) / 100;

/**
 * Lay out values in a width × height box: x evenly spaced, y scaled between
 * min (bottom) and max (top) with a little padding so the stroke and the end
 * dot are never clipped. A flat series sits mid-height. Fewer than two finite
 * values → null (nothing worth drawing).
 */
export function sparklineGeometry(values: readonly number[], width: number, height: number): SparkGeometry | null {
  const data: Array<{ value: number; index: number }> = [];
  (values ?? []).forEach((value, index) => {
    if (typeof value === 'number' && Number.isFinite(value)) data.push({ value, index });
  });
  if (data.length < 2 || !(width > 0) || !(height > 0)) return null;

  const padX = Math.min(2.5, width / 4);
  const padTop = Math.min(3, height / 4);
  const padBottom = Math.min(2.5, height / 4);
  let min = Infinity;
  let max = -Infinity;
  for (const d of data) {
    if (d.value < min) min = d.value;
    if (d.value > max) max = d.value;
  }
  const span = max - min;
  const usableW = width - 2 * padX;
  const usableH = height - padTop - padBottom;

  const points: SparkPoint[] = data.map((d, i) => ({
    x: round(padX + (i * usableW) / (data.length - 1)),
    y: round(span === 0 ? height / 2 : padTop + (1 - (d.value - min) / span) * usableH),
    value: d.value,
    index: d.index,
  }));

  const line = points.map(p => `${p.x},${p.y}`).join(' ');
  const firstX = points[0].x;
  const lastX = points[points.length - 1].x;
  const area = `M${firstX},${height} L${points.map(p => `${p.x},${p.y}`).join(' L')} L${lastX},${height} Z`;
  return { points, line, area, min, max };
}
