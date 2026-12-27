import { useState } from 'react';
import { shortDate } from '../lib/dates';
import { actions, today, type Report } from '../lib/store';
import { toast } from '../lib/toast';
import { Dialog } from './Dialog';
import { PickCircles } from './PickCircles';

/** A finished report nobody got. It can still go out, to the circles picked here. */
export function Late({ report }: { report: Report }) {
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const now = today();
  return (
    <div className="banner">
      <p>Your {shortDate(report.day)} report never went out.</p>
      <button className="btn btn-sm" onClick={() => setOpen(true)}>
        Choose circles
      </button>
      {open && (
        <Dialog title={`Send the ${shortDate(report.day)} report`} onClose={() => setOpen(false)}>
          <PickCircles picked={picked} onChange={setPicked} earliest={now} now={now} />
          <p className="help">If a circle has already had its share day since, it opens there right away.</p>
          <div className="dialog-foot">
            <button className="link" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button
              className="btn"
              onClick={() => {
                if (!picked.length) return toast('Pick at least one circle.');
                const opened = Object.values(actions.send(report.id, picked)).some((day) => day <= now);
                toast('Sent', opened ? undefined : () => actions.send(report.id, []));
              }}
            >
              Send
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
