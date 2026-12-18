/**
 * A short, light confetti burst on a full-window canvas that ignores the mouse
 * and removes itself. Colours come from the theme variables, so it matches
 * Dark, AMOLED and Ledger. Does nothing under reduced motion. Never throws.
 */
import { prefersReducedMotion } from '../../fx/motion';

export interface ConfettiOptions {
  /** Pieces (default 110, max 400). */
  particleCount?: number;
  /** Total run time in ms (default 2200). */
  durationMs?: number;
  /** Burst point as fractions of the window: x 0 (left) .. 1 (right), y 0 (top) .. 1 (bottom). Default { x: 0.5, y: 0.3 }. */
  origin?: { x: number; y: number };
}

interface Piece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  spin: number;
  flip: number;
  flipSpeed: number;
  w: number;
  h: number;
  round: boolean;
  color: string;
}

const COLOR_VARS = ['--accent', '--success', '--bank', '--broker', '--warn'];
const FALLBACK_COLORS = ['#d4a574', '#91d39a', '#8ec7e2', '#cfb1e7', '#f0c274'];
const MAX_CONCURRENT = 3;
let running = 0;

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

function themeColors(): string[] {
  try {
    const style = getComputedStyle(document.documentElement);
    const colors = COLOR_VARS.map(v => style.getPropertyValue(v).trim()).filter(Boolean);
    return colors.length ? colors : FALLBACK_COLORS;
  } catch {
    return FALLBACK_COLORS;
  }
}

export function fireConfetti(opts: ConfettiOptions = {}): void {
  try {
    if (typeof window === 'undefined' || typeof document === 'undefined' || !document.body) return;
    if (prefersReducedMotion()) return;
    if (typeof requestAnimationFrame !== 'function' || running >= MAX_CONCURRENT) return;

    const count = Math.round(clamp(Number(opts.particleCount ?? 110) || 110, 1, 400));
    const duration = clamp(Number(opts.durationMs ?? 2200) || 2200, 300, 8000);
    const ox = clamp(Number(opts.origin?.x ?? 0.5), 0, 1);
    const oy = clamp(Number(opts.origin?.y ?? 0.3), 0, 1);

    const width = window.innerWidth;
    const height = window.innerHeight;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const canvas = document.createElement('canvas');
    canvas.className = 'fx-confetti';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    Object.assign(canvas.style, {
      position: 'fixed',
      left: '0',
      top: '0',
      width: `${width}px`,
      height: `${height}px`,
      pointerEvents: 'none',
      zIndex: '2147483000',
    });
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    const colors = themeColors();
    const x0 = ox * width;
    const y0 = oy * height;
    const pieces: Piece[] = Array.from({ length: count }, () => {
      // Upward cone, ±55° around straight up, a spread of speeds.
      const dir = -Math.PI / 2 + (Math.random() - 0.5) * ((110 * Math.PI) / 180);
      const speed = 420 + Math.random() * 480; // px/s
      return {
        x: x0 + (Math.random() - 0.5) * 24,
        y: y0 + (Math.random() - 0.5) * 12,
        vx: Math.cos(dir) * speed,
        vy: Math.sin(dir) * speed,
        angle: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 12,
        flip: Math.random() * Math.PI * 2,
        flipSpeed: 6 + Math.random() * 8,
        w: 5 + Math.random() * 5,
        h: 3 + Math.random() * 4,
        round: Math.random() < 0.25,
        color: colors[Math.floor(Math.random() * colors.length)],
      };
    });

    document.body.appendChild(canvas);
    running += 1;

    let finished = false;
    let frame = 0;
    const started = performance.now();
    let last = started;

    const cleanup = () => {
      if (finished) return;
      finished = true;
      running = Math.max(0, running - 1);
      clearTimeout(safety);
      if (frame) cancelAnimationFrame(frame);
      canvas.remove();
    };
    // If the window stays hidden, frames never come: remove the canvas anyway.
    const safety = setTimeout(cleanup, duration + 1500);

    const GRAVITY = 540; // px/s², with heavy drag: paper flutters down at ~280 px/s
    const step = (now: number) => {
      if (finished) return;
      const elapsed = now - started;
      if (elapsed >= duration) {
        cleanup();
        return;
      }
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); // time-based: same speed at 60 or 144 Hz
      last = now;
      const drag = Math.pow(0.15, dt); // air resistance per second
      const fadeFrom = duration * 0.65;
      const alpha = elapsed < fadeFrom ? 1 : Math.max(0, 1 - (elapsed - fadeFrom) / (duration - fadeFrom));

      ctx.clearRect(0, 0, width, height);
      ctx.globalAlpha = alpha;
      for (const p of pieces) {
        p.vx *= drag;
        p.vy = p.vy * drag + GRAVITY * dt;
        p.x += (p.vx + Math.sin(p.flip) * 36) * dt; // a little sideways sway
        p.y += p.vy * dt;
        p.angle += p.spin * dt;
        p.flip += p.flipSpeed * dt;
        if (p.y > height + 20) continue;

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.scale(1, Math.cos(p.flip)); // tumbling paper
        ctx.fillStyle = p.color;
        if (p.round) {
          ctx.beginPath();
          ctx.arc(0, 0, p.h * 0.6, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        }
        ctx.restore();
      }
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  } catch {
    // decoration only
  }
}
