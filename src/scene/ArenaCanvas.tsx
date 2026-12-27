import { useEffect, useRef } from 'react';
import type { Arena, Strand } from './Arena';

interface Props {
  /** true while the camera dives in and the scene fades away */
  leaving: boolean;
  /** true while the opening film covers the stage */
  hold: boolean;
  onReady: () => void;
  /** each thread of light and the label it carries */
  strands: (Strand & { name: string })[];
}

export function ArenaCanvas({ leaving, hold, onReady, strands }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const arena = useRef<Arena | null>(null);
  const latest = useRef({ leaving, hold, strands, onReady });
  const labels = useRef(new Map<string, HTMLElement>());

  useEffect(() => {
    latest.current = { leaving, hold, strands, onReady };
    arena.current?.setView(leaving ? 'inside' : 'entry');
    arena.current?.setStrands(strands);
    if (!hold) arena.current?.play();
  }, [leaving, hold, strands, onReady]);

  useEffect(() => {
    let dead = false;
    // A fresh canvas per mount: a disposed WebGL context cannot be reused.
    const canvas = document.createElement('canvas');
    canvas.className = 'arena-canvas';
    host.current!.prepend(canvas);

    import('./Arena')
      .then(({ Arena }) => {
        if (dead) return;
        const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
        const a = new Arena(canvas, still, (id, x, y) => {
          const el = labels.current.get(id);
          if (el) el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
        });
        arena.current = a;
        a.setView(latest.current.leaving ? 'inside' : 'entry');
        a.setStrands(latest.current.strands);
        if (latest.current.hold) a.hold();
        canvas.dataset.ready = '';
        latest.current.onReady();
      })
      // No WebGL: the CSS sky behind the canvas stays, and the app works as normal.
      .catch((e) => {
        console.warn('Arena scene unavailable', e);
        latest.current.onReady();
      });

    return () => {
      dead = true;
      arena.current?.dispose();
      arena.current = null;
      canvas.remove();
    };
  }, []);

  return (
    <div className="arena" ref={host} data-leaving={leaving || undefined} aria-hidden="true">
      {strands.map((m) => (
        <span
          key={m.id}
          className="arena-label"
          ref={(el) => {
            if (el) labels.current.set(m.id, el);
            else labels.current.delete(m.id);
          }}
        >
          {m.name}
        </span>
      ))}
    </div>
  );
}
