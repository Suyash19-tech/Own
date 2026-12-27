import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Orb } from '../scene/Orb';
import { countdown, daysBetween, longDate, shortDate } from '../lib/dates';
import { actions, isEmpty, isSent, myCircles, notesOf, shareDay, stepsLeft, today, useStore, wins, type Report } from '../lib/store';
import type { Bucket } from '../lib/sort';
import { toast } from '../lib/toast';
import { PickCircles } from './PickCircles';
import { PledgeDialog } from './Pledge';

const R = 49;
const LEN = 2 * Math.PI * R;

const PARTS: [Bucket, string][] = [
  ['well', 'went well'],
  ['wrong', 'went wrong'],
  ['improve', 'to improve'],
];

export function Share({ report }: { report: Report }) {
  const s = useStore();
  const navigate = useNavigate();
  const [chosen, setChosen] = useState<string[]>([]);
  /** what is asked first, held on to because answering changes what is left */
  const [closing, setClosing] = useState<ReturnType<typeof stepsLeft>>(null);
  const now = today();
  const circles = myCircles(s);
  const notes = notesOf(s, report.id);
  const sent = isSent(report);
  const count = (b: Bucket) => notes.filter((n) => n.bucket === b).length;
  const left = Math.max(0, daysBetween(now, report.day));
  const passed = Math.min(1, Math.max(0.02, 1 - left / Math.max(1, daysBetween(report.from, report.day))));
  const picked = chosen.filter((id) => circles.some((c) => c.id === id));
  const earliest = report.from > now ? report.from : now;

  const going = circles.filter((c) => picked.includes(c.id));
  const days = [...new Set(going.map((c) => shareDay(c, earliest)))];
  const when = days.length === 1 ? (days[0] === now ? 'now' : `on ${shortDate(days[0])}`) : '';
  const total = PARTS.reduce((n, [b]) => n + (b === 'well' ? wins(s, report.id) : count(b)), 0);

  const share = () => {
    if (isEmpty(s, report.id)) return toast('Add a note or tick off a to-do first.');
    if (!picked.length) return toast('Pick at least one circle.');
    // The promise is answered, and the next one made, before the report goes out.
    const first = stepsLeft(s);
    if (first) return setClosing(first);
    send();
  };
  const send = () => {
    setClosing(null);
    const opensNow = circles.find((c) => picked.includes(c.id) && shareDay(c, earliest) === now);
    actions.send(report.id, picked);
    setChosen([]);
    if (opensNow) {
      toast(`Your report is open in ${opensNow.name}`);
      navigate(`/circles/${opensNow.id}`);
    }
  };

  return (
    <section className="share" aria-labelledby="share-h">
      <div className="orb-side">
      <div className="orb-wrap">
        <Orb well={wins(s, report.id)} wrong={count('wrong')} improve={count('improve')} />
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r={R} />
          <circle cx="50" cy="50" r={R} strokeDasharray={`${LEN * passed} ${LEN}`} />
        </svg>
      </div>
      {total ? (
        <ul className="orb-key">
          {PARTS.map(([b, label]) => (
            <li key={b} data-orb={b}>
              {b === 'well' ? wins(s, report.id) : count(b)} {label}
            </li>
          ))}
        </ul>
      ) : (
        <p className="orb-key">This is your report. It takes its colours from what you write.</p>
      )}
      </div>

      <div className="share-body">
        <h2 id="share-h">{longDate(report.day)}</h2>
        {!circles.length ? (
          <>
            <p className="share-when">This report closes {countdown(now, report.day)}.
              <br />
              Only you can see it.</p>
            <Link to="/circles?new" className="btn btn-light">
              Make a circle
            </Link>
          </>
        ) : sent ? (
          <>
            <p className="share-when">Sent. They can read it {countdown(now, report.day)}, so keep adding until then.</p>
            <ul className="going">
              {circles
                .filter((c) => report.to[c.id])
                .map((c) => (
                  <li key={c.id}>
                    {c.name} <small>{shortDate(report.to[c.id])}</small>
                  </li>
                ))}
            </ul>
            <button
              className="link"
              onClick={() => {
                setChosen(Object.keys(report.to));
                actions.send(report.id, []);
              }}
            >
              Take it back or change who reads it
            </button>
          </>
        ) : (
          <>
            <p className="share-when">Who should read this report?</p>
            <PickCircles picked={picked} onChange={setChosen} earliest={earliest} now={now} />
            <button className="btn btn-light" onClick={share}>
              Send {when}
            </button>
            {going.length > 0 && when !== 'now' && (
              <p className="share-note">
                {when ? `${going.map((c) => c.name).join(' and ')} can read it ${when}.` : 'Each circle can read it on its own day.'} Until then you can keep adding, or take it back.
              </p>
            )}
          </>
        )}
      </div>
      {closing && <PledgeDialog slot={{ home: report.id, atOnce: false }} start={closing} onClose={() => setClosing(null)} onDone={send} />}
    </section>
  );
}
