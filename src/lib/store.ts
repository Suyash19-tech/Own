import { useSyncExternalStore } from 'react';
import { addDays, dayKey } from './dates.ts';
import { arrange, type Bucket } from './sort.ts';
import { seed } from './seed.ts';
import type { Server } from './server.ts';
import { toast } from './toast.ts';

export type Reaction = 'strong' | 'proud' | 'push' | 'same' | 'honest';

export interface Person {
  id: string;
  name: string;
  /** unique on the platform, shown as @handle */
  handle: string;
  color: string;
}

export interface Member {
  id: string;
  role: 'admin' | 'member';
  /** they see reports from this day on, never older ones */
  since: string;
}

export interface Circle {
  id: string;
  name: string;
  members: Member[];
  /** asked to join, not answered yet */
  invited: string[];
  /** a share day; it repeats every `every` days after this */
  nextShare: string;
  every: number;
  editors: 'admins' | 'anyone';
}

/** One stretch of my diary. It is written once and can go to several circles, each opening it on its own share day. */
export interface Report {
  id: string;
  authorId: string;
  from: string;
  /** the day it closes: the first share day among the circles it goes to */
  day: string;
  /** circle id → the day that circle can read it. Empty means nobody can. */
  to: Record<string, string>;
}

export interface Note {
  id: string;
  reportId: string;
  text: string;
  bucket: Bucket;
  /** the tidied note that is shown in its place. Only I ever get to see these */
  into?: string;
}

export interface Todo {
  id: string;
  text: string;
  /** the day it was written down */
  set?: string;
  /** the report it was ticked off in */
  doneIn?: string;
  /** the tidied note that is shown in its place */
  into?: string;
}

export type Kept = 'yes' | 'partly' | 'no';
/** What to do when the obstacle shows up. */
export interface Plan {
  obstacle: string;
  /** the part of it that is in my hands */
  hands: string;
  when: string;
  then: string;
}
/**
 * One promise per report, answered in the next. With nothing to live up to yet, waiting for the next report would waste
 * a week, so that one begins at once and is answered in the report it was made in.
 */
export interface Pledge {
  id: string;
  by: string;
  madeIn: string;
  text: string;
  /** the day it was made */
  set: string;
  atOnce?: boolean;
  plan?: Plan;
  answer?: { in: string; kept: Kept; why: string };
}

/** What someone is really working towards. It outlasts the promises. */
export interface Ambition {
  text: string;
  /** shown to their circles */
  shared: boolean;
}

/** A LeetCode problem someone got accepted, once per day. */
export interface Solve {
  by: string;
  slug: string;
  title: string;
  day: string;
}

export interface State {
  sample: boolean;
  /** everyone known to this app, me first */
  people: Person[];
  circles: Circle[];
  reports: Report[];
  notes: Note[];
  todos: Todo[];
  /** `${reportId}@${circleId}` → who reacted, by reaction. Kept per circle so circles never see each other. */
  reactions: Record<string, Partial<Record<Reaction, string[]>>>;
  pledges: Pledge[];
  /** by person: mine, and those friends chose to show */
  ambitions: Record<string, Ambition>;
  /** report id → whether it brought me closer. Only I see these. */
  closer: Record<string, Kept>;
  /** the database has no place for promises yet: 0002_promises.sql has not been run */
  noPledges?: boolean;
  /** nor for ambitions, or promises that begin at once: 0003_ambition.sql has not been run */
  noAmbition?: boolean;
  /** mine, and those in reports I can read. Accounts only. */
  solves?: Solve[];
  /** my LeetCode account, and when it was last checked */
  leetcode?: { username: string; synced?: string };
  /** 0004_leetcode.sql has not been run */
  noLeetcode?: boolean;
  /** 0006_tidy.sql has not been run */
  noTidy?: boolean;
  /** circle id → how many are ready for its next share day. Only the server knows, as waiting reports are hidden. */
  ready?: Record<string, number>;
}

export const ME = 'me';
export const COLORS = ['#ff9fd6', '#ffd37a', '#9fb4ff', '#ffb59a', '#c9a6ff', '#8fe3ff', '#c4ec8c', '#ffa3a3'];
export const today = () => dayKey(new Date());
const max = (a: string, b: string) => (a > b ? a : b);
const min = (days: string[]) => days.reduce((a, b) => (a < b ? a : b));

