import { Flame, Handshake, Heart, Mountain, Scale } from 'lucide-react';
import { actions, answerIn, ME, person, useStore, type Reaction } from '../lib/store';

const REACTIONS = [
  { id: 'strong', label: 'Strong work', Icon: Flame },
  { id: 'proud', label: 'Proud of you', Icon: Heart },
  { id: 'push', label: 'Keep pushing', Icon: Mountain },
  { id: 'same', label: 'Been there', Icon: Handshake },
  { id: 'honest', label: 'Respect the honesty', Icon: Scale },
] satisfies { id: Reaction; label: string; Icon: typeof Flame }[];

/** What friends can send. A few reactions and no text box, on purpose. */
export function React({ reportId, circleId }: { reportId: string; circleId: string }) {
  const s = useStore();
  const key = `${reportId}@${circleId}`;
  const got = s.reactions[key] ?? {};
  return (
    <div className="reactions" role="group" aria-label="React">
      {REACTIONS.filter((r) => r.id !== 'honest' || answerIn(s, reportId)).map(({ id, label, Icon }) => {
        const who = got[id] ?? [];
        return (
          <button
            key={id}
            className="chip"
            aria-pressed={who.includes(ME)}
            title={who.map((w) => person(s, w).name).join(', ') || undefined}
            onClick={() => actions.react(key, id)}
          >
            <Icon size={16} aria-hidden="true" /> {label}
            {who.length > 0 && <b>{who.length}</b>}
          </button>
        );
      })}
    </div>
  );
}

/** What my report received, from one circle or from all of them. */
export function Received({ reportId, circleId }: { reportId: string; circleId?: string }) {
  const s = useStore();
  const sets = Object.entries(s.reactions).filter(([k]) => (circleId ? k === `${reportId}@${circleId}` : k.startsWith(`${reportId}@`)));
  const list = REACTIONS.map((r) => ({ ...r, who: [...new Set(sets.flatMap(([, got]) => got[r.id] ?? []))] })).filter((r) => r.who.length);
  if (!list.length) return <p className="quiet">No reactions yet.</p>;
  return (
    <ul className="received">
      {list.map(({ id, label, Icon, who }) => (
        <li key={id}>
          <Icon size={17} aria-hidden="true" /> {label} <span>{who.map((w) => person(s, w).name).join(', ')}</span>
        </li>
      ))}
    </ul>
  );
}
