import { useState } from 'react';
import { actions, leetcodeName, openReport, solvedIn, useStore } from '../lib/store';
import { toast } from '../lib/toast';

function SyncButton() {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className="chip"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await actions.syncLeetcode();
        setBusy(false);
      }}
    >
      {busy ? 'Checking…' : 'Sync'}
    </button>
  );
}

const checked = (at?: string) =>
  at ? `Checked ${new Date(at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}.` : 'Not checked yet.';

/** A line under the report being written. Someone without LeetCode never sees it. */
export function Solved() {
  const s = useStore();
  if (s.sample || s.noLeetcode || !s.leetcode) return null;
  const solved = solvedIn(s, openReport(s).id);
  return (
    <div className="solved">
      <p>
        <b>LeetCode: {solved.length} solved</b>
        <small>{solved.length ? solved.map((x) => x.title).join(', ') : checked(s.leetcode.synced)}</small>
      </p>
      <SyncButton />
    </div>
  );
}

/** On the profile: which account to count. */
export function LeetcodeAccount() {
  const s = useStore();
  const current = s.leetcode?.username ?? '';
  const [name, setName] = useState(current);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (s.noLeetcode) return null;

  return (
    <form
      className="sheet"
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const problem = await actions.setLeetcode(name);
        setError(problem);
        if (!problem) {
          setName(leetcodeName(name));
          toast(name.trim() ? 'Saved. Checking LeetCode…' : 'LeetCode removed');
          if (name.trim()) await actions.syncLeetcode();
        }
        setBusy(false);
      }}
    >
      <h2>LeetCode</h2>
      <label className="field">
        Username
        <input value={name} autoCapitalize="none" autoComplete="off" spellCheck={false} aria-describedby="leetcode-help" onChange={(e) => setName(e.target.value)} />
      </label>
      <p id="leetcode-help" className="help" aria-live="polite" data-error={error ? '' : undefined}>
        {error || 'No password needed. Questions you solve appear in your report, for whoever can read it. Changing the name clears the old solves.'}
      </p>
      <button className="btn" disabled={busy || name.trim() === current}>
        {busy ? 'Saving…' : 'Save'}
      </button>
    </form>
  );
}
