import { useState } from 'react';
import { shortDate } from '../lib/dates';
import { CLOSER } from '../lib/message';
import { actions, ME, myCircles, pastReports, useStore } from '../lib/store';
import { toast } from '../lib/toast';
import { Dialog } from './Dialog';

/** The one thing all the promises are for. It stands above the agents, who keep it in mind. */
export function Ambition() {
  const s = useStore();
  const [open, setOpen] = useState(false);
  if (s.noAmbition) return null;
  const mine = s.ambitions[ME];
  const trail = pastReports(s)
    .filter((r) => s.closer[r.id])
    .slice(0, 8)
    .reverse();
  return (
    <section className="ambition" aria-label="Your ambition">
      <div>
        <p className="tray-label">{mine ? 'Working towards' : 'Before the week, the bigger thing'}</p>
        <p className="big">{mine ? mine.text : 'What do you really want to change?'}</p>
      </div>
      {trail.length > 0 && (
        <ul className="trail" aria-label="Did each report bring you closer?">
          {trail.map((r) => (
            <li key={r.id} data-kept={s.closer[r.id]} title={`${shortDate(r.day)}: ${CLOSER[s.closer[r.id]]}`}>
              <span className="sr-only">
                {shortDate(r.day)}: {CLOSER[s.closer[r.id]]}
              </span>
            </li>
          ))}
        </ul>
      )}
      <button className="btn btn-glass btn-sm" onClick={() => setOpen(true)}>
        {mine ? 'Change' : 'Write it down'}
      </button>
      {open && <Edit onClose={() => setOpen(false)} />}
    </section>
  );
}

function Edit({ onClose }: { onClose: () => void }) {
  const s = useStore();
  const mine = s.ambitions[ME];
  const [text, setText] = useState(mine?.text ?? '');
  const [shared, setShared] = useState(mine?.shared ?? false);
  const [error, setError] = useState('');
  return (
    <Dialog title="What are you working towards?" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim()) return setError('Write it in a few words first.');
          actions.setAmbition(text, shared);
          toast('Saved');
          onClose();
        }}
      >
        <p className="lead">Something that takes months, not a week. Your promises are the steps, and the AI keeps it in mind.</p>
        <label className="field">
          Your ambition
          <input
            maxLength={160}
            value={text}
            placeholder="Become an AI engineer"
            onChange={(e) => {
              setText(e.target.value);
              setError('');
            }}
          />
        </label>
        {myCircles(s).length > 0 && (
          <fieldset>
            <legend>Who can see it</legend>
            <div className="choices">
              <button type="button" className="chip" aria-pressed={!shared} onClick={() => setShared(false)}>
                Only me
              </button>
              <button type="button" className="chip" aria-pressed={shared} onClick={() => setShared(true)}>
                My circles too
              </button>
            </div>
          </fieldset>
        )}
        <p className="help" data-error="" aria-live="polite">
          {error}
        </p>
        <div className="dialog-foot">
          {mine && (
            <button
              type="button"
              className="link"
              onClick={() => {
                actions.setAmbition('', false);
                toast('Removed', () => actions.setAmbition(mine.text, mine.shared));
                onClose();
              }}
            >
              Remove
            </button>
          )}
          <button className="btn">Save</button>
        </div>
      </form>
    </Dialog>
  );
}
