import { Copy } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { Ambition } from '../components/Ambition';
import { Coach } from '../components/Coach';
import { Late } from '../components/Late';
import { ReportBody } from '../components/ReportBody';
import { Received } from '../components/Reactions';
import { Trend } from '../components/Trend';
import { longDate, shortDate } from '../lib/dates';
import { asMessage } from '../lib/message';
import { answerIn, doneShown, notesOf, pastReports, pledgeOf, solvedIn, unsentReports, useStore, wins, writtenIn } from '../lib/store';
import { toast } from '../lib/toast';

/** Looking back: how it is going overall, and every finished report. */
export default function Reports() {
  const s = useStore();
  const [params, setParams] = useSearchParams();
  const reports = pastReports(s);
  const report = reports.find((r) => r.id === params.get('id')) ?? reports[0];
  const past = params.has('id');
  const seenBy = report ? s.circles.filter((c) => report.to[c.id]).map((c) => `${c.name}, ${shortDate(report.to[c.id])}`) : [];

  const copy = async () => {
    if (!report) return;
    try {
      await navigator.clipboard.writeText(asMessage(report, notesOf(s, report.id), doneShown(s, report.id), answerIn(s, report.id), pledgeOf(s, report.id), solvedIn(s, report.id)));
      toast('Copied as a message');
    } catch {
      toast('The browser blocked copying. Allow clipboard access and try again.');
    }
  };

  return (
    <>
      <div className="title-row">
        <h1 className="title">
          Progress <span>{reports.length === 1 ? '1 report so far' : `${reports.length} reports so far`}</span>
        </h1>
        {report && (
          <div className="title-tools tabs">
            <button aria-pressed={!past} onClick={() => setParams({})}>
              Overview
            </button>
            <button aria-pressed={past} onClick={() => setParams({ id: report.id })}>
              Past reports
            </button>
          </div>
        )}
      </div>
      {!past || !report ? (
        <>
          <Ambition />
          <Trend reports={reports} />
          <Coach />
        </>
      ) : (
        <div className="split">
          <nav className="days" aria-label="Reports">
            {reports.map((r) => {
              const notes = writtenIn(s, r.id);
              return (
                <button key={r.id} aria-current={r === report || undefined} onClick={() => setParams({ id: r.id }, { replace: true })}>
                  <b>{shortDate(r.day)}</b>
                  <span>
                    {wins(s, r.id)} well, {notes.filter((n) => n.bucket === 'wrong').length} wrong
                  </span>
                </button>
              );
            })}
          </nav>
          <article className="sheet">
            {unsentReports(s).includes(report) && <Late key={report.id} report={report} />}
            <div className="sheet-head">
              <h2>{longDate(report.day)}</h2>
              <button className="chip" onClick={copy}>
                <Copy size={15} aria-hidden="true" /> Copy
              </button>
            </div>
            <p className="quiet">{seenBy.length ? `Opened in ${seenBy.join('; ')}` : 'Only you can see this one'}</p>
            <ReportBody report={report} />
            {seenBy.length > 0 && <Received reportId={report.id} />}
          </article>
        </div>
      )}
    </>
  );
}
