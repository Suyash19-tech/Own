import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { auth, invited, type Phase } from '../lib/session';
import { googleOn } from '../lib/supabase';

/** Runs a form's work once at a time and keeps what went wrong. */
function useWork() {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (e: FormEvent | null, work: () => Promise<string>) => {
    e?.preventDefault();
    setBusy(true);
    setError(await work().catch(() => 'Could not reach the server. Check your connection.'));
    setBusy(false);
  };
  return { error, setError, busy, run };
}
const Problem = ({ text, help = '' }: { text: string; help?: string }) => (
  <p className="help" aria-live="polite" data-error={text ? '' : undefined}>
    {text || help}
  </p>
);

function SignIn() {
  const [mode, setMode] = useState<'in' | 'up' | 'forgot'>('in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mailed, setMailed] = useState(false);
  const [google, setGoogle] = useState(false);
  const { error, setError, busy, run } = useWork();
  useEffect(() => void googleOn().then(setGoogle), []);

  const turn = (next: typeof mode) => {
    setMode(next);
    setMailed(false);
    setError('');
  };
  if (mailed)
    return (
      <div className="sheet">
        <h2>Check your email</h2>
        <p>
          {mode === 'forgot' ? 'If there is an account for' : 'We sent a link to'} <b>{email}</b>
          {mode === 'forgot' ? ', a link to set a new password is on its way.' : '. Open it to finish, then sign in here.'}
        </p>
        <button className="btn" onClick={() => turn('in')}>
          Back to sign in
        </button>
      </div>
    );

  const submit = () =>
    mode === 'in'
      ? auth.signIn(email, password)
      : mode === 'up'
        ? auth.signUp(email, password).then((r) => {
            setMailed(r.mailed);
            return r.problem;
          })
        : auth.forgot(email).then((problem) => {
            setMailed(!problem);
            return problem;
          });

  return (
    <div className="sheet">
      <h2>{mode === 'in' ? 'Sign in' : mode === 'up' ? 'Create your account' : 'Set a new password'}</h2>
      <form onSubmit={(e) => run(e, submit)}>
        <label className="field">
          Email
          <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        {mode !== 'forgot' && (
          <label className="field">
            Password
            <input
              type="password"
              required
              minLength={mode === 'up' ? 8 : undefined}
              autoComplete={mode === 'up' ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
        )}
        <Problem text={error} help={mode === 'up' ? 'At least 8 characters.' : ''} />
        <button className="btn" disabled={busy}>
          {mode === 'in' ? 'Sign in' : mode === 'up' ? 'Create account' : 'Email me a link'}
        </button>
      </form>
      {google && mode !== 'forgot' && (
        <button className="btn btn-plain" disabled={busy} onClick={() => run(null, auth.google)}>
          Continue with Google
        </button>
      )}
      <div className="gate-foot">
        <button className="link" onClick={() => turn(mode === 'in' ? 'up' : 'in')}>
          {mode === 'in' ? 'Create an account' : 'I have an account'}
        </button>
        {mode === 'in' && (
          <button className="link" onClick={() => turn('forgot')}>
            Forgot password?
          </button>
        )}
        <button className="link" onClick={auth.demo}>
          Look around first
        </button>
      </div>
    </div>
  );
}

function PickId() {
  const [name, setName] = useState('');
  const [handle, setHandle] = useState('');
  const { error, setError, busy, run } = useWork();
  return (
    <form className="sheet" noValidate onSubmit={(e) => run(e, () => auth.createProfile(name, handle))}>
      <label className="field">
        Name
        <input maxLength={40} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="field">
        Your ID
        <span className="at">
          <input
            value={handle}
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            maxLength={20}
            onChange={(e) => {
              setHandle(e.target.value.toLowerCase().trim());
              setError('');
            }}
          />
        </span>
      </label>
      <Problem text={error} help="People find you by this. No two are the same, and you can change it later." />
      <p className="help">AI sorts what you write and works out what to do next. For that, your own words go to Groq, an AI service.</p>
      <button className="btn" disabled={busy}>
        Start
      </button>
      <div className="gate-foot">
        <button type="button" className="link" onClick={() => void auth.signOut()}>
          Use another account
        </button>
      </div>
    </form>
  );
}

function NewPassword() {
  const [password, setPassword] = useState('');
  const { error, busy, run } = useWork();
  return (
    <form className="sheet" onSubmit={(e) => run(e, () => auth.newPassword(password))}>
      <label className="field">
        New password
        <input type="password" required minLength={8} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </label>
      <Problem text={error} help="At least 8 characters." />
      <button className="btn" disabled={busy}>
        Save and continue
      </button>
    </form>
  );
}

/** What stands between the entrance and the app until we know who is here. */
export function Gate({ phase }: { phase: Phase }) {
  const views: Partial<Record<Phase, { title: [string, string]; view: ReactNode }>> = {
    out: invited() ? { title: ['You are invited.', 'Sign in to see the circle.'], view: <SignIn /> } : { title: ['Write it down.', 'Share it on the day.'], view: <SignIn /> },
    setup: { title: ['One last thing.', 'What do we call you?'], view: <PickId /> },
    recover: { title: ['Welcome back.', 'Pick a new password.'], view: <NewPassword /> },
    error: {
      title: ['We couldn’t load', 'your reports.'],
      view: (<div className="sheet">
        <p>Nothing is lost. Check your connection and try again.</p>
        <button className="btn" onClick={auth.retry}>
          Try again
        </button>
      </div>),
    },
  };
  const now = views[phase];
  if (!now) return <main className="page gate" aria-busy="true" aria-label="Loading" />;
  return (
    <main className="page gate" key={phase}>
      <h1 className="title">
        {now.title[0]} <span>{now.title[1]}</span>
      </h1>
      {now.view}
    </main>
  );
}