/* ---------- reading ---------- */

export const person = (s: State, id: string): Person => s.people.find((p) => p.id === id) ?? { id, name: 'Someone', handle: '', color: '#c9cfe8' };
export const member = (c: Circle, id: string) => c.members.find((m) => m.id === id);
export const myCircles = (s: State) => s.circles.filter((c) => member(c, ME));
export const myInvites = (s: State) => s.circles.filter((c) => c.invited.includes(ME));
export const isAdmin = (c: Circle) => member(c, ME)?.role === 'admin';
export const canSchedule = (c: Circle) => isAdmin(c) || (c.editors === 'anyone' && !!member(c, ME));

/** The circle's first share day on or after a given day. */
export function shareDay(c: Pick<Circle, 'nextShare' | 'every'>, from: string): string {
  let d = c.nextShare;
  while (d < from) d = addDays(d, c.every);
  return d;
}

/** The notes a report shows. */
export const notesOf = (s: State, reportId: string) => s.notes.filter((n) => n.reportId === reportId && !n.into);
/** What a tidied note was made of. Nothing for any other note. */
export const madeOf = (s: State, noteId: string) => ({ notes: s.notes.filter((n) => n.into === noteId), todos: s.todos.filter((t) => t.into === noteId) });
/** The notes as they were first written, whatever was tidied since. For counting, and for the agents. */
export function writtenIn(s: State, reportId: string): Note[] {
  const tidied = new Set([...s.notes, ...s.todos].map((x) => x.into));
  return s.notes.filter((n) => n.reportId === reportId && !tidied.has(n.id));
}
export const doneIn = (s: State, reportId: string) => s.todos.filter((t) => t.doneIn === reportId);
/** The ticked to-dos a report shows. */
export const doneShown = (s: State, reportId: string) => doneIn(s, reportId).filter((t) => !t.into);
/** Good notes, plus everything I said I would do and did. Tidying up does not make them fewer. */
export const wins = (s: State, reportId: string) => writtenIn(s, reportId).filter((n) => n.bucket === 'well').length + doneIn(s, reportId).length;
/** The promise a report makes for the next one, or the one that began in it. */
export const pledgeOf = (s: State, reportId: string, atOnce = false) => s.pledges.find((p) => p.madeIn === reportId && !!p.atOnce === atOnce);
/** The promise answered in a report. */
export const answerIn = (s: State, reportId: string) => s.pledges.find((p) => p.answer?.in === reportId);
/** The problems solved during a report, each counted once. */
export function solvedIn(s: State, reportId: string): Solve[] {
  const r = s.reports.find((x) => x.id === reportId);
  if (!r) return [];
  const bySlug = new Map((s.solves ?? []).filter((x) => x.by === r.authorId && x.day >= r.from && x.day <= r.day).map((x) => [x.slug, x]));
  return [...bySlug.values()];
}
export const isEmpty = (s: State, reportId: string) =>
  !solvedIn(s, reportId).length && !notesOf(s, reportId).length && !doneIn(s, reportId).length && !s.pledges.some((p) => p.madeIn === reportId) && !answerIn(s, reportId);
export const isSent = (r: Report) => Object.keys(r.to).length > 0;

const mine = (s: State) => s.reports.filter((r) => r.authorId === ME);
/** The report I am writing now. */
export const openReport = (s: State): Report => mine(s).at(-1)!;
/** My finished reports with something in them, newest first. */
export const pastReports = (s: State): Report[] =>
  mine(s)
    .slice(0, -1)
    .filter((r) => !isEmpty(s, r.id))
    .reverse();
/** The promise I am living with: begun before now, and not answered before the report I am writing. */
export function duePledge(s: State): Pledge | undefined {
  const open = openReport(s).id;
  return s.pledges.filter((p) => p.by === ME && (p.atOnce || p.madeIn !== open) && (!p.answer || p.answer.in === open)).at(-1);
}
/** The report a new promise belongs to, and whether it begins at once. */
export interface Slot {
  home: string;
  atOnce: boolean;
}
/**
 * Where a promise made during the week goes. It should begin now, not in a week: if the last report closed without one,
 * it goes there, and if there is no earlier report, it begins at once.
 */
