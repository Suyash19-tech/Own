import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runAgents } from '../src/lib/agents.ts';
import type { Check, Step } from '../src/lib/ai-types.ts';
import { blank, ME, openReport, today } from '../src/lib/store.ts';

const analysis = { headline: 'h', patterns: [], ambition: '', cause: '', question: 'q' };
const step = (d: string): Step => ({ do: d, why: 'because' });
const yes: Check = { keep: true, problem: '' };
const no = (problem: string): Check => ({ keep: false, problem });

/** Runs the graph with made-up answers, and keeps what each agent was sent. */
async function run(rounds: { steps: Step[]; checks: Check[] | Error }[]) {
  const s = blank(today());
  s.ambitions = { [ME]: { text: 'Become an AI engineer', shared: false }, friend: { text: 'secret', shared: true } };
  s.notes = [{ id: 'n', reportId: openReport(s).id, text: 'Built an app', bucket: 'well' }];
  const sent: Record<string, unknown>[] = [];
  const order: string[] = [];
  let round = -1;
  const call = async (body: object) => {
    const b = body as Record<string, unknown>;
    sent.push(b);
    if (b.task === 'analyse') return analysis;
    if (b.task === 'recommend') return rounds[++round].steps;
    const { checks } = rounds[round];
    if (checks instanceof Error) throw checks;
    return checks;
  };
  const advice = await runAgents(call as never, s, ['old idea'], (a) => order.push(a));
  return { advice, sent, order };
}

test('only what the reviewer keeps is shown, with what it threw out and why', async () => {
  const { advice, sent, order } = await run([{ steps: [step('a'), step('b')], checks: [no('too vague'), yes] }]);
  assert.deepEqual(order, ['analyser', 'recommender', 'reviewer']);
  assert.deepEqual(advice.steps, [step('b')]);
  assert.deepEqual(advice.dropped, [{ ...step('a'), problem: 'too vague' }]);
  assert.equal(sent[0].ambition, 'Become an AI engineer');
  assert.deepEqual(sent[1].suggested, ['old idea']);
  assert.ok(!JSON.stringify(sent).includes('secret'), 'nothing of a friend is sent');
});

test('when all are refused, the recommender tries once more and hears why', async () => {
  const again = await run([{ steps: [step('a')], checks: [no('makes it worse')] }, { steps: [step('b')], checks: [yes] }]);
  assert.deepEqual(again.sent[3].rejected, [{ ...step('a'), problem: 'makes it worse' }]);
  assert.deepEqual(again.advice.steps, [step('b')]);
  const never = await run([{ steps: [step('a')], checks: [no('x')] }, { steps: [step('b')], checks: [no('y')] }]);
  assert.deepEqual([never.advice.steps.length, never.advice.dropped.length, never.sent.length], [0, 2, 5], 'and then it stops');
});

test('without the reviewer the steps still come, marked as unchecked', async () => {
  const { advice } = await run([{ steps: [step('a')], checks: new Error('down') }]);
  assert.deepEqual([advice.steps.length, advice.reviewed], [1, false]);
});
