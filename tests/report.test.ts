import assert from 'node:assert/strict';
import { test } from 'node:test';
import { arrange, bucketOf } from '../src/lib/sort.ts';
import {
  answerIn, blank, pledgeOf, circleDays, circleReports, dropMember, duePledge, fromV3, handleProblem, ME, openReport, pastReports, pledgeSlot, replan, reschedule, roll, search, sendTo, shareDay, stepsLeft, today, unsentReports, wins,
  type Circle, type State,
} from '../src/lib/store.ts';
import { seed } from '../src/lib/seed.ts';
import { addDays } from '../src/lib/dates.ts';
import { asMessage } from '../src/lib/message.ts';

test('messy text becomes a sorted report', () => {
  assert.deepEqual(arrange('went to the gym 3 times but skipped Friday. need to sleep earlier\n- finished chapter two'), [
    { text: 'Went to the gym 3 times', bucket: 'well' },
    { text: 'Skipped Friday', bucket: 'wrong' },
    { text: 'Need to sleep earlier', bucket: 'improve' },
    { text: 'Finished chapter two', bucket: 'well' },
  ]);
});

test('understands Hinglish', () => {
  assert.equal(bucketOf('2 din gym nahi gaya'), 'wrong');
  assert.equal(bucketOf('DSA revise karna hai'), 'improve');
  assert.equal(bucketOf('agle hafte jaldi uthunga'), 'improve');
  assert.equal(bucketOf('React ka auth samjha'), 'well');
});

test('negations that are wins, and regrets', () => {
  assert.equal(bucketOf('Did not skip'), 'wrong');
  assert.equal(bucketOf("Didn't skip a single day"), 'well');
  assert.equal(bucketOf('Did not miss a single workout'), 'well');
  assert.equal(bucketOf('Should have started earlier'), 'wrong');
});

const NOW = '2027-01-01';
const circle = (id: string, nextShare: string, every: number, more: Partial<Circle> = {}): Circle => ({
  id,
  name: id,
  members: [{ id: ME, role: 'admin', since: '2026-12-01' }],
  invited: [],
  nextShare,
  every,
  editors: 'admins',
  ...more,
});
const world = (...circles: Circle[]): State => replan({ ...blank(NOW), circles }, NOW);
const write = (s: State): State => ({ ...s, notes: [...s.notes, { id: `n${s.notes.length}`, reportId: openReport(s).id, text: 'x', bucket: 'well' }] });

test('share days repeat at the gap the circle picked', () => {
  assert.equal(shareDay(circle('a', '2027-01-17', 7), NOW), '2027-01-17');
  assert.equal(shareDay(circle('a', '2027-01-17', 10), '2027-01-18'), '2027-01-27');
  assert.equal(shareDay(circle('a', '2027-01-17', 15), '2027-01-18'), '2027-02-01');
});

test('one report, chosen circles, each opening on its own day', () => {
  let s = write(world(circle('friends', '2027-01-03', 7), circle('family', '2027-01-17', 14), circle('work', '2027-01-05', 7)));
  const id = openReport(s).id;
  s = sendTo(s, id, ['friends', 'family'], NOW);
  assert.deepEqual(openReport(s).to, { friends: '2027-01-03', family: '2027-01-17' });
  assert.equal(openReport(s).day, '2027-01-03');

  s = roll(s, '2027-01-04');
  const [friends, family, work] = s.circles;
  assert.equal(circleReports(s, friends, '2027-01-03', '2027-01-04').length, 1);
  assert.equal(circleReports(s, family, '2027-01-17', '2027-01-04').length, 0, 'not before its day');
  assert.equal(circleReports(s, family, '2027-01-17', '2027-01-17').length, 1);
  assert.deepEqual(circleDays(s, work, '2027-02-01'), [], 'a circle that was not chosen never sees it');
  assert.notEqual(openReport(s).id, id);
  assert.equal(openReport(s).day, '2027-01-05');
});

test('choosing only a later circle keeps the report open until then', () => {
  let s = write(world(circle('friends', '2027-01-03', 7), circle('family', '2027-01-17', 14)));
  const id = openReport(s).id;
  s = sendTo(s, id, ['family'], NOW);
  assert.equal(openReport(s).day, '2027-01-17');
  s = sendTo(s, id, [], NOW);
  assert.deepEqual([openReport(s).day, openReport(s).to], ['2027-01-03', {}]);
});

