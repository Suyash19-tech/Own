import { AddTodo, TodoRow } from '../components/TodoRow';
import { shortDate } from '../lib/dates';
import { doneIn, ME, openReport, useStore } from '../lib/store';

/** Say it, do it, tick it: what is ticked here is written into the open report. */
export default function Todo() {
  const s = useStore();
  const report = openReport(s);
  const open = s.todos.filter((t) => !t.doneIn);
  const done = doneIn(s, report.id);
  const before = s.reports
    .filter((r) => r.authorId === ME && r.id !== report.id)
    .map((r) => ({ id: r.id, day: r.day, list: doneIn(s, r.id) }))
    .filter((r) => r.list.length)
    .reverse();

  return (
    <>
      <h1 className="title">
        To do <span>{open.length ? `${open.length} to go` : done.length ? 'All done' : 'Say it here first'}</span>
      </h1>

      <section className="sheet narrow" aria-label="To-dos">
        <AddTodo placeholder="What will you get done?" />
        <ul className="todos">
          {[...open, ...done].map((t) => (
            <TodoRow key={t.id} todo={t} dated={!t.doneIn} />
          ))}
        </ul>
        <p className="help">
          {done.length ? `What you ticked is in your ${shortDate(report.day)} report.` : 'Tick something off and it goes into your report by itself.'}
        </p>
        {before.length > 0 && (
          <details className="more past">
            <summary>Done before</summary>
            <dl>
              {before.map((r) => (
                <div key={r.id}>
                  <dt>{shortDate(r.day)}</dt>
                  <dd>
                    {r.list.map((t) => (
                      <span key={t.id}>{t.text}</span>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          </details>
        )}
      </section>
    </>
  );
}
