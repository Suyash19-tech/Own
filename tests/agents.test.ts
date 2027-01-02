import assert from 'node:assert/strict';
import { test } from 'node:test';
import { facts, runAgents } from '../src/lib/agents.ts';
import { blank, ME, openReport, today } from '../src/lib/store.ts';

// What the agents themselves do is tested in agents/tests.

const advice = { headline: 'Achha हफ्ता', patterns: [], ambition: '', cause: '', question: 'q', steps: [], dropped: [], reviewed: true };

/** An answer that arrives cut into pieces of a few bytes, through the middle of lines and letters. */
const answer = (...lines: object[]) => {
  const bytes = new TextEncoder().encode(lines.map((l) => JSON.stringify(l) + '\n').join(''));
  const body = new ReadableStream({
    start(c) {
      for (let i = 0; i < bytes.length; i += 5) c.enqueue(bytes.slice(i, i + 5));
      c.close();
    },
  });
  return async () => new Response(body);
};

test('the agents are sent my own notes, and nothing of a friend', () => {
  const s = blank(today());
  s.ambitions = { [ME]: { text: 'Become an AI engineer', shared: false }, friend: { text: 'secret', shared: true } };
  s.notes = [{ id: 'n', reportId: openReport(s).id, text: 'Built an app', bucket: 'well' }];
  s.reports.push({ ...openReport(s), id: 'theirs', authorId: 'friend' });
  s.notes.push({ id: 'm', reportId: 'theirs', text: 'secret note', bucket: 'wrong' });
  const sent = facts(s, ['old idea']);
  assert.equal(sent.ambition, 'Become an AI engineer');
  assert.deepEqual(sent.reports.map((r) => r.well), [['Built an app']]);
  assert.deepEqual(sent.suggested, ['old idea']);
  assert.ok(!JSON.stringify(sent).includes('secret'));
});

test('it tells who is at work, and hands over the advice at the end', async () => {
  const order: string[] = [];
  const got = await runAgents(answer({ step: 'analyser' }, { did: 'analyser', n: 2 }, { step: 'recommender' }, { step: 'reviewer' }, { advice }), blank(today()), [], {
    step: (a) => order.push(a),
    did: (a, n) => order.push(`${a} found ${n}`),
  });
  assert.deepEqual(order, ['analyser', 'analyser found 2', 'recommender', 'reviewer']);
  assert.deepEqual(got, advice);
});

test('a failure halfway is a failure, with its reason', async () => {
  await assert.rejects(runAgents(answer({ step: 'analyser' }, { error: 'x', status: 429 }), blank(today()), [], { step() {} }), { status: 429 });
  await assert.rejects(runAgents(answer({ step: 'analyser' }), blank(today()), [], { step() {} }), /halfway/);
});