export function pledgeSlot(s: State): Slot {
  const open = openReport(s);
  const [last] = pastReports(s);
  const free = !duePledge(s) && !pledgeOf(s, open.id);
  if (free && last && !pledgeOf(s, last.id)) return { home: last.id, atOnce: false };
  return { home: open.id, atOnce: free && !last && open.day > today() && !s.noAmbition };
}
/** What is still open before a report goes out. */
export function stepsLeft(s: State): 'closer' | 'answer' | 'pick' | null {
  return s.ambitions[ME] && !s.closer[openReport(s).id] ? 'closer' : promiseLeft(s);
}
/** The same, for the promise alone. One made today has had no time to be kept, so it waits. */
export function promiseLeft(s: State): 'answer' | 'pick' | null {
  if (s.noPledges) return null;
  const due = duePledge(s);
  if (due && !due.answer) return due.set < today() ? 'answer' : null;
  return pledgeOf(s, openReport(s).id) ? null : 'pick';
}
/** Finished, but never sent to anyone. */
export const unsentReports = (s: State): Report[] => (myCircles(s).length ? pastReports(s).filter((r) => !isSent(r)) : []);

/** Days on which a circle opened reports, newest first. New members do not see what came before them. */
export function circleDays(s: State, c: Circle, now: string): string[] {
  const since = member(c, ME)?.since;
  if (!since) return [];
  const days = s.reports.filter((r) => member(c, r.authorId)).map((r) => r.to[c.id]);
  return [...new Set(days.filter((d) => d && d <= now && d >= since))].sort().reverse();
}
/** What a circle can read on one of its days. Nothing before that day, and nothing from people who have left. */
export const circleReports = (s: State, c: Circle, day: string, now: string): Report[] =>
  circleDays(s, c, now).includes(day) ? s.reports.filter((r) => r.to[c.id] === day && member(c, r.authorId)) : [];

/** How many people have a report waiting for that share day, if it can be known. */
export const readyCount = (s: State, c: Circle, day: string): number | undefined =>
  s.ready ? (day === shareDay(c, today()) ? s.ready[c.id] : undefined) : c.members.filter((m) => s.reports.some((r) => r.authorId === m.id && r.to[c.id] === day)).length;

/** Registered people by ID or name. Only the name and ID are ever shown. */
export function search(s: State, text: string): Person[] {
  const q = text.trim().toLowerCase().replace(/^@/, '');
  if (q.length < 2) return [];
  const rank = (p: Person) => (p.handle === q ? 0 : p.handle.startsWith(q) ? 1 : 2);
  return s.people
    .filter((p) => p.id !== ME && (p.handle.includes(q) || p.name.toLowerCase().includes(q)))
    .sort((a, b) => rank(a) - rank(b))
    .slice(0, 6);
}

/** Notes written together can get the very same timestamp. Rising ids keep them in the order they were written. */
export const risingIds = (n: number) => Array.from({ length: n }, () => crypto.randomUUID() as string).sort();

/** An id for the note that takes the place of these. It sorts right where the first one did, also when their timestamps are the same. */
export function idInPlaceOf(s: State, notes: string[]): string {
  const id: string = crypto.randomUUID();
  const first = s.notes.find((n) => notes.includes(n.id));
  return first ? first.id.slice(0, 24) + id.slice(24) : id;
}

/** Notes and ticked to-dos to be read as one. */
export interface Merge {
  notes: string[];
  todos: string[];
  bucket: Bucket;
  text: string;
}
/** Puts one note in place of others, which stay behind it. Tidying a tidied note takes along what that was made of. */
export function tidied(s: State, reportId: string, id: string, m: Merge): State {
  const old = m.notes.filter((n) => [...s.notes, ...s.todos].some((x) => x.into === n));
  const at = s.notes.findIndex((n) => m.notes.includes(n.id));
  const goes = (x: { id: string; into?: string }, ids: string[]) => ids.includes(x.id) || (!!x.into && old.includes(x.into));
  const notes = s.notes.map((n) => (goes(n, m.notes) ? { ...n, into: id } : n));
  notes.splice(at < 0 ? notes.length : at, 0, { id, reportId, text: m.text, bucket: m.bucket });
  return { ...s, notes: notes.filter((n) => !old.includes(n.id)), todos: s.todos.map((t) => (goes(t, m.todos) ? { ...t, into: id } : t)) };
}
/** Takes a tidied note away, which brings back what it was made of. */
export const untidied = (s: State, id: string): State => ({
  ...s,
  notes: s.notes.filter((n) => n.id !== id).map((n) => (n.into === id ? { ...n, into: undefined } : n)),
  todos: s.todos.map((t) => (t.into === id ? { ...t, into: undefined } : t)),
});

