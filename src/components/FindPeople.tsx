import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { findPeople, type Person } from '../lib/store';
import { Avatar } from './Avatar';

interface Props {
  /** what to show instead of the button for people already dealt with */
  status: (id: string) => string | undefined;
  action: string;
  onPick: (id: string) => void;
}

/** Finds registered people by their ID or name. */
export function FindPeople({ status, action, onPick }: Props) {
  const [text, setText] = useState('');
  const q = text.trim().replace(/^@/, '');
  const typed = q.length >= 2;
  /** the answer, and the words it belongs to */
  const [answer, setAnswer] = useState<{ q: string; people: Person[]; failed?: boolean }>({ q: '', people: [] });
  useEffect(() => {
    if (!typed) return;
    let stale = false;
    const t = setTimeout(async () => {
      const next = await findPeople(q).then((people) => ({ q, people }), () => ({ q, people: [], failed: true }));
      if (!stale) setAnswer(next);
    }, 200);
    return () => {
      stale = true;
      clearTimeout(t);
    };
  }, [q, typed]);
  const found = typed ? answer.people : [];
  return (
    <div className="find">
      <label className="find-box">
        <Search size={18} aria-hidden="true" />
        <input
          type="search"
          aria-label="Find people by ID or name"
          placeholder="Find by @ID or name"
          autoCapitalize="none"
          spellCheck={false}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
        />
      </label>
      <div aria-live="polite">
        {typed && answer.q === q && !found.length && <p className="quiet">{answer.failed ? 'Could not search. Check your connection.' : 'Nobody with that ID or name.'}</p>}
        {found.length > 0 && (
          <ul className="roster">
            {found.map((p) => (
              <li key={p.id}>
                <Avatar person={p} />
                <p>
                  {p.name} <small>@{p.handle}</small>
                </p>
                {status(p.id) ? (
                  <span className="quiet">{status(p.id)}</span>
                ) : (
                  <button type="button" className="chip" aria-label={`${action} ${p.name}`} onClick={() => onPick(p.id)}>
                    {action}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
