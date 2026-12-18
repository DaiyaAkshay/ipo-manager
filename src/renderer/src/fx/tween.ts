/** Tiny pure tweening helpers (unit-tested). */

/** easeOutCubic on 0..1 (input clamped): fast start, gentle landing. */
export function easeOutCubic(t: number): number {
  const x = Math.min(1, Math.max(0, Number.isFinite(t) ? t : 1));
  return 1 - (1 - x) ** 3;
}

/** Linear blend from `from` to `to`; progress 0 → from, 1 → to exactly. */
export function interpolate(from: number, to: number, progress: number): number {
  if (progress <= 0) return from;
  if (progress >= 1) return to;
  return from + (to - from) * progress;
}
