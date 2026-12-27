import type { Circle, Pledge, State } from './store.ts';
import type { Bucket } from './sort.ts';
import { addDays, fromKey } from './dates.ts';

type Entry = Partial<Record<Bucket, string[]>> & { todos?: string[] };

const PEOPLE: [id: string, name: string, color: string][] = [
  ['maya', 'Maya Chen', '#ff9fd6'],
  ['leo', 'Leo Martins', '#ffd37a'],
  ['noah', 'Noah Kim', '#9fb4ff'],
  ['sara', 'Sara Haddad', '#ffb59a'],
  ['ines', 'Ines Costa', '#c9a6ff'],
  ['omar', 'Omar Farouk', '#8fe3ff'],
  ['zuri', 'Zuri Okafor', '#c4ec8c'],
  ['kenji', 'Kenji Mori', '#ffa3a3'],
  ['anna', 'Anna Lindqvist', '#ff9fd6'],
  ['diego', 'Diego Ramos', '#9fb4ff'],
];

/** Example people, circles and reports for first launch, so nothing starts out empty. */
export function seed(now: string): State {
  const sunday = addDays(now, (7 - fromKey(now).getDay()) % 7 || 7);
  const start = addDays(now, -60);
  const people = PEOPLE.map(([id, name, color]) => ({ id, name, color, handle: name.toLowerCase().replace(' ', '.') }));
  const members = (admin: string, ...rest: string[]) => [
    { id: admin, role: 'admin' as const, since: start },
    ...rest.map((id) => ({ id, role: 'member' as const, since: start })),
  ];
  const circles: Circle[] = [
    { id: 'c-friends', name: 'Close friends', members: members('me', 'maya', 'leo'), invited: ['anna'], nextShare: sunday, every: 7, editors: 'anyone' },
    { id: 'c-study', name: 'Study group', members: members('noah', 'me', 'sara', 'ines'), invited: [], nextShare: addDays(sunday, 3), every: 10, editors: 'admins' },
    { id: 'c-work', name: 'Work team', members: members('me', 'omar', 'zuri', 'kenji', 'maya'), invited: [], nextShare: addDays(sunday, 8), every: 15, editors: 'admins' },
    { id: 'c-run', name: 'Morning runners', members: members('ines', 'diego', 'zuri'), invited: ['me'], nextShare: sunday, every: 7, editors: 'admins' },
  ];
  const s: State = {
    sample: true,
    people: [{ id: 'me', name: 'You', handle: 'you', color: '#5ff5cf' }, ...people],
    circles,
    reports: [],
    notes: [],
    todos: [],
    reactions: {},
    pledges: [],
    ambitions: { me: { text: 'Work as a designer', shared: true }, maya: { text: 'Run a team without burning out', shared: true } },
    closer: {},
  };

  let n = 0;
  const add = (authorId: string, day: string, to: Record<string, string>, e: Entry): string => {
    const id = `sample-r${n++}`;
    s.reports.push({ id, authorId, from: addDays(day, -6), day, to });
    for (const bucket of ['well', 'wrong', 'improve'] as const) for (const text of e[bucket] ?? []) s.notes.push({ id: `sample-${n++}`, reportId: id, text, bucket });
    for (const text of e.todos ?? []) s.todos.push({ id: `sample-${n++}`, text, doneIn: id });
    return id;
  };
  const back = (weeks: number) => addDays(sunday, -7 * weeks);
  const friends = (weeks: number) => ({ 'c-friends': back(weeks) });
  const study = addDays(sunday, 3 - 10);
  const work = addDays(sunday, 8 - 15);

  add('me', back(5), friends(5), { well: ['Started the book'], wrong: ['Skipped every workout', 'Slept at 3 most nights', 'Left the report to the last day'], improve: ['Sleep before one'] });
  add('me', back(4), friends(4), { well: ['Two workouts', 'Report sent a day early'], wrong: ['No practice at all', 'Too much scrolling at night'], improve: ['Practise before opening the phone'] });
  add('me', back(3), friends(3), { well: ['Practised six times', 'Two workouts', 'Called home'], wrong: ['Missed two sessions', 'Slept late again'], improve: ['Set an alarm for sessions'], todos: ['Pay the rent'] });
  const before = add('me', back(2), friends(2), { well: ['Missed nothing', 'Finished the course chapter', 'Three workouts'], wrong: ['Did not apply anywhere'], improve: ['Send at least two applications'], todos: ['Return library books'] });
  const last = add('me', back(1), { ...friends(1), 'c-work': work > back(1) ? work : back(1) }, {
    well: ['Sent three applications', 'Drew the first screens of the project', 'Three workouts', 'Read 60 pages'],
    wrong: ['Practice fell off after Tuesday'],
    improve: ['Practise in the morning, before anything else', 'Keep Sunday free to rest'],
    todos: ['Update the résumé'],
  });

  const maya = add('maya', back(1), friends(1), { well: ['Asked for help and the launch went out', 'Two early nights'], wrong: ['Said yes to too many things'], improve: ['Pick two things a day and stop'] });
  const leo = add('leo', back(1), friends(1), { well: ['Ran 5 km twice'], wrong: ['Skipped the hard conversation again'], improve: ['Have it on Monday morning'] });
  const mayaBefore = add('maya', back(2), friends(2), { well: ['Finished the draft'], wrong: ['Worked through the weekend'], improve: ['Laptop stays shut on Sunday'] });
  add('noah', study, { 'c-study': study }, { well: ['Two mock tests done'], wrong: ['Still guessing on chapter six'], improve: ['Redo chapter six with someone'] });
  add('sara', study, { 'c-study': study }, { well: ['Read every morning'], wrong: ['Dropped the notes after day three'], improve: ['Five lines of notes, not a page'] });
  add('omar', work, { 'c-work': work }, { well: ['Closed the oldest ticket'], wrong: ['Found out about the delay too late'], improve: ['Ask for status on Wednesday, not Friday'] });
  add('leo', sunday, { 'c-friends': sunday }, { well: ['Had the conversation'] });

  add('me', sunday, {}, { well: ['Back to workouts after ten days'], wrong: ['Lost two evenings to scrolling'], improve: ['Keep the phone outside the bedroom'], todos: ['Send the paperwork'] });
  s.todos.push({ id: 'sample-t1', text: 'Send résumé to two places' }, { id: 'sample-t2', text: 'Book the dentist' });

  const promise = (madeIn: string, text: string, more: Partial<Pledge> = {}) => {
    const r = s.reports.find((x) => x.id === madeIn)!;
    s.pledges.push({ id: `sample-${n++}`, by: r.authorId, madeIn, text, set: r.day, ...more });
  };
  promise(before, 'Send at least two applications', { answer: { in: last, kept: 'yes', why: 'Did it first thing on Monday' } });
  promise(mayaBefore, 'Laptop stays shut on Sunday', { answer: { in: maya, kept: 'partly', why: 'Opened it once, late in the evening' } });
  promise(maya, 'Pick two things a day and stop');
  promise(leo, 'Have the hard conversation on Monday');
  promise(last, 'Practise before opening the phone', {
    plan: { obstacle: 'I reach for the phone as soon as I wake up', hands: 'Where the phone sleeps', when: 'I wake up and reach for the phone', then: 'leave it in the kitchen and sit down to practise' },
  });

  const mine = s.reports.filter((r) => r.authorId === 'me' && r.day < sunday);
  s.closer = Object.fromEntries(mine.map((r, i) => [r.id, (['no', 'no', 'partly', 'partly', 'yes'] as const)[i]]));
  s.reactions[`${last}@c-friends`] = { strong: ['maya', 'leo'], proud: ['leo'] };
  s.reactions[`${maya}@c-friends`] = { push: ['leo'] };
  return s;
}
