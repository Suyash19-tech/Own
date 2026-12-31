import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Copy, LogOut } from 'lucide-react';
import { Avatar } from '../components/Avatar';
import { LeetcodeAccount } from '../components/Leetcode';
import { auth, canSignIn, useAccount, usePhase } from '../lib/session';
import { actions, ME, person, useStore } from '../lib/store';
import { toast } from '../lib/toast';

function Details() {
  const me = person(useStore(), ME);
  const [name, setName] = useState(me.name);
  const [handle, setHandle] = useState(me.handle);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const changed = name.trim() !== me.name || handle !== me.handle;

  return (
    <form
      className="sheet"
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const problem = await actions.setProfile(name, handle);
        setBusy(false);
        setError(problem);
        if (!problem) toast('Profile saved');
      }}
    >
      <h2>How people find you</h2>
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
            aria-describedby="handle-help"
            onChange={(e) => {
              setHandle(e.target.value.toLowerCase().trim());
              setError('');
            }}
          />
        </span>
      </label>
      <p id="handle-help" className="help" aria-live="polite" data-error={error ? '' : undefined}>
        {error || 'No two people have the same one.'}
      </p>
      <button className="btn" disabled={busy || !changed}>
        Save
      </button>
    </form>
  );
}

function Account({ email, hasPassword }: { email: string; hasPassword: boolean }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  return (
    <section className="sheet" aria-labelledby="account-h">
      <h2 id="account-h">Account</h2>
      <dl className="facts">
        <dt>Email</dt>
        <dd>
          {email}
          <small>Only you can see this.</small>
        </dd>
        {hasPassword && (
          <>
            <dt>Password</dt>
            <dd>
              {open ? (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setBusy(true);
                    const problem = await auth.changePassword(password);
                    setBusy(false);
                    setError(problem);
                    if (problem) return;
                    setPassword('');
                    setOpen(false);
                    toast('Password changed');
                  }}
                >
                  <div className="field">
                    <input
                      type="password"
                      required
                      autoFocus
                      minLength={8}
                      autoComplete="new-password"
                      aria-label="New password"
                      aria-describedby="password-help"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                  </div>
                  <p id="password-help" className="help" aria-live="polite" data-error={error ? '' : undefined}>
                    {error || 'At least 8 characters.'}
                  </p>
                  <div className="row-tools">
                    <button className="btn btn-sm" disabled={busy}>
                      Save password
                    </button>
                    <button
                      type="button"
                      className="chip"
                      onClick={() => {
                        setOpen(false);
                        setPassword('');
                        setError('');
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              ) : (
                <button className="link" onClick={() => setOpen(true)}>
                  Change password
                </button>
              )}
            </dd>
          </>
        )}
        <dt>AI</dt>
        <dd>Groq, an AI service, sorts your notes, and reads your own reports, promises, to-dos and ambition to work out what to do next. It never gets your friends’ reports.</dd>
      </dl>
      <button
        className="btn btn-out"
        onClick={() => {
          navigate('/', { replace: true });
          void auth.signOut();
        }}
      >
        <LogOut size={17} aria-hidden="true" /> Sign out
      </button>
    </section>
  );
}

export default function Profile() {
  const me = person(useStore(), ME);
  const account = useAccount();
  const signedIn = usePhase() === 'ready';

  return (
    <>
      <div className="title-row">
        <h1 className="title me">
          <Avatar person={me} />
          <div>
            {me.name} <span>@{me.handle}</span>
          </div>
        </h1>
        <div className="title-tools">
          <button
            className="btn btn-glass"
            onClick={() =>
              navigator.clipboard.writeText(`@${me.handle}`).then(
                () => toast(`Copied @${me.handle}`),
                () => toast('Could not copy. Select your ID and copy it yourself.'),
              )
            }
          >
            <Copy size={16} aria-hidden="true" /> Copy ID
          </button>
        </div>
      </div>
      <div className="pair even">
        <Details />
        {signedIn && account ? (
          <Account email={account.email} hasPassword={account.hasPassword} />
        ) : (
          <section className="sheet" aria-labelledby="account-h">
            <h2 id="account-h">Account</h2>
            <p>You are looking around with example people. What you write stays in this browser.</p>
            {canSignIn && (
              <button className="btn btn-out" onClick={auth.leaveDemo}>
                Sign in
              </button>
            )}
          </section>
        )}
        {signedIn && <LeetcodeAccount />}
      </div>
    </>
  );
}
