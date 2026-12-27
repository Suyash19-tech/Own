import { useRef, useState } from 'react';
import { Ambition } from '../components/Ambition';
import { Coach } from '../components/Coach';
import { Draft } from '../components/Draft';
import { Late } from '../components/Late';
import { PledgeTray } from '../components/Pledge';
import { Share } from '../components/Share';
import { Todos } from '../components/Todos';
import { Trend } from '../components/Trend';
import { shortDate } from '../lib/dates';
import { SECTIONS } from '../lib/message';
import { actions, doneIn, notesOf, openReport, pastReports, unsentReports, useStore } from '../lib/store';
import { aiSort } from '../lib/ai';
import { auth, canSignIn, useAccount } from '../lib/session';
import { toast } from '../lib/toast';

function Capture({ onAdded }: { onAdded: (ids: string[]) => void }) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const field = useRef<HTMLTextAreaElement>(null);

  const signedIn = !!useAccount();
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (busy) return;
    let sorted;
    if (signedIn && text.trim()) {
      setBusy(true);
      sorted = (await aiSort(text)) ?? undefined;
      setBusy(false);
    }
    const { added, saved } = actions.addNotes(text, sorted);
    if (!added.length) {
      setError('Write a line first.');
      field.current?.focus();
      return;
    }
    // If it could not be saved, the words come back instead of being lost.
    void saved.then((ok) => !ok && setText((now) => now || text));
    onAdded(added.map((n) => n.id));
    const parts = SECTIONS.map((s) => [added.filter((n) => n.bucket === s.id).length, s.title.toLowerCase()] as const).filter(([n]) => n);
    toast(`Sorted: ${parts.map(([n, t]) => `${n} ${t}`).join(', ')}`);
    setText('');
  };

  return (
    <form
      className="capture"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <textarea
        ref={field}
        rows={4}
        value={text}
        readOnly={busy}
        aria-label="What happened?"
        aria-describedby="capture-help"
        placeholder="Went to the gym twice but skipped Friday. Need to sleep earlier."
        onChange={(e) => {
          setText(e.target.value);
          setError('');
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void submit();
        }}
      />
      <div className="capture-foot">
        <button className="btn" disabled={busy}>
          {busy ? 'Sorting…' : 'Add to report'}
        </button>
        <p id="capture-help" aria-live="polite" data-error={error ? '' : undefined}>
          {error || 'Write it as it comes. It sorts itself.'}
        </p>
      </div>
    </form>
  );
}

export default function Dashboard() {
  const s = useStore();
  const [fresh, setFresh] = useState<string[]>([]);
  const report = openReport(s);
  const past = pastReports(s);

  return (
    <>
      <Ambition />
      <div className="hero">
        <div className="hero-write">
          <h1 className="title">
            What happened
            <span>since {past[0] ? shortDate(past[0].day) : 'you started'}?</span>
          </h1>
          <div className="stack">
            <Capture onAdded={setFresh} />
            <PledgeTray />
          </div>
        </div>
        <Share report={report} />
      </div>

      {unsentReports(s).map((r) => (
        <Late key={r.id} report={r} />
      ))}

      <Draft notes={notesOf(s, report.id)} done={doneIn(s, report.id)} fresh={fresh} />
      <Coach />
      <div className="pair">
        <Trend reports={past} />
        <Todos reportId={report.id} />
      </div>

      {s.sample && (
        <p className="foot">
          These people and reports are examples.
          <button
            className="link"
            onClick={() => {
              if (canSignIn) return auth.leaveDemo();
              actions.startFresh();
              toast('Cleared. This one is yours.');
            }}
          >
            {canSignIn ? 'Sign in to start yours' : 'Clear them and start mine'}
          </button>
        </p>
      )}
    </>
  );
}
