import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown } from 'lucide-react';
import { askTidy } from '../lib/ai';
import { SECTIONS } from '../lib/message';
import { actions, useStore, type Report } from '../lib/store';
import { linesOf, markTidied, merge, type Offer } from '../lib/tidy';
import { toast } from '../lib/toast';
import { Dialog } from './Dialog';

/** Offers to read several notes as one. Nothing changes until someone says so, for each of them. */
export function TidyDialog({ report, onClose }: { report: Report; onClose: () => void }) {
  const s = useStore();
  const [lines] = useState(() => linesOf(s, report.id));
  const [offers, setOffers] = useState<Offer[] | null>(null);
  const [use, setUse] = useState<number[]>([]);
  const [error, setError] = useState('');
  const asked = useRef(false);

  const look = useCallback(async () => {
    setError('');
    try {
      const found = await askTidy(lines);
      setOffers(found);
      if (!found.length) markTidied(lines.map((l) => l.id));
    } catch (e) {
      setError((e as { status?: number }).status === 429 ? 'The free AI limit is used up for now. Try again later.' : 'The AI didn’t answer. Try again in a bit.');
    }
  }, [lines]);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    void look();
  }, [look]);

  const finish = () => {
    const chosen = offers!.filter((_, i) => use.includes(i));
    const gone = chosen.flatMap((o) => o.from.map((l) => l.id));
    const ids = chosen.length ? actions.tidy(report.id, chosen.map(merge)) : [];
    markTidied([...lines.map((l) => l.id).filter((id) => !gone.includes(id)), ...ids]);
    if (ids.length) toast('Tidied up. Your own notes are kept.', () => actions.untidy(ids));
    onClose();
  };

  return (
    <Dialog title="Tidy up" onClose={onClose}>
      <div aria-live="polite">
        {error ? (
          <p className="help" data-error="">
            {error}
          </p>
        ) : !offers ? (
          <p className="lead">Looking for notes about the same thing…</p>
        ) : offers.length ? (
          <p className="lead">These say something about the same thing. Your own notes are kept, so you can undo this later.</p>
        ) : (
          <p className="lead">Nothing to tidy. Each note says its own thing.</p>
        )}
      </div>
      {offers?.map((o, i) => (
        <section className="offer" key={o.from[0].id} aria-label={SECTIONS.find((x) => x.id === o.from[0].bucket)!.title}>
          <h3>{SECTIONS.find((x) => x.id === o.from[0].bucket)!.title}</h3>
          <ul>
            {o.from.map((l) => (
              <li key={l.id}>{l.text}</li>
            ))}
          </ul>
          <ArrowDown size={16} aria-label="becomes" />
          <p>{o.text}</p>
          <div className="choices">
            <button className="chip" aria-pressed={use.includes(i)} onClick={() => setUse([...use.filter((x) => x !== i), i])}>
              Use this
            </button>
            <button className="chip" aria-pressed={!use.includes(i)} onClick={() => setUse(use.filter((x) => x !== i))}>
              Keep mine
            </button>
          </div>
        </section>
      ))}
      <div className="dialog-foot">
        {offers?.length ? (
          <>
            <button className="link" onClick={onClose}>
              Cancel
            </button>
            <button className="btn" onClick={finish}>
              {use.length ? `Tidy ${use.length} of ${offers.length}` : 'Keep all mine'}
            </button>
          </>
        ) : error ? (
          <button className="btn" onClick={() => void look()}>
            Try again
          </button>
        ) : (
          <button className="btn" onClick={onClose}>
            {offers ? 'Close' : 'Cancel'}
          </button>
        )}
      </div>
    </Dialog>
  );
}
