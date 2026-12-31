import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { addDays } from '../src/lib/dates.ts';
import { migrations } from './local-server.ts';

/** The real migrations, with a stand-in for pg_net that records questions and lets the test answer them. */
const db = new PGlite({ extensions: { pgcrypto } });
const id = (n: number) => `00000000-0000-0000-0000-00000000000${n}`;
const [ana, ben, cat] = [1, 2, 3].map(id);
let day = '';

async function as<T = Record<string, unknown>>(who: string, sql: string, args: unknown[] = []): Promise<T[]> {
  return db.transaction(async (tx) => {
    await tx.query("select set_config('test.uid', $1, true)", [who]);
    await tx.exec('set local role authenticated');
    return (await tx.query<T>(sql, args)).rows;
  });
}
const titles = async (who: string) => (await as<{ title: string }>(who, 'select title from leetcode_solves order by title')).map((r) => r.title);
const collect = async (who: string) => (await as<{ collect_leetcode: string }>(who, 'select collect_leetcode()'))[0].collect_leetcode;
const solve = (title: string, on: string, time = '12:00') => ({ title, titleSlug: title.toLowerCase().replaceAll(' ', '-'), timestamp: String(Date.parse(`${on}T${time}:00+05:30`) / 1000) });
/** Answers every question not yet answered. */
const reply = (list: object[], user: object | null = { username: 'x' }, status = 200) =>
  db.query('insert into net._http_response (id, status_code, content) select q.id, $1, $2 from net.asked q where not exists (select 1 from net._http_response h where h.id = q.id)', [
    status,
    JSON.stringify({ data: { matchedUser: user, recentAcSubmissionList: list } }),
  ]);
const later = () => db.exec("update leetcode_accounts set asked_at = asked_at - interval '1 minute'");

before(async () => {
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth; grant usage on schema auth to anon, authenticated;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    create schema net;
    create table net.asked (id bigserial primary key, body jsonb);
    create table net._http_response (id bigint primary key, status_code int, content text);
    create function net.http_post(url text, body jsonb, headers jsonb) returns bigint language sql as $$ insert into net.asked (body) values (body) returning id $$;
  `);
  for (const sql of migrations()) await db.exec(sql);
  day = (await db.query<{ d: string }>("select to_char((now() at time zone 'UTC')::date, 'YYYY-MM-DD') d")).rows[0].d;
  for (const [u, handle] of [[ana, 'ana'], [ben, 'ben'], [cat, 'cat']]) {
    await db.query('insert into auth.users values ($1)', [u]);
    await as(u, 'insert into profiles (id, handle, name) values ($1, $2, $2)', [u, handle]);
  }
});

test('a sync saves each problem once a day, on the day it was in India', async () => {
  await assert.rejects(as(ana, 'select sync_leetcode()'), /username first/);
  await as(ana, "select set_leetcode('ana_lc')");
  await as(ana, 'select sync_leetcode()');
  await as(ana, 'select sync_leetcode()');
  assert.equal((await db.query('select 1 from net.asked')).rows.length, 1, 'pressing twice asks once');
  assert.equal(await collect(ana), 'waiting');
  // 00:10 in India is still the evening before in UTC.
  await reply([solve('Two Sum', day, '00:10'), solve('Two Sum', day, '00:20'), solve('Three Sum', addDays(day, -1))]);
  assert.equal(await collect(ana), 'done');
  const rows = await as<{ title: string; day: string }>(ana, "select title, to_char(day, 'YYYY-MM-DD') as day from leetcode_solves order by title");
  assert.deepEqual(rows, [{ title: 'Three Sum', day: addDays(day, -1) }, { title: 'Two Sum', day }]);
});

test('a missing user or a refusal saves nothing', async () => {
  for (const [user, status] of [[null, 200], [{ username: 'x' }, 403]] as const) {
    await later();
    await as(ana, 'select sync_leetcode()');
    await reply([solve('Valid Anagram', day)], user, status);
    assert.equal(await collect(ana), 'failed');
  }
  assert.deepEqual(await titles(ana), ['Three Sum', 'Two Sum']);
});

test('the nightly job asks for everyone and saves what comes back', async () => {
  await as(ben, "select set_leetcode('ben_lc')");
  await db.exec('select leetcode_ask_everyone()');
  await reply([solve('Word Break', day)]);
  await db.exec('select leetcode_take()');
  assert.deepEqual(await titles(ben), ['Word Break']);
  assert.deepEqual(await titles(ana), ['Three Sum', 'Two Sum', 'Word Break'], 'everyone was asked');
});

test('a circle sees solves only through a report it can read', async () => {
  assert.deepEqual(await titles(cat), []);
  const [{ create_circle: c }] = await as<{ create_circle: string }>(ana, "select create_circle('Us', $1, 7)", [day]);
  await as(ana, 'select invite_person($1, $2)', [c, cat]);
  await as(cat, 'select answer_invite($1, true)', [c]);
  const [{ id: report }] = await as<{ id: string }>(ana, 'insert into reports (from_day, day) values ($1, $1) returning id', [day]);
  assert.deepEqual(await titles(cat), [], 'not before it is sent');
  await as(ana, 'select send_report($1, array[$2]::uuid[])', [report, c]);
  assert.deepEqual(await titles(cat), ['Two Sum', 'Word Break'], 'only the days of that report, not the day before');
});

test('nothing can be written by hand, and another name starts afresh', async () => {
  await assert.rejects(as(ana, "insert into leetcode_solves values ($1, 'x', 'x', $2)", [ana, day]), /permission denied/);
  await assert.rejects(as(ana, 'select leetcode_take(null)'), /permission denied/);
  await assert.rejects(as(ana, "select set_leetcode('not a name')"), /check constraint/);
  await as(ana, "select set_leetcode('ANA_LC')");
  assert.equal((await titles(ana)).length, 3, 'the same name in other letters keeps them');
  await as(ana, "select set_leetcode('')");
  assert.deepEqual(await titles(ana), []);
});
