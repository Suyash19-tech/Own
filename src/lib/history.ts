import { shortDate } from './dates.ts';
import { answerIn, doneIn, ME, writtenIn, type State } from './store.ts';

/** The promise answered in a report. */
function promised(s: State, reportId: string) {
  const p = answerIn(s, reportId);
  return p && { text: p.text, kept: p.answer!.kept, why: p.answer!.why };
}

/** My last few reports, as the agents read them. */
export function history(s: State) {
  const reports = s.reports
    .filter((r) => r.authorId === ME)
    .slice(-7)
    .map((r) => {
      const notes = writtenIn(s, r.id);
      const of = (b: string) => notes.filter((n) => n.bucket === b).map((n) => n.text);
      return {
        day: shortDate(r.day),
        well: of('well'),
        wrong: of('wrong'),
        improve: of('improve'),
        done: doneIn(s, r.id).map((t) => t.text),
        promise: promised(s, r.id),
        closer: s.closer[r.id],
      };
    })
    .filter((r) => r.well.length || r.wrong.length || r.improve.length || r.done.length || r.promise);
  // The free limit counts every word, so the oldest reports go first when there is a lot.
  while (reports.length > 1 && JSON.stringify(reports).length > 7_000) reports.shift();
  return reports;
}