/* ---------- keeping the open report in step with the circles ---------- */

function plan(s: State, chosen: string[], earliest: string, fallback: string): string {
  const all = myCircles(s);
  const go = chosen.length ? all.filter((c) => chosen.includes(c.id)) : all;
  return go.length ? min(go.map((c) => shareDay(c, earliest))) : fallback;
}

const patchReport = (s: State, id: string, patch: Partial<Report>): State => ({ ...s, reports: s.reports.map((r) => (r.id === id ? { ...r, ...patch } : r)) });

/** Closes my report once its day has come and starts the next one. */
export function roll(s: State, now: string): State {
  const cur = mine(s).at(-1);
  if (cur && (cur.day > now || (cur.day === now && !isSent(cur)))) return s;
  const from = cur ? addDays(cur.day, 1) : now;
  const day = plan(s, [], max(now, from), addDays(max(now, from), 6));
  if (cur && !isSent(cur) && isEmpty(s, cur.id)) return patchReport(s, cur.id, { day });
  return { ...s, reports: [...s.reports, { id: crypto.randomUUID(), authorId: ME, from, day, to: {} }] };
}

/** After circles change: the open report closes on the right day and is addressed only to circles I am still in. */
export function replan(s: State, now: string): State {
  const cur = openReport(s);
  const earliest = max(now, cur.from);
  const to = Object.fromEntries(
    myCircles(s)
      .filter((c) => cur.to[c.id])
      .map((c) => [c.id, shareDay(c, earliest)]),
  );
  return patchReport(s, cur.id, { to, day: plan(s, Object.keys(to), earliest, max(cur.day, earliest)) });
}

/** Addresses a report to circles. An empty list takes it back. */
export function sendTo(s: State, reportId: string, circleIds: string[], now: string): State {
  const r = s.reports.find((x) => x.id === reportId && x.authorId === ME);
  if (!r) return s;
  const go = myCircles(s).filter((c) => circleIds.includes(c.id));
  if (r.id === openReport(s).id) {
    const earliest = max(now, r.from);
    const to = Object.fromEntries(go.map((c) => [c.id, shareDay(c, earliest)]));
    return roll(patchReport(s, r.id, { to, day: plan(s, circleIds, earliest, r.day) }), now);
  }
  // A late one joins the share day it missed, if there was one while I was in the circle.
  const to = Object.fromEntries(
    go.map((c) => {
      const next = shareDay(c, now);
      const last = addDays(next, -c.every);
      return [c.id, last >= r.day && last >= member(c, ME)!.since ? last : next];
    }),
  );
  return patchReport(s, r.id, { to });
}

/** Moves a circle's next share day, along with everything already waiting for it. */
export function reschedule(s: State, circleId: string, patch: Pick<Circle, 'nextShare' | 'every' | 'editors'>, now: string): State {
  const next: State = {
    ...s,
    circles: s.circles.map((c) => (c.id === circleId ? { ...c, ...patch } : c)),
    reports: s.reports.map((r) => (r.to[circleId] > now ? { ...r, to: { ...r.to, [circleId]: patch.nextShare } } : r)),
  };
  return replan(next, now);
}

/** Takes someone out. A circle never goes without an admin, and disappears with its last member. */
export function dropMember(s: State, circleId: string, id: string, now: string): State {
  const circles = s.circles.flatMap((c) => {
    if (c.id !== circleId) return [c];
    let members = c.members.filter((m) => m.id !== id);
    if (!members.length) return [];
    if (!members.some((m) => m.role === 'admin')) {
      const oldest = min(members.map((m) => m.since));
      const heir = members.find((m) => m.since === oldest)!;
      members = members.map((m) => (m === heir ? { ...m, role: 'admin' as const } : m));
    }
    return [{ ...c, members }];
  });
  return replan({ ...s, circles }, now);
}

