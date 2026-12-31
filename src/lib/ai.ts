import type { Advice, Ideas, Sorted, Tidier } from './ai-types.ts';
import { shortDate } from './dates.ts';
import { history } from './history.ts';
import { openReport, type Plan, type State } from './store.ts';
import { supabase } from './supabase.ts';
import type { Line, Offer } from './tidy.ts';

/*
 * AI is part of the app for everyone who is signed in. When it does not answer, the word rules in sort.ts take over.
 * Only someone's own notes are ever sent: nothing a friend wrote.
 */
async function post(path: string, body: object, wait: number): Promise<Response> {
  const { data } = await supabase!.auth.getSession();
  const r = await fetch(path, {
    method: 'POST',
    headers: { authorization: `Bearer ${data.session?.access_token}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(wait),
  });
  if (!r.ok) throw Object.assign(new Error('AI did not answer'), { status: r.status });
  return r;
}
const ask = async <T>(body: object, wait: number): Promise<T> => (await post('/api/ai', body, wait)).json();

/** Starts the agents. The answer arrives bit by bit, see agents.ts. */
export const askCoach = (body: object) => post('/api/coach', body, 160_000);

/** Better sorting than the word rules. Null means use those: writing must never wait on, or fail with, the AI. */
export async function aiSort(text: string): Promise<Sorted[] | null> {
  try {
    const notes = await ask<Sorted[]>({ task: 'sort', text }, 9000);
    return notes.map((n) => {
      const t = n.text.trim().replace(/[\s,;.।]+$/, '');
      return { text: t[0].toUpperCase() + t.slice(1), bucket: n.bucket };
    });
  } catch (e) {
    console.warn('Sorted without AI', e);
    return null;
  }
}

/** Notes that could be read as one. Throws when the AI does not answer: somebody is waiting for this. */
export async function askTidy(lines: Line[]): Promise<Offer[]> {
  const notes = lines.map(({ text, bucket, done }) => ({ text, bucket, done }));
  const groups = await ask<Tidier[]>({ task: 'tidy', notes }, 26_000);
  return groups.map((g) => ({ from: g.numbers.map((n) => lines[n - 1]), text: g.text }));
}

/** Ideas for getting around what is in the way. Null when the AI does not answer: the plan can be written without it. */
export async function planIdeas(s: State, promise: string, obstacle: string, failed?: Plan): Promise<Ideas | null> {
  try {
    const now = shortDate(openReport(s).day);
    const ideas = await ask<Ideas>({ task: 'plan', promise, obstacle, reports: history(s), failed: failed && `If ${failed.when}, ${failed.then}` }, 22_000);
    return { ...ideas, seen: ideas.seen.filter((day) => day !== now) };
  } catch (e) {
    console.warn('No plan ideas', e);
    return null;
  }
}

/** The last advice is kept in this browser until signing out, so that opening the app does not use up the free limit. */
export interface Kept extends Advice {
  uid: string;
  /** the reports it was about, to tell whether anything changed since */
  about: string;
  at: number;
  /** what it suggested lately, so that it does not say the same again */
  suggested: string[];
}
const KEPT = 'assa_advice_2';
export function lastAdvice(uid: string): Kept | null {
  try {
    const kept = JSON.parse(localStorage.getItem(KEPT) ?? 'null') as Kept | null;
    return kept?.uid === uid ? kept : null;
  } catch {
    return null;
  }
}
export const keepAdvice = (a: Kept) => localStorage.setItem(KEPT, JSON.stringify(a));
export const forgetAdvice = () => ['assa_advice', KEPT].forEach((k) => localStorage.removeItem(k));
