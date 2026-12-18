import { useMemo, useState } from 'react';
import { sparklineGeometry, type SparkPoint } from '../../fx/sparkline';

export interface SparklineProps {
  values: number[];
  /** One label per value (e.g. dates), shown on hover. */
  labels?: string[];
  formatValue?: (n: number) => string;
  width?: number;
  height?: number;
  className?: string;
  ariaLabel?: string;
}

const defaultFormat = (n: number) => n.toLocaleString('en-IN', { maximumFractionDigits: 0 });

/**
 * Inline SVG trend line in currentColor: a faint area, the line (drawn in on
 * first show), a dot on the latest point. Hovering a point shows its label and
 * value (native tooltip) and marks it. Fewer than two points → renders nothing.
 */
export function Sparkline({
  values, labels, formatValue, width = 120, height = 26, className, ariaLabel,
}: SparklineProps) {
  const [hover, setHover] = useState<number | null>(null);
  const geo = useMemo(() => sparklineGeometry(values, width, height), [values, width, height]);
  if (!geo) return null;

  const fmt = formatValue ?? defaultFormat;
  const { points } = geo;
  const describe = (p: SparkPoint) => {
    const label = labels?.[p.index];
    return label ? `${label}: ${fmt(p.value)}` : fmt(p.value);
  };
  const first = points[0];
  const last = points[points.length - 1];
  const hovered = hover !== null ? points[hover] : null;

  return (
    <svg
      className={`fx-sparkline${className ? ` ${className}` : ''}`}
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={ariaLabel ?? `Trend from ${describe(first)} to ${describe(last)}`}
      onMouseLeave={() => setHover(null)}
    >
      {/* Presentation attributes keep it drawable even without fx.css; the CSS refines them. */}
      <path className="fx-spark-area" d={geo.area} fill="currentColor" fillOpacity={0.12} stroke="none" />
      <polyline
        className="fx-spark-line"
        points={geo.line}
        pathLength={1}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.25}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <circle className="fx-spark-dot" cx={last.x} cy={last.y} r={2} fill="currentColor" />
      {hovered && (
        <circle className="fx-spark-hover" cx={hovered.x} cy={hovered.y} r={2.6} fill="none" stroke="currentColor" strokeWidth={1.25} />
      )}
      {points.map((p, i) => {
        const x0 = i === 0 ? 0 : (points[i - 1].x + p.x) / 2;
        const x1 = i === points.length - 1 ? width : (p.x + points[i + 1].x) / 2;
        return (
          <rect
            key={p.index}
            className="fx-spark-hit"
            x={x0}
            y={0}
            width={Math.max(0, x1 - x0)}
            height={height}
            fill="transparent"
            onMouseEnter={() => setHover(i)}
          >
            <title>{describe(p)}</title>
          </rect>
        );
      })}
    </svg>
  );
}
