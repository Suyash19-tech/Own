import { ArrowRight } from 'lucide-react';
import { Mark } from './Mark';

export function Entry({ film, onEnter, onReplay }: { film: boolean; onEnter: () => void; onReplay: () => void }) {
  return (
    <main className="entry">
      <div className="wordmark">
        <Mark /> Own
      </div>
      <div className="entry-copy">
        <h1>
          <span className="rise">An honest look back,</span>
          <span className="rise soft">together.</span>
        </h1>
        <div className="entry-side">
          <p className="rise">What went well, what went wrong, what to improve. Write it as it happens, then share it with your people on one set day.</p>
          <div className="entry-actions">
            <button className="btn btn-lg" onClick={onEnter}>
              Enter your arena <ArrowRight size={18} aria-hidden="true" />
            </button>
            {!film && (
              <button className="link replay" onClick={onReplay}>
                Replay
              </button>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
