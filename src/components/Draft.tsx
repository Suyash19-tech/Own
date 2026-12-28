import { Solved } from './Leetcode';
import { ArrowLeftRight, Check, X } from 'lucide-react';
import { SECTIONS } from '../lib/message';
import { actions, type Note, type Todo } from '../lib/store';
import type { Bucket } from '../lib/sort';
import { toast } from '../lib/toast';

/** The open report as it builds up: notes strung like beads, one thread per part. */
export function Draft({ notes, done, fresh }: { notes: Note[]; done: Todo[]; fresh: string[] }) {
  return (
    <section className="sheet" aria-labelledby="draft-h">
      <h2 id="draft-h">Your report so far</h2>
      <div className="draft">
        {SECTIONS.map((s) => {
          const list = notes.filter((n) => n.bucket === s.id);
          const kept = s.id === 'well' ? done : [];
          const count = list.length + kept.length;
          return (
            <div className="part" key={s.id} data-part={s.id}>
              <h3>
                {s.title} {count > 0 && <span>{count}</span>}
              </h3>
              {count ? (
                <ul>
                  {list.map((n) => (
                    <li key={n.id} data-fresh={fresh.includes(n.id) || undefined}>
                      <p>{n.text}</p>
                      <span className="item-tools">
                        <span className="mover" title="Move to another part">
                          <ArrowLeftRight size={15} aria-hidden="true" />
                          <select aria-label={`Move “${n.text}”`} value={n.bucket} onChange={(e) => actions.moveNote(n.id, e.target.value as Bucket)}>
                            {SECTIONS.map((o) => (
                              <option key={o.id} value={o.id}>
                                {o.title}
                              </option>
                            ))}
                          </select>
                        </span>
                        <button
                          className="icon-btn"
                          aria-label={`Delete “${n.text}”`}
                          title="Delete"
                          onClick={() => {
                            actions.removeNote(n.id);
                            toast('Note deleted', () => actions.restoreNote(n));
                          }}
                        >
                          <X size={16} aria-hidden="true" />
                        </button>
                      </span>
                    </li>
                  ))}
                  {kept.map((t) => (
                    <li key={t.id} data-kept data-fresh>
                      <Check size={12} strokeWidth={3.5} aria-hidden="true" />
                      <p>
                        {t.text} <small>Said it, did it</small>
                      </p>
                      <span className="item-tools">
                        <button className="icon-btn" aria-label={`Not done yet: “${t.text}”`} title="Not done yet" onClick={() => actions.toggleTodo(t.id)}>
                          <X size={16} aria-hidden="true" />
                        </button>
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="quiet">{s.empty}</p>
              )}
            </div>
          );
        })}
      </div>
      <Solved />
    </section>
  );
}
