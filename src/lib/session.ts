import { useSyncExternalStore } from 'react';
import { forgetAdvice } from './ai.ts';
import { code, server, type Server } from './server.ts';
import { connect, disconnect, handleShape, localDiary, refresh } from './store.ts';
import { supabase } from './supabase.ts';
import { toast } from './toast.ts';

/** out: sign in. setup: pick an ID. recover: pick a new password. demo: example people, nothing leaves the browser. */
export type Phase = 'loading' | 'out' | 'setup' | 'recover' | 'ready' | 'demo' | 'error';

const JOIN = 'assa_join';
let phase: Phase = supabase ? 'loading' : 'demo';
let me: Server | null = null;
/** what only the signed-in person sees about their account */
let account: { id: string; email: string; hasPassword: boolean } | null = null;
const listeners = new Set<() => void>();
function go(next: Phase) {
  phase = next;
  listeners.forEach((l) => l());
}

export const canSignIn = !!supabase;
export const invited = () => !!localStorage.getItem(JOIN);
const listen = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const usePhase = (): Phase => useSyncExternalStore(listen, () => phase);
export const useAccount = () => useSyncExternalStore(listen, () => account);

async function open() {
  if (!me) return;
  const who = me;
  try {
    const known = await connect(who);
    if (who !== me) return;
    go(known ? 'ready' : 'setup');
    if (known) await followLink(who);
  } catch (e) {
    console.error('Could not load', e);
    if (who === me) go('error');
  }
}

/** An invite link opened before signing in waits here until there is someone to invite. */
async function followLink(who: Server) {
  const token = localStorage.getItem(JOIN);
  if (!token) return;
  localStorage.removeItem(JOIN);
  try {
    await who.openLink(token);
    await refresh();
  } catch (e) {
    toast(code(e) === 'P0001' ? 'This invite link no longer works. Ask for a new one.' : 'Could not open the invite link. Try it again.');
  }
}

const link = location.pathname.match(/^\/join\/([0-9a-f]{32})$/);
if (link) {
  localStorage.setItem(JOIN, link[1]);
  history.replaceState(null, '', '/circles');
}

supabase?.auth.onAuthStateChange((event, session) => {
  // The client waits for this callback, so anything that asks the database has to start after it.
  setTimeout(() => {
    const u = session?.user;
    // Someone who only ever used Google has no password here to change.
    account = u ? { id: u.id, email: u.email ?? '', hasPassword: u.app_metadata.providers?.includes('email') ?? true } : null;
    if (event === 'PASSWORD_RECOVERY') {
      me = session && server(supabase!, session.user.id);
      return go('recover');
    }
    if (!session) {
      me = null;
      forgetAdvice();
      disconnect();
      return go(phase === 'demo' ? 'demo' : 'out');
    }
    if (me?.uid === session.user.id) return;
    me = server(supabase!, session.user.id);
    go('loading');
    void open();
  });
});

function plain(e: { message: string; code?: string }): string {
  if (e.code === 'invalid_credentials') return 'That email and password don’t match.';
  if (e.code === 'email_not_confirmed') return 'Open the link we emailed you first.';
  if (e.code === 'same_password') return 'That is already your password. Pick a different one.';
  if (e.code === 'reauthentication_needed') return 'Sign out, sign in again, and then change it.';
  if (e.code === 'user_already_exists') return 'There is already an account with this email. Sign in instead.';
  if (e.code === 'over_email_send_rate_limit') return 'Too many emails were sent. Try again in an hour.';
  if (e.code === 'email_address_not_authorized') return 'We can’t email this address yet. Use Google, or ask whoever runs this app.';
  return e.message || 'Could not reach the server. Check your connection.';
}
const back = () => location.origin;

/** Each of these returns what went wrong, or nothing. */
export const auth = {
  async signIn(email: string, password: string): Promise<string> {
    const { error } = await supabase!.auth.signInWithPassword({ email, password });
    return error ? plain(error) : '';
  },
  /** `mailed` means they still have to open the link in their inbox. */
  async signUp(email: string, password: string): Promise<{ problem: string; mailed: boolean }> {
    const { data, error } = await supabase!.auth.signUp({ email, password, options: { emailRedirectTo: back() } });
    return { problem: error ? plain(error) : '', mailed: !error && !data.session };
  },
  async google(): Promise<string> {
    const { error } = await supabase!.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: back() } });
    return error ? plain(error) : '';
  },
  async forgot(email: string): Promise<string> {
    const { error } = await supabase!.auth.resetPasswordForEmail(email, { redirectTo: back() });
    return error ? plain(error) : '';
  },
  async changePassword(password: string): Promise<string> {
    const { error } = await supabase!.auth.updateUser({ password });
    return error ? plain(error) : '';
  },
  async newPassword(password: string): Promise<string> {
    const problem = await auth.changePassword(password);
    if (problem) return problem;
    go('loading');
    void open();
    return '';
  },
  async signOut() {
    await supabase!.auth.signOut({ scope: 'local' });
  },
  async createProfile(name: string, handle: string): Promise<string> {
    const problem = name.trim() ? handleShape(handle) : 'Add a name.';
    if (problem || !me) return problem;
    try {
      await me.createProfile(name.trim(), handle);
    } catch (e) {
      if (code(e) === '23505') return `@${handle} is taken.`;
      console.error(e);
      return 'That didn’t save. Check your connection and try again.';
    }
    const old = localDiary();
    if (old) await me.bring(old).catch((e) => console.error('Could not carry over older notes', e));
    await open();
    return '';
  },
  retry() {
    go('loading');
    void open();
  },
  demo: () => go('demo'),
  leaveDemo: () => go('out'),
};
