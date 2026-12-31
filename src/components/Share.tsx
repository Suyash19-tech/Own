import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Orb } from '../scene/Orb';
import { countdown, daysBetween, longDate, shortDate } from '../lib/dates';
import { actions, isEmpty, isSent, myCircles, shareDay, stepsLeft, today, useStore, wins, writtenIn, type Report } from '../lib/store';
import type { Bucket } from '../lib/sort';
import { useCanTidy } from '../lib/tidy';
import { toast } from '../lib/toast';
import { Dialog } from './Dialog';
import { PickCircles } from './PickCircles';
import { PledgeDialog } from './Pledge';
import { TidyDialog } from './Tidy';

const R = 49;
const LEN = 2 * Math.PI * R;

export function Share({ report }: { report: Report }) {
  const s = useStore();
  const navigate = useNavigate();
  const [picking, setPicking] = useState(false);
  const [chosen, setChosen] = useState<string[]>([]);
  /** what is asked first, held on to because answering changes what is left */
  const [closing, setClosing] = useState<ReturnType<typeof stepsLeft>>(null);
  const canTidy = useCanTidy(report);
  const [tidying, setTidying] = useState(false);
  const now = today();
  const circles = myCircles(s);
  const notes = writtenIn(s, report.id);
  const sent = isSent(report);
  const count = (b: Bucket) => notes.filter((n) => n.bucket === b).length;
  const left = Math.max(0, daysBetween(now, report.day));
  const passed = Math.min(1, Math.max(0.02, 1 - left / Math.max(1, daysBetween(report.from, report.day))));
  const picked = chosen.filter((id) => circles.some((c) => c.id === id));
  const earliest = report.from > now ? report.from : now;

  const going = circles.filter((c) => picked.includes(c.id));
  const days = [...new Set(going.map((c) => shareDay(c, earliest)))];
  const when = days.length === 1 ? (days[0] === now ? 'now' : `on ${shortDate(days[0])}`) : '';

  const pick = () => {
    if (isEmpty(s, report.id)) return toast('Add a note or tick off a to-do first.');
    setChosen(Object.keys(report.to));
    setPicking(true);
  };
  const share = () => {
    setPicking(false);
    if (!picked.length) {
      actions.send(report.id, []);
      return toast('Taken back. Only you can see it.');
    }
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
      <div className="orb-wrap">
        <Orb well={wins(s, report.id)} wrong={count('wrong')} improve={count('improve')} />
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r={R} />
          <circle cx="50" cy="50" r={R} strokeDasharray={`${LEN * passed} ${LEN}`} />
        </svg>
      </div>

      <div className="share-body">
        <h2 id="share-h">{sent ? 'Sent' : `${circles.length ? 'Share day' : 'Closes'} ${countdown(now, report.day)}`}</h2>
        <p className="share-when">
          {sent
            ? `Opens in ${circles.filter((c) => report.to[c.id]).map((c) => `${c.name} on ${shortDate(report.to[c.id])}`).join(', ')}. You can keep adding until then.`
            : circles.length
              ? longDate(report.day)
              : 'Only you can see this report.'}
        </p>
        {!circles.length ? (
          <Link to="/circles?new" className="btn btn-light">
            Make a circle
          </Link>
        ) : sent ? (
          <button className="link" onClick={pick}>
            Change who reads it
          </button>
        ) : (
          <button className="btn btn-light" onClick={pick}>
            Send report
          </button>
        )}
      </div>
      {picking && (
        <Dialog title="Who should read this report?" onClose={() => setPicking(false)}>
          <PickCircles picked={picked} onChange={setChosen} earliest={earliest} now={now} />
          <p className="help">
            {going.length > 0 && when !== 'now'
              ? `${when ? `It opens ${when}.` : 'It opens in each circle on its own day.'} Until then you can keep adding, or take it back.`
              : when === 'now'
                ? 'It opens right away.'
                : 'Pick one or more circles.'}
          </p>
          {canTidy && (
            <p className="help">
              Some of your notes may belong together.{' '}
              <button
                className="link"
                onClick={() => {
                  setPicking(false);
                  setTidying(true);
                }}
              >
                Tidy up first
              </button>
            </p>
          )}
          <div className="dialog-foot">
            <button className="link" onClick={() => setPicking(false)}>
              Cancel
            </button>
            <button className="btn" disabled={!picked.length && !sent} onClick={share}>
              {!sent ? `Send ${when}` : picked.length ? 'Save' : 'Take it back'}
            </button>
          </div>
        </Dialog>
      )}
      {tidying && (
        <TidyDialog
          report={report}
          onClose={() => {
            setTidying(false);
            setPicking(true);
          }}
        />
      )}
      {closing && <PledgeDialog slot={{ home: report.id, atOnce: false }} start={closing} onClose={() => setClosing(null)} onDone={send} />}
    </section>
  );
}
