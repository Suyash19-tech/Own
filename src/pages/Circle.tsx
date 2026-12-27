import { useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Avatar } from '../components/Avatar';
import { Members } from '../components/Members';
import { React, Received } from '../components/Reactions';
import { ReportBody } from '../components/ReportBody';
import { Schedule } from '../components/Schedule';
import { addDays, countdown, longDate, shortDate } from '../lib/dates';
import { canSchedule, circleDays, circleReports, ME, myCircles, person, shareDay, today, useStore } from '../lib/store';

export default function Circle() {
  const s = useStore();
  const { id } = useParams();
  const navigate = useNavigate();
  const [back, setBack] = useState(0);
  const [open, setOpen] = useState<'members' | 'schedule' | null>(null);
  const now = today();
  const circle = myCircles(s).find((c) => c.id === id);
  if (!circle) return <Navigate to="/circles" replace />;

  const days = circleDays(s, circle, now);
  const day = days[Math.min(back, days.length - 1)];
  const reports = day ? circleReports(s, circle, day, now) : [];
  const order = [...reports.filter((r) => r.authorId !== ME), ...reports.filter((r) => r.authorId === ME)];
  const missing = day ? circle.members.filter((m) => m.since <= day && !reports.some((r) => r.authorId === m.id)) : [];
  const next = shareDay(circle, days[0] === now ? addDays(now, 1) : now);

  return (
    <>
      <div className="title-row">
        <h1 className="title">
          {circle.name} <span>{day ? `Reports of ${shortDate(day)}` : `First reports open ${countdown(now, next)}`}</span>
        </h1>
        <div className="title-tools">
          {days.length > 1 && (
            <div className="stepper">
              <button className="icon-btn" aria-label="Earlier reports" disabled={back >= days.length - 1} onClick={() => setBack(back + 1)}>
                <ChevronLeft size={20} aria-hidden="true" />
              </button>
              <button className="icon-btn" aria-label="Later reports" disabled={back === 0} onClick={() => setBack(back - 1)}>
                <ChevronRight size={20} aria-hidden="true" />
              </button>
            </div>
          )}
          <button className="btn btn-glass faces" onClick={() => setOpen('members')}>
            {circle.members.slice(0, 4).map((m) => (
              <Avatar key={m.id} person={person(s, m.id)} />
            ))}
            <span>Members</span>
          </button>
        </div>
      </div>

      {day ? (
        <div className="circle">
          {order.map((r) => (
            <article className="sheet" key={r.id}>
              <h2 className="who">
                <Avatar person={person(s, r.authorId)} /> {person(s, r.authorId).name}
              </h2>
              {s.ambitions[r.authorId]?.shared && <p className="quiet towards">Working towards: {s.ambitions[r.authorId].text}</p>}
              <ReportBody report={r} />
              {r.authorId === ME ? <Received reportId={r.id} circleId={circle.id} /> : <React reportId={r.id} circleId={circle.id} />}
            </article>
          ))}
        </div>
      ) : (
        <p className="sheet quiet">Everyone’s report opens here together on share day.</p>
      )}

      <p className="foot">
        {missing.length > 0 && `${missing.map((m) => person(s, m.id).name).join(', ')} didn’t share this time. `}
        Next reports open {longDate(next)}.
        {canSchedule(circle) && (
          <button className="link" onClick={() => setOpen('schedule')}>
            Change
          </button>
        )}
      </p>

      {open === 'members' && <Members circle={circle} onClose={() => setOpen(null)} onLeft={() => navigate('/circles')} />}
      {open === 'schedule' && <Schedule circle={circle} onClose={() => setOpen(null)} />}
    </>
  );
}
