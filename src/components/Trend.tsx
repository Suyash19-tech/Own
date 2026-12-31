import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { shortDate } from '../lib/dates';
import { useStore, wins, writtenIn, type Report } from '../lib/store';

const HALF = 82;
const PAD = 14;

type Point = [number, number];
const curve = (pts: Point[]) =>
  pts.reduce((d, [x, y], i) => {
    if (!i) return `M${x},${y}`;
    const [px, py] = pts[i - 1];
    const mid = (px + x) / 2;
    return `${d}C${mid},${py} ${mid},${y} ${x},${y}`;
  }, '');

/** Wins rise above the line, slips hang below it. One bead per shared report. */
export function Trend({ reports }: { reports: Report[] }) {
  const s = useStore();
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);

  useEffect(() => {
    const o = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    if (box.current) o.observe(box.current);
    return () => o.disconnect();
  }, []);

  const data = reports
    .slice(0, 8)
    .reverse()
    .map(({ id, day }) => {
      const notes = writtenIn(s, id);
      return { id, day, well: wins(s, id), wrong: notes.filter((n) => n.bucket === 'wrong').length };
    });
  const max = Math.max(1, ...data.flatMap((d) => [d.well, d.wrong]));
  const base = HALF + PAD;
  const x = (i: number) => ((i + 0.5) / data.length) * width;
  const up = data.map((d, i): Point => [x(i), base - (d.well / max) * HALF]);
  const down = data.map((d, i): Point => [x(i), base + (d.wrong / max) * HALF]);
  const area = (pts: Point[]) => (pts.length ? `${curve(pts)}L${pts.at(-1)![0]},${base}L${pts[0][0]},${base}Z` : '');

  return (
    <section className="sheet trend" aria-labelledby="trend-h">
      <div className="sheet-head">
        <h2 id="trend-h">Report by report</h2>
        <p className="legend">
          <span data-part="well">Went well</span>
          <span data-part="wrong">Went wrong</span>
        </p>
      </div>
      {data.length ? (
        <div className="plot" ref={box}>
          <svg width={width} height={base * 2} aria-hidden="true">
            <path data-part="well" className="area" d={area(up)} />
            <path data-part="wrong" className="area" d={area(down)} />
            <line x1="0" x2={width} y1={base} y2={base} />
            <path data-part="well" className="thread" d={curve(up)} />
            <path data-part="wrong" className="thread" d={curve(down)} />
            {data.map((d, i) => (
              <g key={d.id}>
                <circle data-part="well" cx={up[i][0]} cy={up[i][1]} r="5.5" />
                <circle data-part="wrong" cx={down[i][0]} cy={down[i][1]} r="5.5" />
              </g>
            ))}
          </svg>
          <ol style={{ gridTemplateColumns: `repeat(${data.length}, 1fr)` }}>
            {data.map((d) => (
              <li key={d.id}>
                <Link to={`/reports?id=${d.id}`} aria-label={`${shortDate(d.day)}: ${d.well} went well, ${d.wrong} went wrong. Open report`}>
                  <span className="tip" aria-hidden="true">
                    {d.well} well, {d.wrong} wrong
                  </span>
                  <span>{shortDate(d.day)}</span>
                </Link>
              </li>
            ))}
          </ol>
        </div>
      ) : (
        <p className="quiet">Once your first report closes, they line up here.</p>
      )}
    </section>
  );
}
