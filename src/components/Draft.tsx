import { Solved } from './Leetcode';
import { useState } from 'react';
import { ArrowLeftRight, Check, Undo2, X } from 'lucide-react';
import { SECTIONS } from '../lib/message';
import { actions, madeOf, useStore, type Note, type Report, type Todo } from '../lib/store';
import type { Bucket } from '../lib/sort';
import { useCanTidy } from '../lib/tidy';
import { toast } from '../lib/toast';
import { TidyDialog } from './Tidy';

/** The open report as it builds up: notes strung like beads, one thread per part. */
export function Draft({ report, notes, done, fresh }: { report: Report; notes: Note[]; done: Todo[]; fresh: string[] }) {
  const s = useStore();
  const canTidy = useCanTidy(report);
  const [tidying, setTidying] = useState(false);
  const behind = (id: string) => {
    const { notes, todos } = madeOf(s, id);
    return [...notes, ...todos];
  };
  return (
    <section className="sheet" aria-labelledby="draft-h">
      <div className="sheet-head">
        <h2 id="draft-h">Your report so far</h2>
        {canTidy && (
          <button className="chip" onClick={() => setTidying(true)}>
            Tidy up
          </button>
        )}
      </div>
      {tidying && <TidyDialog report={report} onClose={() => setTidying(false)} />}
      <div className="draft">
        {SECTIONS.map((part) => {
          const list = notes.filter((n) => n.bucket === part.id);
          const kept = part.id === 'well' ? done : [];
          const count = list.length + kept.length;
          return (
            <div className="part" key={part.id} data-part={part.id}>
              <h3>
                {part.title} {count > 0 && <span>{count}</span>}
              </h3>
              {count ? (
                <ul>
                  {list.map((n) => {
                    const from = behind(n.id);
                    return (
                      <li key={n.id} data-fresh={fresh.includes(n.id) || undefined}>
                        <p>
                          {n.text} {from.length > 0 && <small title={from.map((x) => x.text).join('\n')}>Tidied from {from.length === 1 ? 'your note' : `${from.length} notes`}</small>}
                        </p>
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
                          {from.length > 0 ? (
                            <button className="icon-btn" aria-label={`Back to your own notes: “${n.text}”`} title="Back to your own notes" onClick={() => actions.untidy([n.id])}>
                              <Undo2 size={16} aria-hidden="true" />
                            </button>
                          ) : (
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
                          )}
                        </span>
                      </li>
                    );
                  })}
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
                <p className="quiet">{part.empty}</p>
              )}
            </div>
          );
        })}
      </div>
      <Solved />
    </section>
  );
}
