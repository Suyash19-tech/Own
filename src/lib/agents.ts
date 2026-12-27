import type { Advice, Analysis, Check, Step } from './ai-types.ts';
import { history } from './history.ts';
import { duePledge, ME, type State } from './store.ts';

export type Agent = 'analyser' | 'recommender' | 'reviewer';
const WAIT = 30_000;
type Ask = <T>(body: object, wait: number) => Promise<T>;

/**
 * The agents, as a small graph:
 *
 *   analyser → recommender → reviewer → done
 *                  ↑             |
 *                  └─ all refused ┘   (once)
 *
 * What each of them is told to do is in api/ai.ts. Every step is its own request, so nobody waits in the dark.
 */
export async function runAgents(call: Ask, s: State, suggested: string[], onStep: (a: Agent) => void): Promise<Advice> {
  const due = duePledge(s);
  const reports = history(s);
  const facts = {
    ambition: s.ambitions[ME]?.text,
    promise: due && !due.answer ? { text: due.text, plan: due.plan && `If ${due.plan.when}, ${due.plan.then}` } : undefined,
    todos: s.todos.filter((t) => !t.doneIn).slice(0, 20).map((t) => t.text),
  };

  onStep('analyser');
  const analysis = await call<Analysis>({ task: 'analyse', ...facts, reports }, WAIT);

  // The other two get the analysis and the latest reports. That is all they need, and it saves the free limit.
  const latest = { ...facts, reports: reports.slice(-2) };
  const dropped: Advice['dropped'] = [];
  for (let round = 0; round < 2; round++) {
    onStep('recommender');
    const steps = await call<Step[]>({ task: 'recommend', ...latest, analysis, suggested, rejected: dropped.length ? dropped : undefined }, WAIT);
    onStep('reviewer');
    const checks = await call<Check[]>({ task: 'review', ...latest, steps }, WAIT).catch((e) => {
      console.warn('Not reviewed', e);
      return null;
    });
    if (!checks) return { ...analysis, steps, dropped, reviewed: false };
    dropped.push(...steps.flatMap((x, i) => (checks[i].keep ? [] : [{ ...x, problem: checks[i].problem }])));
    const good = steps.filter((_, i) => checks[i].keep);
    if (good.length) return { ...analysis, steps: good, dropped, reviewed: true };
  }
  return { ...analysis, steps: [], dropped, reviewed: true };
}
