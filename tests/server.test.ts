import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { addDays } from '../src/lib/dates.ts';
import { history } from '../src/lib/history.ts';
import { server, type Server } from '../src/lib/server.ts';
import { answerIn, blank, circleDays, circleReports, duePledge, idInPlaceOf, myInvites, notesOf, openReport, pastReports, pledgeOf, readyCount, risingIds, shareDay, tidied, today, untidied, wins, writtenIn, type State } from '../src/lib/store.ts';
import { localServer, migrations } from './local-server.ts';

let host: Awaited<ReturnType<typeof localServer>>;
let ana: Server;
let ben: Server;
const now = today();
const note = (text: string, bucket: 'well' | 'wrong' | 'improve' = 'well', id: string = crypto.randomUUID()) => ({ id, reportId: '', text, bucket });
const see = async (s: Server) => (await s.load(now)) as State;

async function join(handle: string) {
  const db = createClient(host.url, 'test', { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await db.auth.signUp({ email: `${handle}@example.test`, password: crypto.randomUUID() });
  assert.equal(error, null);
  return server(db, data.user!.id);
}

before(async () => {
  host = await localServer();
  [ana, ben] = [await join('ana'), await join('ben')];
  await ben.createProfile('Ben', 'ben');
});
after(() => host.close());

test('a new person picks an ID, and older notes from the browser come along', async () => {
  assert.equal(await ana.load(now), null);
  await assert.rejects(ana.createProfile('Ana', 'ben'), { code: '23505' });
  await ana.createProfile('Ana', 'ana');
  const old = blank(now);
  old.notes = [{ ...note('from before'), reportId: openReport(old).id }];
  old.todos = [{ id: 'x', text: 'call home' }];
  await ana.bring(old);
  const s = await see(ana);
  assert.deepEqual([s.people[0].id, s.people[0].handle], ['me', 'ana']);
  assert.deepEqual(notesOf(s, openReport(s).id).map((n) => n.text), ['from before']);
  assert.deepEqual(s.todos.map((t) => t.text), ['call home']);
});

test('two people, one circle, from invite to reaction', async () => {
  const [found] = await ana.search('@be');
  assert.deepEqual(Object.keys(found).sort(), ['color', 'handle', 'id', 'name'], 'nothing private in a search');
  const c = await ana.createCircle('Us', [found.id], now, 7);
  assert.equal(myInvites(await see(ben))[0].name, 'Us');
  await ben.answer(c, true);

  const [first, second] = risingIds(2);
  await ben.addNotes(openReport(await see(ben)), [note('slept early', 'well', first), note('skipped gym', 'wrong', second)]);
  assert.equal(circleDays(await see(ana), (await see(ana)).circles[0], now).length, 0);
  await ben.send(openReport(await see(ben)), [c]);

  let a = await see(ana);
  const [r] = circleReports(a, a.circles[0], now, now);
  assert.deepEqual(notesOf(a, r.id).map((n) => n.text), ['slept early', 'skipped gym']);
  assert.equal(a.people.find((p) => p.id === r.authorId)?.name, 'Ben');
  assert.equal(readyCount(a, a.circles[0], now), 1);
  await ana.react(`${r.id}@${c}`, 'push', true);
  await ana.react(`${r.id}@${c}`, 'push', true);

  const b = await see(ben);
  assert.equal(pastReports(b)[0].id, r.id, 'sent on the day, so the next one has begun');
  assert.equal(openReport(b).from, addDays(now, 1));
  assert.equal(b.reactions[`${r.id}@${c}`].push!.length, 1);
  await ana.react(`${r.id}@${c}`, 'push', false);
  assert.deepEqual((await see(ben)).reactions, {});

  await ana.setSchedule(c, addDays(now, 10), 10, 'anyone');
  a = await see(ana);
  assert.equal(shareDay(a.circles[0], addDays(now, 1)), addDays(now, 10));
  assert.equal(openReport(a).day, addDays(now, 10));
  const { rows } = await host.db.query<{ d: string }>('select to_char(day, $2) d from reports where id = $1', [openReport(a).id, 'YYYY-MM-DD']);
  assert.equal(rows[0].d, addDays(now, 10), 'the database closes it on the same day the app says');
});

test('edits and to-dos are kept', async () => {
  let s = await see(ana);
  const n = note('sleep before one', 'well');
  await ana.addNotes(openReport(s), [n]);
  await ana.moveNote(n.id, 'improve');
  await ana.tick(s.todos[0].id, openReport(s));
  s = await see(ana);
  assert.equal(s.notes.find((x) => x.id === n.id)?.bucket, 'improve');
  assert.equal(s.todos[0].doneIn, openReport(s).id);
  await ana.tick(s.todos[0].id, null);
  await ana.removeNote(n.id);
  s = await see(ana);
  assert.equal(s.todos[0].doneIn, undefined);
  assert.ok(!s.notes.some((x) => x.id === n.id));
});

test('two devices starting the same report end up in one', async () => {
  const cat = await join('cat');
  await cat.createProfile('Cat', 'cat');
  const [phone, laptop] = [openReport(await see(cat)), openReport(await see(cat))];
  assert.notEqual(phone.id, laptop.id);
  await cat.addNotes(phone, [note('one')]);
  await cat.addNotes(laptop, [note('two')]);
  const s = await see(cat);
  assert.deepEqual(notesOf(s, openReport(s).id).map((n) => n.text), ['one', 'two']);
});

test('a link stays the same until it runs out, and only invites', async () => {
  const s = await see(ana);
  const c = s.circles[0].id;
  const link = await ana.inviteLink(c);
  assert.equal(await ana.inviteLink(c), link);
  await assert.rejects(ben.inviteLink(c), { message: 'Only admins can do this' });
  const dan = await join('dan');
  await dan.createProfile('Dan', 'dan');
  await dan.openLink(link);
  const d = await see(dan);
  assert.equal(myInvites(d)[0].id, c);
  assert.deepEqual(d.notes, []);
});

test('a promise, its plan and its answer make the round trip', async () => {
  const eve = await join('eve');
  await eve.createProfile('Eve', 'eve');
  const p = crypto.randomUUID();
  const plan = { obstacle: 'tired', hands: 'where it is', when: 'in bed', then: 'put it away' };
  await eve.pledge(p, openReport(await see(eve)), 'Phone off by 11');
  await eve.planPledge(p, plan);
  assert.equal(duePledge(await see(eve)), undefined, 'it begins with the next report');
  await host.db.query('update reports set day = day - 30, from_day = from_day - 30 where author_id = $1', [eve.uid]);
  let s = await see(eve);
  assert.deepEqual([duePledge(s)?.text, duePledge(s)?.plan], ['Phone off by 11', plan]);
  await eve.answerPledge(p, openReport(s), 'no', 'forgot');
  s = await see(eve);
  assert.deepEqual(answerIn(s, openReport(s).id)?.answer, { in: openReport(s).id, kept: 'no', why: 'forgot' });
});

test('an ambition is mine until I show it, and a first promise begins at once', async () => {
  const [gia, hal] = [await join('gia'), await join('hal')];
  await gia.createProfile('Gia', 'gia');
  await hal.createProfile('Hal', 'hal');
  const c = await gia.createCircle('Duo', [hal.uid], addDays(now, 5), 7);
  await gia.setAmbition('Become an AI engineer', true);
  assert.deepEqual((await see(hal)).ambitions, {}, 'an invite does not open it');
  await hal.answer(c, true);
  assert.deepEqual((await see(hal)).ambitions, { [gia.uid]: { text: 'Become an AI engineer', shared: true } });
  await gia.setAmbition('Become an AI engineer', false);
  assert.deepEqual((await see(hal)).ambitions, {});

  const open = openReport(await see(gia));
  await gia.setCloser(open, 'no');
  await gia.setCloser(open, 'partly');
  const p = crypto.randomUUID();
  await gia.pledge(p, open, 'Finish the course', true);
  let s = await see(gia);
  assert.deepEqual([s.closer, duePledge(s)?.text], [{ [open.id]: 'partly' }, 'Finish the course']);
  await assert.rejects(hal.setCloser(open, 'yes'));
  await gia.answerPledge(p, openReport(s), 'yes', '');
  await gia.pledge(crypto.randomUUID(), openReport(s), 'Build something with it');
  s = await see(gia);
  assert.deepEqual([answerIn(s, open.id)?.text, pledgeOf(s, open.id)?.text], ['Finish the course', 'Build something with it']);
  await gia.setAmbition('', false);
  assert.deepEqual((await see(gia)).ambitions, {});
});

test('running 0003 lets an open first promise begin, and leaves the others alone', async () => {
  const old = await localServer(0, migrations().slice(0, 2));
  const db = createClient(old.url, 'test', { auth: { persistSession: false, autoRefreshToken: false } });
  const { data } = await db.auth.signUp({ email: 'y@example.test', password: crypto.randomUUID() });
  const me = server(db, data.user!.id);
  await me.createProfile('Ivy', 'ivy');
  let s = await see(me);
  assert.equal(s.noAmbition, true);
  const p = crypto.randomUUID();
  await me.pledge(p, openReport(s), 'Finish the course');
  await old.db.exec(migrations()[2]);
  s = await see(me);
  assert.deepEqual([s.noAmbition, duePledge(s)?.id], [false, p]);
  old.close();
});

test('the app still opens while the database has no promises yet', async () => {
  const old = await localServer(0, migrations().slice(0, 1));
  const db = createClient(old.url, 'test', { auth: { persistSession: false, autoRefreshToken: false } });
  const { data } = await db.auth.signUp({ email: 'x@example.test', password: crypto.randomUUID() });
  const me = server(db, data.user!.id);
  await me.createProfile('Fay', 'fay');
  const s = await see(me);
  assert.deepEqual([s.pledges, s.noPledges], [[], true]);
  old.close();
});

test('tidying up is kept, can be done again, and goes back to the first words', async () => {
  const kim = await join('kim');
  await kim.createProfile('Kim', 'kim');
  const [a, b, c] = risingIds(3);
  const r = openReport(await see(kim));
  await kim.addNotes(r, [note('swam', 'well', a), note('did SQL', 'well', b), note('did SQL again', 'well', c)]);
  const start = await see(kim);
  const shown = (s: State) => notesOf(s, r.id).map((n) => n.text);
  const x = idInPlaceOf(start, [a, b]);
  assert.ok(x > a.slice(0, 24) && x < b, 'its id sorts where the first one did');
  const y = idInPlaceOf({ ...start, notes: [note('', 'well', x)] }, [x, c]);
  const one = { notes: [a, b], todos: [], bucket: 'well' as const, text: 'swam and did SQL' };
  const two = { notes: [x, c], todos: [], bucket: 'well' as const, text: 'swam, did SQL twice' };

  await kim.tidy(x, r.id, one);
  let s = await see(kim);
  assert.deepEqual(shown(s), ['swam and did SQL', 'did SQL again'], 'it stands where the first one stood');
  assert.deepEqual(shown(tidied(start, r.id, x, one)), shown(s), 'the app shows the same before it is saved');
  await kim.tidy(y, r.id, two);
  assert.deepEqual(shown(tidied(s, r.id, y, two)), ['swam, did SQL twice']);
  s = await see(kim);
  assert.deepEqual(shown(s), ['swam, did SQL twice']);
  assert.deepEqual(writtenIn(s, r.id).map((n) => n.text), ['swam', 'did SQL', 'did SQL again']);
  assert.deepEqual([wins(s, r.id), history(s)[0].well.length, s.noTidy], [3, 3, false], 'no win is lost, and the agents read the first words');

  await kim.removeNote(y);
  assert.deepEqual(shown(await see(kim)), ['swam', 'did SQL', 'did SQL again']);
  assert.deepEqual(shown(untidied(s, y)), ['swam', 'did SQL', 'did SQL again']);
});

test('without 0006 everything works but tidying', async () => {
  const old = await localServer(0, migrations().slice(0, 5));
  const db = createClient(old.url, 'test', { auth: { persistSession: false, autoRefreshToken: false } });
  const { data } = await db.auth.signUp({ email: 'z@example.test', password: crypto.randomUUID() });
  const me = server(db, data.user!.id);
  await me.createProfile('Lea', 'lea');
  await me.addNotes(openReport(await see(me)), [note('ran')]);
  const s = await see(me);
  assert.deepEqual([s.noTidy, notesOf(s, openReport(s).id).length], [true, 1]);
  old.close();
});
