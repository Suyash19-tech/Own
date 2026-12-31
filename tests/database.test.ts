import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { addDays } from '../src/lib/dates.ts';
import { migrations } from './local-server.ts';

/** Runs the real migrations in an in-process Postgres, then acts as different signed-in people. */
const db = new PGlite({ extensions: { pgcrypto } });
const id = (n: number) => `00000000-0000-0000-0000-00000000000${n}`;
const [ana, ben, cat, dan] = [1, 2, 3, 4].map(id);
let day = '';

async function as<T = Record<string, unknown>>(who: string | null, sql: string, args: unknown[] = []): Promise<T[]> {
  return db.transaction(async (tx) => {
    await tx.query("select set_config('test.uid', $1, true)", [who ?? '']);
    await tx.exec(`set local role ${who ? 'authenticated' : 'anon'}`);
    return (await tx.query<T>(sql, args)).rows;
  });
}
const one = async (who: string, sql: string, args: unknown[] = []) => Object.values((await as(who, sql, args))[0])[0] as string;
const texts = async (who: string) => (await as<{ text: string }>(who, 'select text from notes order by text')).map((r) => r.text);
/** Lets days pass by moving everything into the past. */
const pass = (n: number) =>
  db.exec(`update circles set next_share = next_share - ${n}; update report_circles set opens_on = opens_on - ${n};
           update reports set day = day - ${n}, from_day = from_day - ${n}; update circle_members set since = since - ${n};`);

async function circle(admin: string, name: string, inDays: number, ...others: string[]) {
  const c = await one(admin, 'select create_circle($1, $2, 7)', [name, addDays(day, inDays)]);
  for (const o of others) {
    await as(admin, 'select invite_person($1, $2)', [c, o]);
    await as(o, 'select answer_invite($1, true)', [c]);
  }
  return c;
}
let written = 0;
/** An open report. Each starts on its own old day, since nobody can have two that start together. */
async function report(who: string, note: string) {
  const r = await one(who, 'insert into reports (from_day, day) values ($1, $2) returning id', [addDays(day, -100 * ++written), addDays(day, 7)]);
  await as(who, "insert into notes (report_id, text, bucket) values ($1, $2, 'wrong')", [r, note]);
  return r;
}

