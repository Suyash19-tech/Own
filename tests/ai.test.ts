import assert from 'node:assert/strict';
import { test } from 'node:test';
import { faithful, language, POST } from '../api/ai.ts';

const n = (...t: string[]) => t.map((text) => ({ text, bucket: 'well' as const }));

test('the AI may split and sort words, not change them', () => {
  assert.ok(faithful('gym gaya aur padhai nahi ki', n('Gym gaya', 'Padhai nahi ki')));
  assert.ok(faithful('1. Ran\n2. Read 60 pages', n('Ran', 'Read 60 pages')));
  assert.ok(!faithful('Ran twice', n('Ran three times')));
  assert.ok(!faithful('Ran. Skipped reading', n('Ran')), 'nothing may go missing');
  assert.ok(!faithful('Did not skip', n('Did skip')));
  assert.ok(!faithful('Read 60 pages', n('Read pages')));
  assert.ok(!faithful('Ran', []));
});

test('the coach is told which language to use', () => {
  assert.match(language('Raat ko phone chalaya, subah late utha'), /Hinglish/);
  assert.match(language('आज जिम गया'), /Devanagari/);
  assert.match(language('Skipped the gym twice'), /language the reports/);
});

test('nobody gets in without signing in', async () => {
  assert.equal((await POST(new Request('http://x', { method: 'POST', body: '{}' }))).status, 401);
  assert.equal((await POST(new Request('http://x'))).status, 405);
});

test('when one model fails or changes the words, the other gets a turn', async () => {
  const real = globalThis.fetch;
  const asked: string[] = [];
  let answers: (() => Response)[] = [];
  const say = (text: string) => () => Response.json({ choices: [{ message: { content: JSON.stringify({ notes: n(text) }) } }] });
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    if (String(url).includes('/auth/v1/user')) return Response.json({ id: 'u' });
    asked.push(JSON.parse(init.body as string).model);
    return answers.shift()!();
  }) as typeof fetch;
  process.env.GROQ_API_KEY = 'test';
  const sort = () => POST(new Request('http://x', { method: 'POST', headers: { authorization: 'x' }, body: JSON.stringify({ task: 'sort', text: 'Ran twice' }) }));
  try {
    for (const bad of [() => new Response('', { status: 429 }), () => new Response('', { status: 500 }), say('Ran nine times')]) {
      answers = [bad, say('Ran twice')];
      const r = await sort();
      assert.equal(r.status, 200);
      assert.deepEqual(await r.json(), n('Ran twice'));
    }
    assert.equal(new Set(asked).size, 2);
    answers = [() => new Response('', { status: 429 }), () => new Response('', { status: 429 })];
    assert.equal((await sort()).status, 429, 'then the app falls back to its word rules');
  } finally {
    globalThis.fetch = real;
  }
});

test('plan ideas only point at reports that exist', async () => {
  const real = globalThis.fetch;
  const way = { hands: 'Where my phone is', when: 'in bed', then: 'put it on the shelf' };
  const said = { seen: ['Dec 5', 'Dec 5', 'May 1'], ways: [way, { ...way, then: ' ' }] };
  globalThis.fetch = (async (url: string) =>
    String(url).includes('/auth/') ? Response.json({ id: 'u2' }) : Response.json({ choices: [{ message: { content: JSON.stringify(said) } }] })) as typeof fetch;
  process.env.GROQ_API_KEY = 'test';
  try {
    const r = await POST(new Request('http://x', { method: 'POST', headers: { authorization: 'x' }, body: JSON.stringify({ task: 'plan', promise: 'a', obstacle: 'b', reports: [{ day: 'Dec 5' }] }) }));
    assert.deepEqual(await r.json(), { seen: ['Dec 5'], ways: [way] });
  } finally {
    globalThis.fetch = real;
  }
});

test('the analyser cannot claim a pattern without two real reports, and the reviewer must check every step', async () => {
  const real = globalThis.fetch;
  let said: object[] = [];
  globalThis.fetch = (async (url: string) =>
    String(url).includes('/auth/') ? Response.json({ id: 'u3' }) : Response.json({ choices: [{ message: { content: JSON.stringify(said.shift()) } }] })) as typeof fetch;
  process.env.GROQ_API_KEY = 'test';
  const post = async (body: object) => {
    const r = await POST(new Request('http://x', { method: 'POST', headers: { authorization: 'x' }, body: JSON.stringify({ reports: [{ day: 'Dec 5' }, { day: 'Dec 12' }], ...body }) }));
    return { status: r.status, body: await r.json() };
  };
  try {
    said = [{ headline: 'h', ambition: 'made up', cause: '', question: 'q', patterns: [{ text: 'late', days: ['Dec 5', 'Dec 12', 'May 1'] }, { text: 'once', days: ['Dec 5', 'Dec 5'] }] }];
    const a = await post({ task: 'analyse' });
    assert.deepEqual(a.body.patterns, [{ text: 'late', days: ['Dec 5', 'Dec 12'] }]);
    assert.equal(a.body.ambition, '', 'there was none to speak of');

    said = [{ steps: [{ do: 'Update CV.', why: 'x' }, { do: 'Run one example.', why: 'x' }] }];
    const r = await post({ task: 'recommend', analysis: {}, todos: ['update cv'] });
    assert.deepEqual(r.body, [{ do: 'Run one example', why: 'x' }], 'not what is on the list already');

    const check = (number: number, keep: boolean) => ({ effect: 'e', keep, number, problem: 'p' });
    const steps = [{ do: 'a', why: '' }, { do: 'b', why: '' }];
    said = [{ checks: [check(1, true)] }, { checks: [check(2, false), check(1, true)] }];
    assert.deepEqual((await post({ task: 'review', steps })).body, [{ keep: true, problem: '' }, { keep: false, problem: 'p' }]);
  } finally {
    globalThis.fetch = real;
  }
});
