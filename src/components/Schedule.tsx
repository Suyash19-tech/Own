import { useState } from 'react';
import { addDays, longDate } from '../lib/dates';
import { actions, isAdmin, shareDay, today, useStore, type Circle } from '../lib/store';
import { toast } from '../lib/toast';
import { Dialog } from './Dialog';
import { Gap } from './Gap';

export function Schedule({ circle, onClose }: { circle: Circle; onClose: () => void }) {
  const s = useStore();
  const now = today();
  // Once today's reports are open, the next day can only be a later one.
  const opened = s.reports.some((r) => r.to[circle.id] === now);
  const first = opened ? addDays(now, 1) : now;
  const [day, setDay] = useState(shareDay(circle, first));
  const [every, setEvery] = useState(String(circle.every));
  const [editors, setEditors] = useState(circle.editors);

  return (
    <Dialog title={`When does ${circle.name} share?`} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          actions.setSchedule(circle.id, day, Number(every), editors);
          toast(`Next reports open ${longDate(day)}, then every ${every} days`);
          onClose();
        }}
      >
        <label className="field">
          Next share day
          <input type="date" required value={day} min={first} onChange={(e) => setDay(e.target.value)} />
        </label>
        <Gap value={every} onChange={setEvery} />
        {isAdmin(circle) && (
          <fieldset>
            <legend>Who can change this</legend>
            <div className="choices">
              <button type="button" className="chip" aria-pressed={editors === 'admins'} onClick={() => setEditors('admins')}>
                Only admins
              </button>
              <button type="button" className="chip" aria-pressed={editors === 'anyone'} onClick={() => setEditors('anyone')}>
                Anyone in the circle
              </button>
            </div>
          </fieldset>
        )}
        <div className="dialog-foot">
          <button type="button" className="link" onClick={onClose}>
            Cancel
          </button>
          <button className="btn">Save</button>
        </div>
      </form>
    </Dialog>
  );
}
