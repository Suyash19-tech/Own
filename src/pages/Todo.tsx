import { AddTodo, TodoRow } from '../components/TodoRow';
import { countdown, shortDate } from '../lib/dates';
import { doneIn, ME, openReport, today, useStore } from '../lib/store';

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

      <div className="pair even">
        <section className="sheet" aria-labelledby="open-h">
          <h2 id="open-h">I said I’ll do</h2>
          <ul className="todos">
            {open.map((t) => (
              <TodoRow key={t.id} todo={t} dated />
            ))}
          </ul>
          <AddTodo placeholder="What will you get done?" />
        </section>

        <section className="sheet" aria-labelledby="done-h">
          <h2 id="done-h">And I did it</h2>
          {done.length ? (
            <ul className="todos">
              {done.map((t) => (
                <TodoRow key={t.id} todo={t} dated />
              ))}
            </ul>
          ) : (
            <p className="quiet">Tick something off and it goes into your report by itself.</p>
          )}
          {done.length > 0 && (
            <p className="help">
              In your {shortDate(report.day)} report, which closes {countdown(today(), report.day)}.
            </p>
          )}
        </section>
      </div>

      {before.length > 0 && (
        <section className="sheet past" aria-labelledby="past-h">
          <h2 id="past-h">Done before</h2>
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
        </section>
      )}
    </>
  );
}
