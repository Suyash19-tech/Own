/**
 * The opening: one line. It starts as a tangle, works itself loose, lies straight for a breath,
 * then closes into the circle that is the arena's orb.
 * The line is described by its direction at each point, not by its shape, so it uncurls the way a real thread would.
 */
import { ENTRY, entryPull, entryShift, FOV, ORB } from './stage';

/** seconds: when the circle is closed and the 3D scene shows through it, and when it has opened fully */
export const OPEN = 2.55;
export const END = 3.6;

const PAPER = '#e6eaff';
const INK = '#0b1030';
const POINTS = 720;
const TAU = Math.PI * 2;

const span = (t: number, from: number, to: number) => Math.min(1, Math.max(0, (t - from) / (to - from)));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (x: number) => x * x * x * (x * (x * 6 - 15) + 10);
const soft = (x: number) => 1 - Math.pow(1 - x, 3);

export class Film {
  private ctx: CanvasRenderingContext2D;
  private canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
  }

  /** where the entrance camera sees the orb */
  private orb(w: number, h: number) {
    const up = ENTRY.pos[1] - ENTRY.target[1];
    const back = ENTRY.pos[2];
    const far = Math.hypot(up, back);
    const dist = far * entryPull(w, h);
    const dy = ORB.y - ENTRY.target[1];
    const depth = dist - (dy * up) / far;
    const f = h / 2 / Math.tan((FOV * Math.PI) / 360);
    return { x: w / 2, y: h / 2 - (f * dy * back) / far / depth - entryShift(w) * h, r: (f * ORB.r) / depth };
  }

  /** Draws the moment t, in seconds. */
  seek(t: number) {
    const { ctx, canvas } = this;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const d = Math.min(devicePixelRatio, 2);
    if (canvas.width !== Math.round(w * d) || canvas.height !== Math.round(h * d)) {
      canvas.width = Math.round(w * d);
      canvas.height = Math.round(h * d);
    }
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, w, h);
    const orb = this.orb(w, h);
    const weight = w < 700 ? 2.25 : 3;
    ctx.strokeStyle = INK;
    ctx.lineCap = ctx.lineJoin = 'round';

    if (t >= OPEN) {
      const open = smooth(span(t, OPEN, END));
      const reach = Math.hypot(w / 2, Math.max(orb.y, h - orb.y)) + 4;
      const r = mix(orb.r, reach, open);
      ctx.globalCompositeOperation = 'destination-out';
      ctx.beginPath();
      ctx.arc(orb.x, orb.y, r, 0, TAU);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      ctx.lineWidth = weight * (1 - open);
      if (open < 1) ctx.stroke();
      return;
    }

    const knot = 1 - smooth(span(t, 0.1, 1.75));
    const bend = smooth(span(t, 1.5, OPEN));
    const long = Math.max(w * 1.25, 1150);
    const step = mix(long, TAU * orb.r, bend) / POINTS;
    const xs = new Float32Array(POINTS + 1);
    const ys = new Float32Array(POINTS + 1);
    let [left, right, top, bottom] = [0, 0, 0, 0];
    for (let i = 0; i < POINTS; i++) {
      const s = (i + 0.5) / POINTS;
      // Wound up on itself; the small kinks let go first, the big loops last.
      const a =
        TAU * 5.2 * Math.pow(knot, 1.15) * (s - 0.5) +
        1.9 * knot * Math.sin(TAU * 2.3 * s + 0.7 + t * 0.25) +
        1.1 * Math.pow(knot, 1.5) * Math.sin(TAU * 3.7 * s + 2.2 - t * 0.35) -
        bend * TAU * (s - 0.5);
      xs[i + 1] = xs[i] + Math.cos(a) * step;
      ys[i + 1] = ys[i] + Math.sin(a) * step;
      left = Math.min(left, xs[i + 1]);
      right = Math.max(right, xs[i + 1]);
      top = Math.min(top, ys[i + 1]);
      bottom = Math.max(bottom, ys[i + 1]);
    }
    // While it is knotted it stays inside a small space above the headline; that lets go as it straightens.
    const room = Math.min(h * 0.27, w * 0.46) * Math.pow(60, Math.pow(1 - knot, 1.6));
    const size = Math.hypot(right - left, bottom - top) / 2;
    const k = mix(room / Math.hypot(room, size), 1, bend);
    const x = (i: number) => orb.x + (xs[i] - (left + right) / 2) * k;
    const y = (i: number) => orb.y + (ys[i] - (top + bottom) / 2) * k;
    const drawn = Math.ceil(POINTS * soft(span(t, 0, 0.7)));
    ctx.lineWidth = weight;
    ctx.beginPath();
    ctx.moveTo(x(0), y(0));
    for (let i = 1; i <= drawn; i++) ctx.lineTo(x(i), y(i));
    ctx.stroke();
  }
}