export const handleShape = (handle: string) => (/^[a-z0-9_.]{3,20}$/.test(handle) ? '' : 'Use 3 to 20 letters, numbers, dots or underscores.');
export function handleProblem(s: State, handle: string): string {
  if (handleShape(handle)) return handleShape(handle);
  if (s.people.some((p) => p.id !== ME && p.handle === handle)) return `@${handle} is taken.`;
  return '';
}

/* ---------- storing ---------- */

const KEY = 'assa_v4';

/** Brings over what someone wrote in the single-circle version. Its example data is not worth keeping. */
export function fromV3(raw: string | null, now: string): State | null {
  const old = raw ? JSON.parse(raw) : null;
  if (!old || old.sample || !Array.isArray(old.notes)) return null;
  const s = blank(now);
  const mineOnly = old.notes.filter((n: { memberId: string }) => n.memberId === ME);
  const days = [...new Set<string>(mineOnly.map((n: { end: string }) => n.end))].sort();
  s.reports = days.map((day) => ({ id: `v3-${day}`, authorId: ME, from: day, day, to: {} }));
  s.notes = mineOnly.map((n: { id: string; end: string; text: string; bucket: Bucket }) => ({ id: n.id, reportId: `v3-${n.end}`, text: n.text, bucket: n.bucket }));
  s.todos = (old.todos ?? [])
    .filter((t: { memberId: string }) => t.memberId === ME)
    .map((t: { id: string; text: string; doneEnd?: string }) => ({ id: t.id, text: t.text, doneIn: t.doneEnd && `v3-${t.doneEnd}` }));
  return roll(s, now);
}

export function blank(now: string): State {
  const s: State = {
    sample: false,
    people: [{ id: ME, name: 'You', handle: 'you', color: '#5ff5cf' }],
    circles: [],
    reports: [],
    notes: [],
    todos: [],
    reactions: {},
    pledges: [],
    ambitions: {},
    closer: {},
  };
  return roll(s, now);
}

function load(): State {
  const now = today();
  if (typeof localStorage === 'undefined') return blank(now);
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as State;
      if (Array.isArray(s.reports) && Array.isArray(s.circles)) return roll({ ...s, pledges: s.pledges ?? [], ambitions: s.ambitions ?? {}, closer: s.closer ?? {} }, now);
    }
    const old = fromV3(localStorage.getItem('assa_v3'), now);
    if (old) return old;
  } catch (e) {
    console.warn('Could not read saved reports', e);
  }
  return roll(seed(now), now);
}

let state: State = load();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function put(next: State) {
  if (next === state) return;
  state = next;
  // Signed in, the database keeps it. Friends' reports are never left behind in the browser.
  if (server) return emit();
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch (e) {
    console.warn('Could not save', e);
  }
  emit();
}
const set = (patch: Partial<State>) => put({ ...state, ...patch });
const setCircle = (id: string, f: (c: Circle) => Circle) => set({ circles: state.circles.map((c) => (c.id === id ? f(c) : c)) });
const find = (id: string) => state.circles.find((c) => c.id === id);

globalThis.window?.addEventListener('storage', (e) => {
  if (e.key === KEY && !server) {
    state = load();
    emit();
  }
});
// Left open overnight, the app wakes up on the right day.
globalThis.window?.addEventListener('focus', () => (server ? void refresh() : put(roll(state, today()))));

/* ---------- signed in ---------- */
// Changes show at once, are saved one after the other, and then everything is read back.

let server: Server | null = null;
/** what the database last said, to fall back on when a change could not be saved */
let base: State = state;
let line: Promise<unknown> = Promise.resolve();
let waiting = 0;
/** people found by searching, who share no circle with me yet */
let found: Person[] = [];

const withFound = (s: State): State => ({ ...s, people: [...s.people, ...found.filter((f) => !s.people.some((p) => p.id === f.id))] });

export async function refresh(): Promise<boolean> {
  const from = server;
  if (!from) return true;
  try {
    const next = await from.load(today());
    // Something changed while this was on its way. The last change in line reads again.
    if (!next || from !== server || waiting) return true;
    base = next;
    put(withFound(next));
    return true;
  } catch (e) {
    console.warn('Could not refresh', e);
    return false;
  }
}

/** Runs one change after those before it. Throws what the server objected to. */
function ask<T>(job: (s: Server) => Promise<T>): Promise<T> {
  const to = server!;
  waiting++;
  const run = line.then(() => job(to));
  line = run
    .catch(() => {})
    .then(async () => {
      if (--waiting) return;
      const fine = await refresh();
      if (!fine && server === to && (await run.then(() => false, () => true))) put(withFound(base));
    });
  return run;
}

