import { Check } from 'lucide-react';
import { countdown, shortDate } from '../lib/dates';
import { myCircles, readyCount, shareDay, useStore } from '../lib/store';

interface Props {
  picked: string[];
  onChange: (ids: string[]) => void;
  /** the first day this report could open */
  earliest: string;
  now: string;
}

/** Nothing is ticked beforehand: each report goes only where it is sent. */
export function PickCircles({ picked, onChange, earliest, now }: Props) {
  const s = useStore();
  return (
    <ul className="pick">
      {myCircles(s).map((c) => {
        const day = shareDay(c, earliest);
        const on = picked.includes(c.id);
        const ready = readyCount(s, c, day);
        return (
          <li key={c.id}>
            <button type="button" role="checkbox" aria-checked={on} onClick={() => onChange(on ? picked.filter((p) => p !== c.id) : [...picked, c.id])}>
              <i aria-hidden="true">{on && <Check size={14} strokeWidth={3} />}</i>
              <span>
                {c.name}
                <small>
                  {shortDate(day)}, {countdown(now, day)}
                </small>
              </span>
              {ready !== undefined && (
                <small>
                  {ready} of {c.members.length} sent
                </small>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
