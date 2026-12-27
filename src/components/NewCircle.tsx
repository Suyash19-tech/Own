import { useState } from 'react';
import { X } from 'lucide-react';
import { addDays } from '../lib/dates';
import { actions, person, today, useStore } from '../lib/store';
import { toast } from '../lib/toast';
import { Avatar } from './Avatar';
import { Dialog } from './Dialog';
import { FindPeople } from './FindPeople';
import { Gap } from './Gap';

export function NewCircle({ onClose, onMade }: { onClose: () => void; onMade: (id: string) => void }) {
  const s = useStore();
  const [name, setName] = useState('');
  const [who, setWho] = useState<string[]>([]);
  const [day, setDay] = useState(addDays(today(), 7));
  const [every, setEvery] = useState('7');
  const [busy, setBusy] = useState(false);

  return (
    <Dialog title="New circle" onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!name.trim()) return;
          setBusy(true);
          const id = await actions.createCircle(name, who, day, Number(every));
          setBusy(false);
          if (!id) return;
          toast(who.length ? `${name.trim()} is ready. Invites are waiting for an answer.` : `${name.trim()} is ready`);
          onMade(id);
        }}
      >
        <label className="field">
          Name
          <input required maxLength={40} autoFocus value={name} placeholder="Close friends" onChange={(e) => setName(e.target.value)} />
        </label>
        <fieldset>
          <legend>People</legend>
          {who.length > 0 && (
            <ul className="picked">
              {who.map((id) => {
                const p = person(s, id);
                return (
                  <li key={id}>
                    <button type="button" aria-label={`Take out ${p.name}`} onClick={() => setWho(who.filter((w) => w !== id))}>
                      <Avatar person={p} /> {p.name} <X size={15} aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <FindPeople action="Add" status={(id) => (who.includes(id) ? 'Added' : undefined)} onPick={(id) => setWho([...who, id])} />
        </fieldset>
        <label className="field">
          First share day
          <input type="date" required min={today()} value={day} onChange={(e) => setDay(e.target.value)} />
        </label>
        <Gap value={every} onChange={setEvery} />
        <div className="dialog-foot">
          <button type="button" className="link" onClick={onClose}>
            Cancel
          </button>
          <button className="btn" disabled={busy}>Create circle</button>
        </div>
      </form>
    </Dialog>
  );
}