/** Same, but tells the person when it did not work. True once it is saved. */
async function save(job: (s: Server) => Promise<unknown>): Promise<boolean> {
  if (!server) return true;
  try {
    await ask(job);
    return true;
  } catch (e) {
    console.error('Not saved', e);
    const said = e as { code?: string; message?: string };
    toast(said.code === 'P0001' && said.message ? `${said.message}.` : 'That didn’t save. Check your connection and try again.');
    return false;
  }
}

/** Switches the app over to someone's account. False if they have not picked an ID yet. */
export async function connect(to: Server): Promise<boolean> {
  const next = await to.load(today());
  if (!next) return false;
  server = to;
  found = [];
  base = next;
  put(next);
  return true;
}
export function disconnect() {
  if (!server) return;
  server = null;
  found = [];
  state = load();
  emit();
}

/** What was written in this browser without an account, if anything. */
export function localDiary(): State | null {
  const s = load();
  return !s.sample && (s.notes.length || s.todos.length) ? s : null;
}

/** Registered people by ID or name: from the server when signed in, among the examples otherwise. */
export async function findPeople(text: string): Promise<Person[]> {
  if (!server) return search(state, text);
  const people = (await server.search(text)).map(({ id, name, handle, color }) => ({ id, name, handle, color }));
  found = [...found.filter((f) => !people.some((p) => p.id === f.id)), ...people];
  put(withFound(state));
  return people;
}