test('sharing on the day itself opens at once and starts the next report', () => {
  let s = write(world(circle('friends', NOW, 7)));
  s = sendTo(s, openReport(s).id, ['friends'], NOW);
  assert.equal(circleReports(s, s.circles[0], NOW, NOW).length, 1);
  assert.equal(openReport(s).day, '2027-01-08');
});

test('a report that never went out can still catch up', () => {
  let s = roll(write(world(circle('friends', '2027-01-03', 7))), '2027-01-05');
  const [late] = unsentReports(s);
  assert.equal(late.day, '2027-01-03');
  s = sendTo(s, late.id, ['friends'], '2027-01-05');
  assert.equal(circleReports(s, s.circles[0], '2027-01-03', '2027-01-05').length, 1);
  assert.deepEqual(unsentReports(s), []);
});

test('moving a share day moves what is waiting, not what is already open', () => {
  let s = write(world(circle('friends', '2027-01-03', 7)));
  s = roll(sendTo(s, openReport(s).id, ['friends'], NOW), '2027-01-04');
  s = write(s);
  s = sendTo(s, openReport(s).id, ['friends'], '2027-01-04');
  s = reschedule(s, 'friends', { nextShare: '2027-01-20', every: 10, editors: 'admins' }, '2027-01-04');
  assert.deepEqual(s.reports.map((r) => r.to.friends), ['2027-01-03', '2027-01-20']);
  assert.equal(openReport(s).day, '2027-01-20');
});

test('leaving takes your reports with you, and a circle always has an admin', () => {
  const since = '2026-12-01';
  let s = world(circle('team', '2027-01-03', 7, { members: [{ id: ME, role: 'admin', since }, { id: 'b', role: 'member', since: '2026-12-09' }, { id: 'a', role: 'member', since: '2026-12-05' }] }));
  s = { ...s, reports: [{ id: 'r', authorId: 'b', from: since, day: '2026-12-27', to: { team: '2026-12-27' } }, ...s.reports] };
  assert.equal(circleReports(s, s.circles[0], '2026-12-27', NOW).length, 1);
  assert.equal(circleReports(dropMember(s, 'team', 'b', NOW), dropMember(s, 'team', 'b', NOW).circles[0], '2026-12-27', NOW).length, 0);
  const left = dropMember(sendTo(write(s), openReport(s).id, ['team'], NOW), 'team', ME, NOW);
  assert.deepEqual(left.circles[0].members.map((m) => [m.id, m.role]), [['b', 'member'], ['a', 'admin']]);
  assert.deepEqual(openReport(left).to, {});
  assert.deepEqual(dropMember(world(circle('solo', NOW, 7)), 'solo', ME, NOW).circles, []);
});

test('a new member does not see what came before them', () => {
  const s = world(circle('team', '2027-01-03', 7, { members: [{ id: ME, role: 'member', since: '2026-12-30' }, { id: 'a', role: 'admin', since: '2026-12-01' }] }));
  const old = { ...s, reports: [{ id: 'r', authorId: 'a', from: '2026-12-21', day: '2026-12-27', to: { team: '2026-12-27' } }, ...s.reports] };
  assert.deepEqual(circleDays(old, old.circles[0], NOW), []);
});

test('IDs are unique and people can be found by ID or name', () => {
  const s = seed(NOW);
  assert.match(handleProblem(s, 'maya.chen'), /taken/);
  assert.match(handleProblem(s, 'No Spaces'), /letters/);
  assert.equal(handleProblem(s, 'my_id'), '');
  assert.equal(search(s, '@maya')[0].id, 'maya');
  assert.equal(search(s, 'okafor')[0].id, 'zuri');
  assert.deepEqual(search(s, 'm'), []);
});

