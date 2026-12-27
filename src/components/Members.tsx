import { useState } from 'react';
import { actions, isAdmin, ME, member, person, useStore, type Circle } from '../lib/store';
import { usePhase } from '../lib/session';
import { toast } from '../lib/toast';
import { Avatar } from './Avatar';
import { Dialog } from './Dialog';
import { FindPeople } from './FindPeople';
import { InviteLink } from './InviteLink';

export function Members({ circle, onClose, onLeft }: { circle: Circle; onClose: () => void; onLeft: () => void }) {
  const s = useStore();
  const admin = isAdmin(circle);
  const [name, setName] = useState(circle.name);
  const [leaving, setLeaving] = useState(false);
  const [asking, setAsking] = useState('');
  const signedIn = usePhase() === 'ready';
  const alone = circle.members.length === 1;

  return (
    <Dialog title={circle.name} onClose={onClose}>
      {admin && (
        <form
          className="field"
          onSubmit={(e) => {
            e.preventDefault();
            actions.rename(circle.id, name);
            toast('Name saved');
          }}
        >
          <label htmlFor="circle-name">Name</label>
          <div className="with-btn">
            <input id="circle-name" required maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
            {name.trim() !== circle.name && <button className="chip">Save</button>}
          </div>
        </form>
      )}

      <fieldset>
        <legend>{circle.members.length === 1 ? '1 person' : `${circle.members.length} people`}</legend>
        <ul className="roster">
          {circle.members.map((m) => {
            const p = person(s, m.id);
            return (
              <li key={m.id}>
                <Avatar person={p} />
                <p>
                  {p.name} <small>@{p.handle}</small>
                </p>
                {m.role === 'admin' && <span className="quiet">Admin</span>}
                {admin && m.id === asking && (
                  <span className="row-tools" role="group" aria-label={`Remove ${p.name}?`}>
                    <button className="chip" autoFocus onClick={() => setAsking('')}>
                      Keep
                    </button>
                    <button
                      className="chip danger"
                      onClick={() => {
                        actions.remove(circle.id, m.id);
                        setAsking('');
                        toast(`${p.name} was removed, along with their reports here`);
                      }}
                    >
                      Yes, remove
                    </button>
                  </span>
                )}
                {admin && m.id !== ME && m.id !== asking && (
                  <span className="row-tools">
                    <button className="chip" onClick={() => actions.setRole(circle.id, m.id, m.role === 'admin' ? 'member' : 'admin')}>
                      {m.role === 'admin' ? 'Remove as admin' : 'Make admin'}
                    </button>
                    <button
                      className="chip danger"
                      aria-label={`Remove ${p.name}`}
                      onClick={() => setAsking(m.id)}
                    >
                      Remove
                    </button>
                  </span>
                )}
              </li>
            );
          })}
          {circle.invited.map((id) => {
            const p = person(s, id);
            return (
              <li key={id} data-waiting>
                <Avatar person={p} />
                <p>
                  {p.name} <small>@{p.handle}</small>
                </p>
                <span className="quiet">Invited</span>
                {admin && (
                  <button className="chip" aria-label={`Cancel the invite to ${p.name}`} onClick={() => actions.uninvite(circle.id, id)}>
                    Cancel
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </fieldset>

      {admin && (
        <fieldset>
          <legend>Add people</legend>
          <FindPeople
            action="Invite"
            status={(id) => (member(circle, id) ? 'In the circle' : circle.invited.includes(id) ? 'Invited' : undefined)}
            onPick={(id) => {
              actions.invite(circle.id, id);
              toast(`${person(s, id).name} is invited. They join once they say yes.`);
            }}
          />
          {signedIn && <InviteLink circleId={circle.id} />}
        </fieldset>
      )}

      <div className="dialog-foot" data-ask={leaving || undefined}>
        {leaving ? (
          <>
            <p>{alone ? 'You are the only one here, so the circle goes too.' : 'Your reports leave this circle with you.'}</p>
            <button className="link" onClick={() => setLeaving(false)}>
              Stay
            </button>
            <button
              className="btn btn-danger"
              onClick={() => {
                actions.leave(circle.id);
                toast(alone ? `${circle.name} is gone` : `You left ${circle.name}`);
                onLeft();
              }}
            >
              {alone ? 'Delete circle' : 'Leave'}
            </button>
          </>
        ) : (
          <>
            <button className="link danger" onClick={() => setLeaving(true)}>
              {alone ? 'Delete circle' : 'Leave circle'}
            </button>
            <button className="btn" onClick={onClose}>
              Done
            </button>
          </>
        )}
      </div>
    </Dialog>
  );
}
