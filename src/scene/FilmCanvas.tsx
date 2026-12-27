import { useEffect, useRef } from 'react';
import { END, Film, OPEN } from './film';

interface Props {
  /** the line waits for the 3D scene, so nothing stutters halfway */
  go: boolean;
  onHandover: () => void;
  onEnd: () => void;
}

export function FilmCanvas({ go, onHandover, onEnd }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const calls = useRef({ onHandover, onEnd });
  useEffect(() => {
    calls.current = { onHandover, onEnd };
  });

  useEffect(() => {
    const canvas = ref.current;
    if (!go || !canvas) return;
    const film = new Film(canvas);
    let start = 0;
    let handed = false;
    let frame = requestAnimationFrame(function tick(now) {
      start ||= now;
      const t = (now - start) / 1000;
      if (t >= END) return calls.current.onEnd();
      if (t >= OPEN && !handed) {
        handed = true;
        canvas.dataset.open = '';
        calls.current.onHandover();
      }
      film.seek(t);
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [go]);

  return <canvas className="film" ref={ref} aria-hidden="true" />;
}