test('notes from the one-circle version are kept', () => {
  const raw = JSON.stringify({ sample: false, notes: [{ id: 'a', memberId: 'me', text: 'Ran', bucket: 'well', end: '2026-12-27' }], todos: [{ id: 't', memberId: 'me', text: 'Call', doneEnd: undefined }] });
  const s = fromV3(raw, NOW)!;
  assert.deepEqual(pastReports(s).map((r) => r.day), ['2026-12-27']);
  assert.equal(s.todos.length, 1);
  assert.equal(fromV3(JSON.stringify({ sample: true, notes: [] }), NOW), null);
});

test('days add up across a month end', () => assert.equal(addDays('2026-12-28', 7), '2027-01-04'));

test('a kept to-do is enough to make a report, and counts as a win', () => {
  let s = blank('2026-03-01');
  const { id, day } = openReport(s);
  s = roll({ ...s, todos: [{ id: 't', text: 'Finish the MCP playlist', doneIn: id }, { id: 'u', text: 'Later' }] }, addDays(day, 1));
  assert.deepEqual(pastReports(s).map((r) => r.id), [id]);
  assert.equal(wins(s, id), 1);
  assert.equal(wins(s, openReport(s).id), 0, 'and it stays in the report it was ticked in');
  assert.match(asMessage(pastReports(s)[0], [], s.todos.slice(0, 1)), /Said it, did it\*\n• Finish the MCP playlist/);
});

test('one promise at a time, from one report to the next', () => {
  let s = write(blank('2026-03-01'));
  const first = openReport(s);
  assert.equal(stepsLeft(s), 'pick');
  assert.equal(pledgeSlot(s).home, first.id);
  const promise = (madeIn: string, set: string) => ({ id: `p-${madeIn}`, by: ME, madeIn, text: 'Phone off by 11', set });
  s = { ...s, pledges: [promise(first.id, first.day)] };
  assert.deepEqual([stepsLeft(s), duePledge(s)], [null, undefined]);

  s = write(roll(s, addDays(first.day, 1)));
  const second = openReport(s);
  assert.equal(duePledge(s)?.madeIn, first.id);
  assert.equal(stepsLeft(s), 'answer');
  s = { ...s, pledges: [{ ...s.pledges[0], answer: { in: second.id, kept: 'partly', why: 'Weekends' } }] };
  assert.deepEqual([stepsLeft(s), pledgeSlot(s)], ['pick', { home: second.id, atOnce: false }]);
  assert.match(asMessage(second, [], [], answerIn(s, second.id)), /I promised: Phone off by 11\*\nPartly. Weekends/);

  // The second one closes without a new promise. One made now belongs to it, to be answered in the third.
  s = roll(s, addDays(second.day, 1));
  assert.deepEqual(pledgeSlot(s), { home: second.id, atOnce: false });
  assert.equal(duePledge(s), undefined);
  assert.equal(stepsLeft({ ...s, pledges: [...s.pledges, promise(second.id, today())] }), null, 'made today, so not asked about today');
});

test('a first promise is lived and answered in the same report, and the next one follows it', () => {
  let s = blank(today());
  const open = openReport(s);
  assert.deepEqual(pledgeSlot(s), { home: open.id, atOnce: true }, 'nothing to live up to yet, so it begins now');
  const early = { id: 'a', by: ME, madeIn: open.id, text: 'Finish the course', set: today(), atOnce: true };
  s = { ...s, pledges: [early] };
  assert.equal(duePledge(s)?.id, 'a');
  assert.equal(stepsLeft(s), null, 'not asked about on the day it was made');
  s = { ...s, pledges: [{ ...early, set: addDays(today(), -2) }] };
  assert.equal(stepsLeft(s), 'answer');
  s = { ...s, pledges: [{ ...s.pledges[0], answer: { in: open.id, kept: 'yes', why: '' } }] };
  assert.deepEqual([stepsLeft(s), pledgeSlot(s)], ['pick', { home: open.id, atOnce: false }]);
  assert.equal(pledgeOf(s, open.id), undefined, 'the circle does not see it as the promise for next time');
});

test('someone with an ambition is asked about it once per report', () => {
  const s = { ...blank(today()), ambitions: { [ME]: { text: 'Become an AI engineer', shared: false } } };
  assert.equal(stepsLeft(s), 'closer');
  assert.equal(stepsLeft({ ...s, closer: { [openReport(s).id]: 'no' as const } }), 'pick');
});