/** The username in what was typed, which may be the address of a profile. */
export const leetcodeName = (text: string) => text.trim().replace(/^.*leetcode\.com\/(u\/)?/i, '').replace(/[/?#].*$/, '');

export const actions = {
  /** Splits and sorts free text into the open report, unless it comes sorted already. `saved` turns false if it could not be kept. */
  addNotes(raw: string, sorted = arrange(raw)): { added: Note[]; saved: Promise<boolean> } {
    put(roll(state, today()));
    const report = openReport(state);
    const ids = risingIds(sorted.length);
    const added = sorted.map((n, i) => ({ text: n.text, bucket: n.bucket, id: ids[i], reportId: report.id }));
    if (!added.length) return { added, saved: Promise.resolve(true) };
    set({ notes: [...state.notes, ...added] });
    return { added, saved: save((s) => s.addNotes(report, added)) };
  },
  moveNote(id: string, bucket: Bucket) {
    // What a tidied note was made of moves along.
    const ids = [id, ...madeOf(state, id).notes.map((n) => n.id)];
    set({ notes: state.notes.map((n) => (ids.includes(n.id) ? { ...n, bucket } : n)) });
    void save(async (s) => {
      for (const i of ids) await s.moveNote(i, bucket);
    });
  },
  removeNote(id: string) {
    set({ notes: state.notes.filter((n) => n.id !== id) });
    void save((s) => s.removeNote(id));
  },
  restoreNote(note: Note) {
    const report = state.reports.find((r) => r.id === note.reportId);
    set({ notes: [...state.notes, note] });
    if (report) void save((s) => s.addNotes(report, [note]));
  },

  /** Shows one note in place of several. Returns the ids of the new notes. */
  tidy(reportId: string, merges: Merge[]): string[] {
    const ids = merges.map((m) => idInPlaceOf(state, m.notes));
    put(merges.reduce((s, m, i) => tidied(s, reportId, ids[i], m), state));
    void save(async (s) => {
      for (const [i, m] of merges.entries()) await s.tidy(ids[i], reportId, m);
    });
    return ids;
  },
  untidy(ids: string[]) {
    put(ids.reduce(untidied, state));
    void save(async (s) => {
      for (const id of ids) await s.removeNote(id);
    });
  },

  addTodo(text: string) {
    if (!text.trim()) return;
    const todo: Todo = { id: crypto.randomUUID(), text: text.trim(), set: today() };
    set({ todos: [...state.todos, todo] });
    void save((s) => s.addTodo(todo));
  },
  toggleTodo(id: string) {
    put(roll(state, today()));
    const report = openReport(state);
    const old = state.todos.find((t) => t.id === id);
    const on = !old?.doneIn;
    // The database does the same: a tidied note may not say something was done when it was not.
    if (old?.into) put(untidied(state, old.into));
    set({ todos: state.todos.map((t) => (t.id === id ? { ...t, doneIn: on ? report.id : undefined } : t)) });
    void save((s) => s.tick(id, on ? report : null));
  },
  removeTodo(id: string) {
    const into = state.todos.find((t) => t.id === id)?.into;
    if (into) put(untidied(state, into));
    set({ todos: state.todos.filter((t) => t.id !== id) });
    void save((s) => s.removeTodo(id));
  },
  restoreTodo(todo: Todo) {
    set({ todos: [...state.todos, { ...todo, into: undefined }] });
    void save((s) => s.addTodo(todo));
  },

  /** Returns the days it opens on, by circle. */
  send(reportId: string, circleIds: string[]): Record<string, string> {
    const report = state.reports.find((r) => r.id === reportId);
    if (!report) return {};
    put(sendTo(state, reportId, circleIds, today()));
    void save((s) => s.send(report, circleIds));
    return state.reports.find((r) => r.id === reportId)!.to;
  },
  react(key: string, r: Reaction) {
    const cur = state.reactions[key] ?? {};
    const who = cur[r] ?? [];
    const on = !who.includes(ME);
    set({ reactions: { ...state.reactions, [key]: { ...cur, [r]: on ? [...who, ME] : who.filter((m) => m !== ME) } } });
    void save((s) => s.react(key, r, on));
  },

  /** What I am working towards. No words means nothing. */
  setAmbition(text: string, shared: boolean) {
    const { [ME]: _old, ...others } = state.ambitions;
    set({ ambitions: text.trim() ? { ...others, [ME]: { text: text.trim(), shared } } : others });
    void save((s) => s.setAmbition(text.trim(), shared));
  },
  /** Whether the report I am writing brought me closer to it. */
  setCloser(how: Kept) {
    put(roll(state, today()));
    const report = openReport(state);
    set({ closer: { ...state.closer, [report.id]: how } });
    void save((s) => s.setCloser(report, how));
  },

  /** Makes the promise of one of my reports, or rewords it. Returns its id. */
  pledge({ home: reportId, atOnce }: Slot, text: string): string {
    const report = state.reports.find((r) => r.id === reportId);
    if (!report || !text.trim()) return '';
    const old = pledgeOf(state, reportId, atOnce);
    const id = old?.id ?? (crypto.randomUUID() as string);
    if (old?.text === text.trim()) return id;
    const pledges = old
      ? state.pledges.map((p) => (p.id === id ? { ...p, text: text.trim() } : p))
      : [...state.pledges, { id, by: ME, madeIn: reportId, text: text.trim(), set: today(), atOnce }];
    set({ pledges });
    void save((s) => s.pledge(id, report, text.trim(), atOnce));
    return id;
  },
  dropPledge(id: string) {
    set({ pledges: state.pledges.filter((p) => p.id !== id) });
    void save((s) => s.dropPledge(id));
  },
  /** Only I ever see a plan. */
  planPledge(id: string, plan: Plan) {
    set({ pledges: state.pledges.map((p) => (p.id === id ? { ...p, plan } : p)) });
    void save((s) => s.planPledge(id, plan));
  },
  /** Answers for a promise in the report I am writing now. */
  answerPledge(id: string, kept: Kept, why: string) {
    put(roll(state, today()));
    const report = openReport(state);
    set({ pledges: state.pledges.map((p) => (p.id === id ? { ...p, answer: { in: report.id, kept, why: why.trim() } } : p)) });
    void save((s) => s.answerPledge(id, report, kept, why.trim()));
  },

  /** Returns its id, or nothing if it could not be made. */
  async createCircle(name: string, invited: string[], nextShare: string, every: number): Promise<string> {
    if (server) {
      let id = '';
      await save(async (s) => (id = await s.createCircle(name.trim(), invited, nextShare, every)));
      if (id) await line;
      return id;
    }
    const id = crypto.randomUUID();
    const c: Circle = { id, name: name.trim(), members: [{ id: ME, role: 'admin', since: today() }], invited, nextShare, every, editors: 'admins' };
    put(replan({ ...state, circles: [...state.circles, c] }, today()));
    return id;
  },
  rename(id: string, name: string) {
    const c = find(id);
    if (!c || !isAdmin(c) || !name.trim()) return;
    setCircle(id, (x) => ({ ...x, name: name.trim() }));
    void save((s) => s.rename(id, name.trim()));
  },
  invite(id: string, who: string) {
    const c = find(id);
    if (!c || !isAdmin(c) || member(c, who) || c.invited.includes(who)) return;
    setCircle(id, (x) => ({ ...x, invited: [...x.invited, who] }));
    void save((s) => s.invite(id, who));
  },
  uninvite(id: string, who: string) {
    const c = find(id);
    if (!c || !isAdmin(c)) return;
    setCircle(id, (x) => ({ ...x, invited: x.invited.filter((i) => i !== who) }));
    void save((s) => s.uninvite(id, who));
  },
  answer(id: string, yes: boolean) {
    const c = find(id);
    if (!c?.invited.includes(ME)) return;
    const invited = c.invited.filter((i) => i !== ME);
    const members: Member[] = yes ? [...c.members, { id: ME, role: 'member', since: today() }] : c.members;
    put(replan({ ...state, circles: state.circles.map((x) => (x.id === id ? { ...x, invited, members } : x)) }, today()));
    void save((s) => s.answer(id, yes));
  },
  setRole(id: string, who: string, role: Member['role']) {
    const c = find(id);
    if (!c || !isAdmin(c)) return;
    setCircle(id, (x) => ({ ...x, members: x.members.map((m) => (m.id === who ? { ...m, role } : m)) }));
    void save((s) => s.setRole(id, who, role));
  },
  remove(id: string, who: string) {
    const c = find(id);
    if (!c || !isAdmin(c) || who === ME) return;
    put(dropMember(state, id, who, today()));
    void save((s) => s.drop(id, who));
  },
  leave(id: string) {
    put(dropMember(state, id, ME, today()));
    void save((s) => s.drop(id, ME));
  },
  setSchedule(id: string, nextShare: string, every: number, editors: Circle['editors']) {
    const c = find(id);
    if (!c || !canSchedule(c)) return;
    put(reschedule(state, id, { nextShare, every, editors: isAdmin(c) ? editors : c.editors }, today()));
    void save((s) => s.setSchedule(id, nextShare, every, editors));
  },
  /** The secret part of a circle's invite link. Only accounts have one. */
  inviteLink: (id: string): Promise<string> => (server ? server.inviteLink(id) : Promise.resolve('')),

  /** A username, or the address of a profile. No words takes it away. Returns what is wrong, or nothing. */
  async setLeetcode(text: string): Promise<string> {
    const name = leetcodeName(text);
    if (name && !/^[A-Za-z0-9_-]{1,40}$/.test(name)) return 'That doesn’t look like a LeetCode username.';
    if (!server) return 'Sign in first.';
    try {
      await ask((s) => s.setLeetcode(name));
    } catch {
      return 'That didn’t save. Check your connection and try again.';
    }
    return '';
  },
  /** Asks LeetCode now, and says how it went. */
  async syncLeetcode(): Promise<void> {
    if (!server) return;
    try {
      const said = await server.syncLeetcode();
      await refresh();
      if (said === 'done') toast('LeetCode is up to date');
      else if (said === 'failed') toast('LeetCode didn’t answer for that username. Check it on your profile.');
      else toast('LeetCode is slow to answer. Try again in a minute.');
    } catch (e) {
      console.error('Not synced', e);
      toast('Could not sync. Check your connection and try again.');
    }
  },

  /** Returns what is wrong, or nothing once it is saved. */
  async setProfile(name: string, handle: string): Promise<string> {
    const problem = name.trim() ? handleProblem(state, handle) : 'Add a name.';
    if (problem) return problem;
    if (server) {
      try {
        await ask((s) => s.saveProfile(name.trim(), handle));
      } catch (e) {
        return (e as { code?: string }).code === '23505' ? `@${handle} is taken.` : 'That didn’t save. Check your connection and try again.';
      }
    }
    set({ people: state.people.map((p) => (p.id === ME ? { ...p, name: name.trim(), handle } : p)) });
    return '';
  },
  startFresh() {
    if (server) return;
    const me = person(state, ME);
    put({ ...blank(today()), people: [me] });
  },
};

export function useStore(): State {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}
