import assert from 'node:assert/strict';
import { test } from 'node:test';
import { faithful, honest, language, POST, tidy } from '../api/ai.ts';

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

test('tidying never changes a number, a "not" or the size of a trouble', () => {
  const lc = ['Did 3 questions (1 Easy & 2 Python)', 'Did a Python question today'];
  assert.ok(honest(lc, 'Did 3 questions (1 Easy & 2 Python), and a Python question today', 'well'));
  assert.ok(!honest(lc, 'Did 4 questions (1 Easy & 3 Python)', 'well'), 'they may overlap, so nothing is added up');
  assert.ok(!honest(lc, 'Did four questions, 3 of 1 easy & 2 Python', 'well'));
  assert.ok(!honest(lc, 'Did questions, mostly Python', 'well'), 'numbers may not go missing');
  assert.ok(honest(['Completed Docker', 'Pick one Docker idea, build a tiny image now'], 'Completed Docker and built a tiny image', 'well'));
  assert.ok(!honest(['Completed Docker', 'Built an image'], 'Completed Docker with great success, building strong skills', 'well'));
  assert.ok(!honest(["Didn't apply", 'Did not apply again'], 'Did apply again', 'wrong'));
  assert.ok(!honest(['Fought with my brother', 'Shouted at my brother'], 'Fought with my brother', 'wrong'), 'trouble stays whole');
  assert.ok(honest(['Late soya', 'Phir se late soya, reels dekhi'], 'Phir se late soya, reels dekhi', 'wrong'));
});

test('only sound groups are offered, each note once and in its own part', () => {
  const notes = [...n('Ran', 'Ran again', 'Swam'), { text: 'Ran late', bucket: 'wrong' as const }];
  assert.deepEqual(tidy(notes, [{ numbers: [2, 1, 1], text: 'ran again.' }, { numbers: [1, 3], text: 'Ran, swam' }]), [{ numbers: [1, 2], text: 'Ran again' }]);
  assert.deepEqual(tidy(notes, [{ numbers: [1, 4], text: 'Ran late' }, { numbers: [9], text: 'x' }, { numbers: [], text: 'x' }, { numbers: [3], text: 'Swam' }]), []);
});
