import type { Advice } from './ai-types.ts';
import { history } from './history.ts';
import { duePledge, ME, type State } from './store.ts';

export type Agent = 'analyser' | 'researcher' | 'recommender' | 'reviewer';
/** One line of the agents' answer. */
type Line = { step: Agent } | { did: Agent; n: number } | { advice: Advice } | { error: string; status: number };

/** Everything the agents get to see: my own reports, promise, to-dos and ambition. */
export function facts(s: State, suggested: string[]) {
  const due = duePledge(s);
  return {
    reports: history(s),
    ambition: s.ambitions[ME]?.text,
    promise: due && !due.answer ? { text: due.text, plan: due.plan && `If ${due.plan.when}, ${due.plan.then}` } : undefined,
    todos: s.todos.filter((t) => !t.doneIn).slice(0, 20).map((t) => t.text),
    suggested,
  };
}

/**
 * Runs the agents, a LangGraph graph in Python (agents/graph.py). They answer with one JSON object per line:
 * which agent is at work, how much each came back with, and in the end what they found.
 */
export async function runAgents(send: (body: object) => Promise<Response>, s: State, suggested: string[], on: { step: (a: Agent) => void; did?: (a: Agent, n: number) => void }): Promise<Advice> {
  const reader = (await send(facts(s, suggested))).body!.getReader();
  const decoder = new TextDecoder();
  let rest = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) throw new Error('The agents stopped halfway');
    const lines = (rest + decoder.decode(value, { stream: true })).split('\n');
    rest = lines.pop()!;
    for (const l of lines) {
      const line = JSON.parse(l) as Line;
      if ('advice' in line) return line.advice;
      if ('error' in line) throw Object.assign(new Error(line.error), { status: line.status });
      if ('did' in line) on.did?.(line.did, line.n);
      else on.step(line.step);
    }
  }
}
