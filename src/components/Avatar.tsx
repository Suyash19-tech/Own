import type { Person } from '../lib/store';

export function Avatar({ person }: { person: Person }) {
  return (
    <span className="avatar" style={{ background: person.color }} aria-hidden="true">
      {person.name[0]}
    </span>
  );
}