before(async () => {
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth; grant usage on schema auth to anon, authenticated;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  `);
  for (const sql of migrations()) await db.exec(sql);
  day = (await db.query<{ d: string }>("select to_char((now() at time zone 'UTC')::date, 'YYYY-MM-DD') d")).rows[0].d;
  for (const [u, handle] of [[ana, 'ana'], [ben, 'ben'], [cat, 'cat'], [dan, 'dan']]) {
    await db.query('insert into auth.users values ($1)', [u]);
    await as(u, 'insert into profiles (id, handle, name) values ($1, $2, $2)', [u, handle]);
  }
});

test('IDs are unique, and search shows people without listing them', async () => {
  await assert.rejects(as(dan, "update profiles set handle = 'ana' where id = $1", [dan]), /unique/);
  assert.deepEqual((await as(dan, "select * from search_people('@an')")).map((p) => p.handle), ['ana']);
  assert.equal((await as(dan, "select * from search_people('a')")).length, 0);
  assert.deepEqual((await as(dan, 'select handle from profiles')).map((p) => p.handle), ['dan'], 'no browsing strangers');
  await assert.rejects(as(null, "select * from search_people('ana')"), /permission denied/);
});

test('a report reaches only the chosen circles, and only from their share day', async () => {
  const friends = await circle(ana, 'Friends', 3, ben);
  const family = await circle(ana, 'Family', 5, cat);
  await circle(ana, 'Work', 3, dan);
  const r = await report(ana, 'secret');
  assert.deepEqual([await texts(ana), await texts(ben)], [['secret'], []], 'a draft is mine alone');

  await as(ana, 'select send_report($1, $2)', [r, [friends, family]]);
  assert.equal(await one(ben, 'select ready_count($1)', [friends]), 1);
  assert.deepEqual([await texts(ben), await texts(cat)], [[], []], 'ready is not open');

  await pass(3);
  assert.deepEqual([await texts(ben), await texts(cat), await texts(dan)], [['secret'], [], []]);
  await as(ben, "insert into reactions (report_id, circle_id, kind) values ($1, $2, 'push')", [r, friends]);
  await assert.rejects(as(dan, "insert into reactions (report_id, circle_id, kind) values ($1, $2, 'push')", [r, friends]), /row-level security/);
  await assert.rejects(as(ben, "insert into reactions (report_id, circle_id, kind) values ($1, $2, 'push')", [r, family]), /row-level security/);

  await pass(2);
  assert.deepEqual([await texts(cat), await texts(dan)], [['secret'], []]);
  assert.equal((await as(cat, 'select * from reactions')).length, 0, 'circles do not see each other');
  assert.deepEqual((await as(cat, 'select circle_id from report_circles')).map((x) => x.circle_id), [family]);
});

test('nobody can write as someone else or go around the functions', async () => {
  const r = await report(ben, 'mine');
  await assert.rejects(as(ana, "insert into notes (report_id, text, bucket) values ($1, 'x', 'well')", [r]), /row-level security/);
  assert.equal((await as(ana, "update notes set text = 'x' where report_id = $1 returning id", [r])).length, 0);
  await assert.rejects(as(ana, 'select send_report($1, $2)', [r, []]), /Not your report/);
  for (const sql of [
    `insert into circle_members (circle_id, user_id, role) select id, '${ben}', 'admin' from circles limit 1`,
    "update report_circles set opens_on = '2000-01-01'",
    "update circles set name = 'x'",
    `insert into reports (author_id, from_day, day) values ('${ana}', '2027-01-01', '2027-01-02')`,
  ])
    await assert.rejects(as(ben, sql), /permission denied/, sql);
});

test('admins run the circle, and leaving takes your reports with you', async () => {
  const c = await circle(ana, 'Team', 1, ben, cat);
  const r = await report(ben, 'from ben');
  await as(ben, 'select send_report($1, $2)', [r, [c]]);
  await pass(1);
  assert.ok((await texts(cat)).includes('from ben'));

  await assert.rejects(as(ben, 'select drop_member($1, $2)', [c, cat]), /Only admins/);
  await assert.rejects(as(ben, 'select invite_person($1, $2)', [c, dan]), /Only admins/);
  await assert.rejects(as(ben, 'select set_schedule($1, $2, 10)', [c, addDays(day, 9)]), /Only admins/);
  await as(ana, 'select drop_member($1, $2)', [c, ben]);
  assert.ok(!(await texts(cat)).includes('from ben'));
  assert.equal((await as(ben, 'select * from circles where id = $1', [c])).length, 0);

  await as(ana, 'select drop_member($1, $2)', [c, ana]);
  assert.equal(await one(cat, 'select role from circle_members where circle_id = $1', [c]), 'admin');
  await assert.rejects(as(cat, "select set_role($1, $2, 'member')", [c, cat]), /needs an admin/);
  await as(cat, 'select drop_member($1, $2)', [c, cat]);
  assert.equal((await db.query('select 1 from circles where id = $1', [c])).rows.length, 0);
});

test('newcomers see nothing older, and links still ask first', async () => {
  const c = await circle(ana, 'Open', 1, ben);
  const r = await report(ana, 'before dan');
  await as(ana, 'select send_report($1, $2)', [r, [c]]);
  await pass(2);
  const link = await one(ana, 'select make_invite_link($1)', [c]);
  await assert.rejects(as(dan, "select open_invite_link('guess')"), /no longer works/);
  await as(dan, 'select open_invite_link($1)', [link]);
  assert.equal((await as(dan, 'select * from circle_members where circle_id = $1 and user_id = $2', [c, dan])).length, 0);
  await as(dan, 'select answer_invite($1, true)', [c]);
  assert.ok((await texts(ben)).includes('before dan'));
  assert.ok(!(await texts(dan)).includes('before dan'));
});

test('moving a share day moves what is waiting', async () => {
  const c = await circle(ana, 'Moving', 4, ben);
  const r = await report(ana, 'waiting');
  await as(ana, 'select send_report($1, $2)', [r, [c]]);
  await as(ana, "select set_schedule($1, $2, 10, 'anyone')", [c, addDays(day, 2)]);
  await as(ben, 'select set_schedule($1, $2, 10)', [c, addDays(day, 1)]);
  await assert.rejects(as(ben, 'select set_schedule($1, $2, 10)', [c, addDays(day, -1)]), /passed/);
  await pass(1);
  assert.ok((await texts(ben)).includes('waiting'));
});

test('a promise is read with its report, the answer with the next one, and the plan by nobody else', async () => {
  const c = await circle(ana, 'Promises', 1, ben);
  const p = id(9);
  const second = await report(ana, 'second'); // starts earlier than the next one made, so it is the later report below
  const first = await report(ana, 'first');
  const promises = (who: string) => as<{ text: string }>(who, 'select text from promises where id = $1', [p]);
  const answers = (who: string) => as<{ kept: string }>(who, 'select kept from promise_answers where promise_id = $1', [p]);
  await as(ana, "select make_promise($1, $2, ' Phone off ')", [p, first]);
  await as(ana, "select plan_promise($1, 'tired', 'where it is', 'in bed', 'put it away')", [p]);
  await as(ana, 'select send_report($1, $2)', [first, [c]]);
  assert.equal((await promises(ben)).length, 0, 'not before its day');
  await as(ana, "select make_promise($1, $2, 'Phone off by 11')", [id(8), first]);

  await pass(1);
  assert.deepEqual((await promises(ben)).map((x) => x.text), ['Phone off by 11'], 'one per report, reworded until it opens');
  assert.equal((await as(ben, 'select * from promise_plans')).length, 0);
  assert.equal((await as(ana, 'select * from promise_plans')).length, 1);
  await assert.rejects(as(ana, "select make_promise($1, $2, 'Something easier')", [p, first]), /already read/);
  await assert.rejects(as(ana, 'select drop_promise($1)', [p]), /already read/);

  for (const sql of ["make_promise($1, $2, 'x')", "answer_promise($1, $2, 'yes', '')"]) await assert.rejects(as(ben, `select ${sql}`, [p, first]), /Not your/, sql);
  await assert.rejects(as(ben, "select plan_promise($1, '', '', 'a', 'b')", [p]), /Not your/);
  await assert.rejects(as(ben, "insert into promises (user_id, made_in, text) values ($1, $2, 'x')", [ben, first]), /permission denied/);
  await assert.rejects(as(ana, "select answer_promise($1, $2, 'yes', '')", [p, first]), /later report/);

  await as(ana, "select answer_promise($1, $2, 'yes', '')", [p, second]);
  await as(ana, "select answer_promise($1, $2, 'partly', 'weekends')", [p, second]);
  assert.equal((await answers(ben)).length, 0, 'the answer waits for its own report');
  assert.deepEqual((await answers(ana)).map((x) => x.kept), ['partly']);
  const other = await circle(ana, 'Elsewhere', 1, cat);
  await as(ana, 'select send_report($1, $2)', [second, [other]]);
  await pass(1);
  assert.equal((await answers(ben)).length, 0);
  assert.deepEqual([(await answers(cat)).length, (await promises(cat)).length], [1, 1], 'an answer comes with its promise');
});

test('what the agents suggested is only ever seen by the person it was for', async () => {
  await as(ana, "insert into suggestions (text, why) values ('Walk ten minutes', 'x')");
  assert.equal((await as(ana, 'select * from suggestions')).length, 1);
  assert.equal((await as(ben, 'select * from suggestions')).length, 0);
  await assert.rejects(as(null, 'select * from suggestions'), /permission denied/);
  await assert.rejects(as(ben, "insert into suggestions (user_id, text) values ($1, 'x')", [ana]), /permission denied/);
  await assert.rejects(as(ana, "update suggestions set text = 'y'"), /permission denied/);
  await assert.rejects(as(ana, "insert into suggestions (text) values (' ')"), /check constraint/);
});

test('friends read the tidied note, and never what it was made of', async () => {
  const c = await circle(ana, 'Tidy', 1, ben);
  const r = await report(ana, 'missed gym');
  const first = await one(ana, "select id from notes where report_id = $1", [r]);
  const second = await one(ana, "insert into notes (id, report_id, text, bucket) values (gen_random_uuid(), $1, 'missed gym again', 'wrong') returning id", [r]);
  const win = await one(ana, "insert into notes (id, report_id, text, bucket) values (gen_random_uuid(), $1, 'did the course', 'well') returning id", [r]);
  const todo = await one(ana, "insert into todos (id, text, done_in) values (gen_random_uuid(), 'build one thing', $1) returning id", [r]);
  const tidy = (who: string, n: string, words: string, notes: string[], todos: string[] = []) => as(who, 'select tidy_notes($1, $2, $3, $4, $5)', [n, r, words, notes, todos]);
  const [a, b, d] = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];

  await assert.rejects(tidy(ben, a, 'x', [first]), /Not your report/);
  await assert.rejects(tidy(ana, a, 'x', [first, win]), /different parts/);
  await assert.rejects(tidy(ana, a, 'x', []), /have changed/);
  await assert.rejects(as(ana, 'update notes set merged_into = $1 where id = $2', [win, first]), /permission denied/);

  await tidy(ana, a, 'missed gym twice', [first, second]);
  await tidy(ana, b, 'did the course and built one thing', [win], [todo]);
  await assert.rejects(tidy(ana, d, 'x', [first]), /have changed/, 'it is behind another one already');
  await as(ana, 'select send_report($1, $2)', [r, [c]]);
  await pass(1);
  const seen = async (who: string) => [
    ...(await as<{ text: string }>(who, 'select text from notes where report_id = $1 order by text', [r])),
    ...(await as<{ text: string }>(who, 'select text from todos where done_in = $1', [r])),
  ].map((x) => x.text);
  assert.deepEqual(await seen(ben), ['did the course and built one thing', 'missed gym twice']);
  assert.equal((await seen(ana)).length, 6, 'nothing I wrote is gone');

  await as(ana, 'update todos set done_in = null where id = $1', [todo]);
  assert.deepEqual(await seen(ben), ['did the course', 'missed gym twice'], 'no longer done, so no longer said');
  await as(ana, 'delete from notes where id = $1', [a]);
  assert.deepEqual(await seen(ben), ['did the course', 'missed gym', 'missed gym again']);
});
