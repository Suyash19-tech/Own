import { useSyncExternalStore } from 'react';
import { runAgents, type Agent } from './agents.ts';
import { askCoach, keepAdvice, lastAdvice, type Kept } from './ai.ts';
import { history } from './history.ts';
import { ME, type State } from './store.ts';

/*
 * The agents' run lives here and not on their page, so that looking at something else meanwhile does not stop it
 * or start a second one.
 */
interface Run {
  uid: string;
  advice: Kept | null;
  /** who is at work now */
  step: Agent | null;
  /** what each came back with so far */
  did: Partial<Record<Agent, number>>;
  error: string;
}
let run: Run = { uid: '', advice: null, step: null, did: {}, error: '' };
const listeners = new Set<() => void>();
const set = (more: Partial<Run>) => {
  run = { ...run, ...more };
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/** Another account starts with its own advice, and never sees what was found for the last one. */
function of(uid: string): Run {
  if (run.uid !== uid) run = { uid, advice: lastAdvice(uid), step: null, did: {}, error: '' };
  return run;
}
export const useRun = (uid: string) => useSyncExternalStore(subscribe, () => of(uid));

/** What the advice is about. When this changes, it is worth looking again. */
export const about = (s: State) => JSON.stringify([s.ambitions[ME]?.text, history(s)]);

export async function look(uid: string, s: State) {
  const { advice, step } = of(uid);
  if (step) return;
  const mine = () => run.uid === uid;
  const before = advice?.suggested ?? [];
  set({ step: 'analyser', did: {}, error: '' });
  try {
    const said = await runAgents(askCoach, s, before, {
      step: (a) => mine() && set({ step: a }),
      did: (a, n) => mine() && set({ did: { ...run.did, [a]: n } }),
    });
    if (!mine()) return;
    const next: Kept = { ...said, uid, about: about(s), at: Date.now(), suggested: [...before, ...said.steps.map((x) => x.do)].slice(-12) };
    keepAdvice(next);
    set({ advice: next });
  } catch (e) {
    if (!mine()) return;
    set({ error: (e as { status?: number }).status === 429 ? 'The free AI limit is used up for now. Try again later.' : 'The AI didn’t answer. Try again in a bit.' });
  }
  set({ step: null });
}
