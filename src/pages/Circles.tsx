import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { Avatar } from '../components/Avatar';
import { NewCircle } from '../components/NewCircle';
import { countdown, shortDate } from '../lib/dates';
import { actions, circleDays, ME, myCircles, myInvites, person, readyCount, shareDay, today, useStore } from '../lib/store';
import { usePhase } from '../lib/session';
import { toast } from '../lib/toast';

export default function Circles() {
  const s = useStore();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const now = today();
  const circles = myCircles(s);
  const invites = myInvites(s);
  const me = person(s, ME);
  const signedIn = usePhase() === 'ready';

  return (
    <>
      <div className="title-row">
        <h1 className="title">
          Circles <span>You are @{me.handle}</span>
        </h1>
        <div className="title-tools">
          <button className="btn btn-light" onClick={() => setParams({ new: '' })}>
            <Plus size={18} aria-hidden="true" /> New circle
          </button>
        </div>
      </div>

      {invites.map((c) => (
        <div className="banner" key={c.id}>
          <p>
            {person(s, c.members.find((m) => m.role === 'admin')!.id).name} invited you to {c.name}.
          </p>
          <div className="row-tools">
            <button className="link" onClick={() => actions.answer(c.id, false)}>
              No thanks
            </button>
            <button
              className="btn btn-sm"
              onClick={() => {
                actions.answer(c.id, true);
                toast(`You joined ${c.name}`);
              }}
            >
              Join
            </button>
          </div>
        </div>
      ))}

      {circles.length ? (
        <ul className="circles">
          {circles.map((c) => {
            const next = shareDay(c, now);
            const last = circleDays(s, c, now)[0];
            return (
              <li key={c.id}>
                <Link to={`/circles/${c.id}`} className="sheet">
                  <h2>{c.name}</h2>
                  <span className="faces">
                    {c.members.slice(0, 5).map((m) => (
                      <Avatar key={m.id} person={person(s, m.id)} />
                    ))}
                    {c.members.length > 5 && <b>+{c.members.length - 5}</b>}
                  </span>
                  <p>
                    Opens {countdown(now, next)}
                    <small>
                      {readyCount(s, c, next)} of {c.members.length} sent{last ? `. Last shared ${shortDate(last)}` : ''}
                    </small>
                  </p>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="sheet quiet">A circle is a few people who read each other’s reports on the same day. Make one, or wait for an invite.</p>
      )}

      {!signedIn && <p className="foot">{s.sample ? 'These people are examples. ' : ''}Sign in to find and invite real people.</p>}

      {params.has('new') && <NewCircle onClose={() => setParams({}, { replace: true })} onMade={(id) => navigate(`/circles/${id}`, { replace: true })} />}
    </>
  );
}
