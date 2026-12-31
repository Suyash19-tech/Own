import { Check } from 'lucide-react';
import { KEPT, SECTIONS } from '../lib/message';
import { answerIn, doneShown, isEmpty, notesOf, pledgeOf, solvedIn, useStore, type Report } from '../lib/store';

/** A finished report, read-only. */
export function ReportBody({ report }: { report: Report }) {
  const s = useStore();
  const notes = notesOf(s, report.id);
  const done = doneShown(s, report.id);
  const answered = answerIn(s, report.id);
  const next = pledgeOf(s, report.id);
  const solved = solvedIn(s, report.id);
  return (
    <div className="report">
      {answered?.answer && (
        <div className="word">
          <p className="quiet">The promise was</p>
          <p className="big">{answered.text}</p>
          <p>
            <b data-kept={answered.answer.kept}>{KEPT[answered.answer.kept]}</b> {answered.answer.why}
          </p>
        </div>
      )}
      {isEmpty(s, report.id) && <p className="quiet">Nothing written this time.</p>}
      {SECTIONS.map((part) => {
        const list = notes.filter((n) => n.bucket === part.id);
        const kept = part.id === 'well' ? done : [];
        if (!list.length && !kept.length) return null;
        return (
          <div className="part" key={part.id} data-part={part.id}>
            <h3>{part.title}</h3>
            <ul>
              {list.map((n) => (
                <li key={n.id}>{n.text}</li>
              ))}
              {kept.map((t) => (
                <li key={t.id} data-kept>
                  <Check size={12} strokeWidth={3.5} aria-hidden="true" />
                  {t.text} <small>Said it, did it</small>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
      {solved.length > 0 && (
        <div className="part">
          <h3>LeetCode: {solved.length} solved</h3>
          <ul>
            {solved.map((x) => (
              <li key={x.slug}>{x.title}</li>
            ))}
          </ul>
        </div>
      )}
      {next && (
        <div className="next-word">
          <p className="quiet">Promise for next time</p>
          <p>{next.text}</p>
        </div>
      )}
    </div>
  );
}
