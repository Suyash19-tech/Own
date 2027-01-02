import { Copy } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { Late } from '../components/Late';
import { ReportBody } from '../components/ReportBody';
import { Received } from '../components/Reactions';
import { Trend } from '../components/Trend';
import { countdown, longDate, shortDate } from '../lib/dates';
import { asMessage } from '../lib/message';
import { answerIn, doneShown, notesOf, openReport, pastReports, pledgeOf, solvedIn, today, unsentReports, useStore, wins, writtenIn, type Report } from '../lib/store';
import { toast } from '../lib/toast';

/** Every report, the one being written first. */
export default function Reports() {
  const s = useStore();
  const [params, setParams] = useSearchParams();
  const open = openReport(s);
  const past = pastReports(s);
  const all = [open, ...past];
  const report = all.find((r) => r.id === params.get('id')) ?? past[0] ?? open;
  const circles = (r: Report) => s.circles.filter((c) => r.to[c.id]).map((c) => `${c.name}, ${shortDate(r.to[c.id])}`);
  const readBy = circles(report);
  const writing = report === open;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(asMessage(report, notesOf(s, report.id), doneShown(s, report.id), answerIn(s, report.id), pledgeOf(s, report.id), solvedIn(s, report.id)));
      toast('Copied as a message');
    } catch {
      toast('The browser blocked copying. Allow clipboard access and try again.');
    }
  };

  return (
    <>
      <h1 className="title">
        Reports <span>{past.length ? `${past.length} finished, one being written` : 'your first is being written'}</span>
      </h1>
      {/* One report is not a line yet. */}
      {past.length > 1 && <Trend reports={past} current={report.id} />}
      <div className="split">
        <nav className="days" aria-label="Reports">
          {all.map((r) => (
            <button key={r.id} aria-current={r === report || undefined} onClick={() => setParams({ id: r.id }, { replace: true })}>
              <b>{shortDate(r.day)}</b>
              <span>{r === open ? 'Being written' : `${wins(s, r.id)} well, ${writtenIn(s, r.id).filter((n) => n.bucket === 'wrong').length} wrong`}</span>
            </button>
          ))}
        </nav>
        <article className="sheet" key={report.id}>
          {unsentReports(s).includes(report) && <Late report={report} />}
          <div className="sheet-head">
            <h2>{longDate(report.day)}</h2>
            {writing ? (
              <Link to="/" state={{ write: true }} className="btn btn-sm">
                Keep writing
              </Link>
            ) : (
              <button className="chip" onClick={copy}>
                <Copy size={15} aria-hidden="true" /> Copy
              </button>
            )}
          </div>
          <p className="quiet">
            {writing
              ? `Closes ${countdown(today(), report.day)}. ${readBy.length ? `Sent to ${readBy.join('; ')}` : 'Only you can see it so far'}`
              : readBy.length
                ? `Opened in ${readBy.join('; ')}`
                : 'Only you can see this one'}
          </p>
          <ReportBody report={report} />
          {!writing && readBy.length > 0 && <Received reportId={report.id} />}
        </article>
      </div>
    </>
  );
}
