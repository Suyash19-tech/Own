import { useEffect, useRef } from 'react';

/** Where the four agents and the result sit along the line, from 0 to 1. The columns under it are equally wide. */
const AT = [0.1, 0.3, 0.5, 0.7, 0.9];
const STRANDS = 7;
const POINTS = 1100;
const TAU = Math.PI * 2;
const WHITE = '#fff';
const MINT = '#5ff5cf';

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

interface Look {
  /** the agent at work, 0 to 3; 4 when there is a result; -1 when nothing has been looked at */
  stage: number;
  picked: number;
  /** what stands in the circle at the end */
  label: string;
}

/**
 * The line from the entrance, doing its job: a tangle goes in, each agent combs out its part, and one straight
 * line closes into a circle. Each loop is worked out from its place and the clock, so only the comb is remembered.
 */
export function Thread(look: Look) {
  const ref = useRef<HTMLCanvasElement>(null);
  const now = useRef(look);
  const wake = useRef(() => {});
  useEffect(() => {
    now.current = look;
    wake.current();
  });

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d')!;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const goal = () => (now.current.stage < 0 ? -0.2 : now.current.stage > 3 ? 1.6 : AT[now.current.stage] + 0.01);
    let comb = still ? goal() : -0.1;
    let time = 0;
    let last = 0;
    let frame = 0;
    let [w, h, d] = [0, 0, 1];

    const paint = () => {
      if (!w || !h) return;
      const { stage, picked, label } = now.current;
      // On a phone the line runs down the side.
      const down = h > w;
      const [long, mid] = down ? [h, w / 2] : [w, h / 2];
      const r = down ? 17 : 27;
      const big = mid - 5;
      const end = AT[4] - r / long;
      const loops = down ? 15 : 24;
      ctx.setTransform(d, 0, 0, d, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const to = (along: number, across: number) => (down ? ([across, along] as const) : ([along, across] as const));

      const ink = ctx.createLinearGradient(0, 0, ...to(long * end, 0));
      ink.addColorStop(0, 'rgb(190 194 204 / 0)');
      ink.addColorStop(0.05, 'rgb(200 204 214 / 0.42)');
      ink.addColorStop(0.6, 'rgb(222 225 232 / 0.46)');
      ink.addColorStop(1, 'rgb(255 255 255 / 0.5)');
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.15;
      ctx.lineJoin = 'round';
      for (let k = 0; k < STRANDS; k++) {
        ctx.beginPath();
        for (let i = 0; i <= POINTS; i++) {
          const s = (i / POINTS) * end;
          const combed = smooth((comb - s) / 0.13 + 0.5);
          // What is left of the tangle after each agent, once it has passed.
          const calm = 0.8 * Math.pow(Math.max(0, 1 - s / 0.68), 1.7);
          const wild = (0.66 + 0.2 * Math.sin(s * 11 + 1 + time * 0.12)) * smooth((end - s) / 0.07);
          const a = big * mix(wild, calm, combed);
          const turn = TAU * loops * s + k * 0.3 + time * 0.22;
          const along = s * long + a * 0.62 * Math.sin(turn) + a * 0.5 * Math.sin(turn * 0.23 + k * 0.35);
          const across = mid + a * (0.56 * Math.cos(turn) + 0.44 * Math.sin(turn * 0.37 + k * 0.5 - time * 0.17));
          const [x, y] = to(along, across);
          if (i) ctx.lineTo(x, y);
          else ctx.moveTo(x, y);
        }
        ctx.stroke();
      }

      // The circle closes from where the line arrives.
      const [cx, cy] = to(AT[4] * long, mid);
      const start = down ? -Math.PI / 2 : Math.PI;
      const closed = smooth((comb - 0.86) / 0.26);
      ctx.fillStyle = picked === 4 && closed > 0.98 ? WHITE : '#000';
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, TAU);
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgb(255 255 255 / 0.2)';
      ctx.stroke();
      ctx.lineWidth = 2.25;
      ctx.strokeStyle = WHITE;
      for (const way of [1, -1]) {
        ctx.beginPath();
        ctx.arc(cx, cy, r, start, start + way * Math.PI * closed, way < 0);
        if (closed > 0) ctx.stroke();
      }
      if (closed > 0.9 && label) {
        ctx.globalAlpha = (closed - 0.9) * 10;
        ctx.fillStyle = picked === 4 ? '#0e0f12' : WHITE;
        ctx.font = `500 ${down ? 15 : 22}px 'Host Grotesk Variable', sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, cx, cy + 1);
        ctx.globalAlpha = 1;
      }

      // The agents: an eye the line is pulled through.
      for (let i = 0; i < 4; i++) {
        const [x, y] = to(AT[i] * long, mid);
        const past = comb > AT[i] + 0.04;
        const busy = stage === i;
        const size = busy ? 8 + Math.sin(time * 4) * 1.5 : 7;
        ctx.beginPath();
        ctx.arc(x, y, size + 5, 0, TAU);
        ctx.fillStyle = '#000';
        ctx.fill();
        if (picked === i && !busy) {
          ctx.lineWidth = 1.5;
          ctx.strokeStyle = WHITE;
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.arc(x, y, size, 0, TAU);
        ctx.fillStyle = busy ? MINT : past ? WHITE : '#000';
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = busy ? MINT : past ? WHITE : 'rgb(255 255 255 / 0.5)';
        ctx.stroke();
      }
    };

    const loop = (t: number) => {
      const dt = last ? Math.min((t - last) / 1000, 0.05) : 0;
      last = t;
      time += dt;
      comb += (goal() - comb) * (1 - Math.exp(-dt * 1.5));
      paint();
      frame = requestAnimationFrame(loop);
    };
    wake.current = () => {
      if (!still) return;
      comb = goal();
      paint();
    };

    const size = new ResizeObserver(() => {
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      d = Math.min(devicePixelRatio, 2);
      canvas.width = Math.round(w * d);
      canvas.height = Math.round(h * d);
      paint();
    });
    size.observe(canvas);
    // Nothing is drawn while it is scrolled out of view.
    const seen = new IntersectionObserver(([e]) => {
      cancelAnimationFrame(frame);
      last = 0;
      if (e.isIntersecting && !still) frame = requestAnimationFrame(loop);
    });
    seen.observe(canvas);
    return () => {
      cancelAnimationFrame(frame);
      size.disconnect();
      seen.disconnect();
    };
  }, []);

  return <canvas ref={ref} aria-hidden="true" />;
}
