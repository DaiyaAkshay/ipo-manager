import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from '../../fx/motion';
import { easeOutCubic, interpolate } from '../../fx/tween';

export interface CountUpProps {
  value: number;
  format: (n: number) => string;
  /** Roll duration in ms (default 650). */
  durationMs?: number;
  /** Flash green (up) / red (down) for 1 s on change (default true). */
  flash?: boolean;
  /** 'down' for money owed: a rise flashes red ▲, a repayment green ▼. */
  goodWhen?: 'up' | 'down';
  className?: string;
}

const FLASH_MS = 1000;

/**
 * A number that rolls from its old value to the new one (easeOutCubic) and
 * briefly flashes green (up) or red (down) with a small ▲/▼. The first render
 * shows the value as is. A change mid-roll starts from the number on screen.
 * Under reduced motion the number jumps, but the colour flash stays.
 */
export function CountUp({ value, format, durationMs = 650, flash = true, goodWhen = 'up', className }: CountUpProps) {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(value);
  const [flashDir, setFlashDir] = useState<'up' | 'down' | null>(null);
  const [flashSeq, setFlashSeq] = useState(0);

  const shownRef = useRef(value);  // number currently on screen (mid-roll too)
  const targetRef = useRef(value); // last value we were asked to show
  const rafRef = useRef<number | null>(null);
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const previous = targetRef.current;
    if (Object.is(previous, value)) return;
    targetRef.current = value;

    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    if (flash && Number.isFinite(previous) && Number.isFinite(value)) {
      setFlashDir(value > previous ? 'up' : 'down');
      setFlashSeq(n => n + 1); // alternates the keyframes so a repeat flash restarts
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
      flashTimerRef.current = setTimeout(() => {
        flashTimerRef.current = null;
        setFlashDir(null);
      }, FLASH_MS);
    }

    const from = shownRef.current;
    const canRoll = !reduced && durationMs > 0 && Number.isFinite(from) && Number.isFinite(value)
      && typeof requestAnimationFrame === 'function';
    if (!canRoll) {
      shownRef.current = value;
      setShown(value);
      return;
    }

    const startedAt = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - startedAt) / durationMs));
      const next = t >= 1 ? value : interpolate(from, value, easeOutCubic(t));
      shownRef.current = next;
      setShown(next);
      rafRef.current = t >= 1 ? null : requestAnimationFrame(step);
    };
    rafRef.current = requestAnimationFrame(step);
  }, [value, reduced, durationMs, flash]);

  // Stop everything on unmount.
  useEffect(() => () => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    rafRef.current = null;
    flashTimerRef.current = null;
  }, []);

  const classes = ['fx-countup'];
  if (flashDir) {
    classes.push(flashDir === 'up' ? 'fx-flash-up' : 'fx-flash-down');
    if (goodWhen === 'down') classes.push('fx-flash-invert');
    if (flashSeq % 2 === 1) classes.push('fx-flash-alt');
  }
  if (className) classes.push(className);

  return (
    <span className={classes.join(' ')} aria-live="off">
      {format(shown)}
    </span>
  );
}
