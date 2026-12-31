import type { SupabaseClient } from '@supabase/supabase-js';
import { dayKey } from './dates.ts';
import type { Bucket } from './sort.ts';
import {
  COLORS, isEmpty, ME, openReport, solvedIn, replan, risingIds, roll,
  type Circle, type Kept, type Member, type Merge, type Note, type Person, type Plan, type Reaction, type Report, type State, type Todo,
} from './store.ts';

const PAGE = 1000;
type Answer<T> = PromiseLike<{ data: T | null; error: { code?: string; message: string } | null }>;

async function ok<T>(q: Answer<T>): Promise<T> {
  const { data, error } = await q;
  if (error) throw error;
  return data as T;
}
export const code = (e: unknown) => (e as { code?: string } | null)?.code;
const DUPLICATE = '23505';

/** Everything the app asks of the database, as one signed-in person. Who may see what is decided there, not here. */
export function server(db: SupabaseClient, uid: string) {
  const out = (id: string) => (id === ME ? uid : id);
  const inn = (id: string) => (id === uid ? ME : id);
  const rpc = <T = null>(fn: string, args: Record<string, unknown>) => ok<T>(db.rpc(fn, args) as unknown as Answer<T>);
  let saved = new Set<string>();

  async function all<T>(table: string, ...order: string[]): Promise<T[]> {
    const rows: T[] = [];
    for (;;) {
      let q = db.from(table).select('*');
      for (const col of order) q = q.order(col);
      const page = await ok<T[]>(q.range(rows.length, rows.length + PAGE - 1) as unknown as Answer<T[]>);
      rows.push(...page);
      if (page.length < PAGE) return rows;
    }
  }

  /** Null when the database does not have this table yet. */
  const maybe = <T>(rows: Promise<T[]>) =>
    rows.catch((e) => {
      if (['PGRST205', '42P01'].includes(code(e) ?? '')) return null;
      throw e;
    });

  /** A report reaches the database with its first note, not before. Another device may have started it already. */
  async function keep(r: Report): Promise<string> {
    if (saved.has(r.id)) return r.id;
    const { error } = await db.from('reports').insert({ id: r.id, from_day: r.from, day: r.day });
    let id = r.id;
    if (error?.code === DUPLICATE) id = (await ok<{ id: string }>(db.from('reports').select('id').eq('author_id', uid).eq('from_day', r.from).single())).id;
    else if (error) throw error;
    saved.add(id);
    return id;
  }

  return {
    uid,

    /** Everything I am allowed to see, or nothing if I have not picked an ID yet. */
    async load(now: string): Promise<State | null> {
      const [profiles, circles, members, invites, reports, sent, notes, todos, reactions, promises, plans, answers, ambitions, checks, solves, accounts] = await Promise.all([
        all<Person>('profiles', 'id'),
        all<{ id: string; name: string; next_share: string; every: number; editors: Circle['editors'] }>('circles', 'created_at', 'id'),
        all<{ circle_id: string; user_id: string; role: Member['role']; since: string }>('circle_members', 'joined_at', 'user_id'),
        all<{ circle_id: string; user_id: string }>('invites', 'created_at', 'circle_id', 'user_id'),
        all<{ id: string; author_id: string; from_day: string; day: string }>('reports', 'from_day', 'id'),
        all<{ report_id: string; circle_id: string; opens_on: string }>('report_circles', 'opens_on', 'report_id', 'circle_id'),
        all<{ id: string; report_id: string; text: string; bucket: Bucket; merged_into?: string | null }>('notes', 'created_at', 'id'),
        all<{ id: string; text: string; done_in: string | null; created_at: string; merged_into?: string | null }>('todos', 'created_at', 'id'),
        all<{ report_id: string; circle_id: string; user_id: string; kind: Reaction }>('reactions', 'report_id', 'circle_id', 'user_id', 'kind'),
        maybe(all<{ id: string; user_id: string; made_in: string; text: string; at_once?: boolean; created_at: string }>('promises', 'created_at', 'id')),
        maybe(all<{ promise_id: string; obstacle: string; hands: string; if_this: string; then_that: string }>('promise_plans', 'promise_id')),
        maybe(all<{ promise_id: string; report_id: string; kept: Kept; why: string }>('promise_answers', 'promise_id')),
        maybe(all<{ user_id: string; text: string; shared: boolean }>('ambitions', 'user_id')),
        maybe(all<{ report_id: string; closer: Kept }>('ambition_checks', 'report_id')),
        maybe(all<{ user_id: string; slug: string; title: string; day: string }>('leetcode_solves', 'day', 'user_id', 'slug')),
        maybe(all<{ user_id: string; username: string; synced_at: string | null }>('leetcode_accounts', 'user_id')),
      ]);
      if (!profiles.some((p) => p.id === uid)) return null;

      const s: State = {
        sample: false,
        people: profiles.map(({ id, name, handle, color }) => ({ id: inn(id), name, handle, color })).sort((a, b) => Number(b.id === ME) - Number(a.id === ME)),
        circles: circles.map((c) => ({
          id: c.id,
          name: c.name,
          members: members.filter((m) => m.circle_id === c.id).map((m) => ({ id: inn(m.user_id), role: m.role, since: m.since })),
          invited: invites.filter((i) => i.circle_id === c.id).map((i) => inn(i.user_id)),
          nextShare: c.next_share,
          every: c.every,
          editors: c.editors,
        })),
        reports: reports.map((r) => ({
          id: r.id,
          authorId: inn(r.author_id),
          from: r.from_day,
          day: r.day,
          to: Object.fromEntries(sent.filter((x) => x.report_id === r.id).map((x) => [x.circle_id, x.opens_on])),
        })),
        notes: notes.map((n) => ({ id: n.id, reportId: n.report_id, text: n.text, bucket: n.bucket, into: n.merged_into ?? undefined })),
        todos: todos.map((t) => ({ id: t.id, text: t.text, set: dayKey(new Date(t.created_at)), doneIn: t.done_in ?? undefined, into: t.merged_into ?? undefined })),
        reactions: {},
        pledges: (promises ?? []).map((p) => {
          const plan = plans?.find((x) => x.promise_id === p.id);
          const answer = answers?.find((x) => x.promise_id === p.id);
          return {
            id: p.id,
            by: inn(p.user_id),
            madeIn: p.made_in,
            text: p.text,
            set: dayKey(new Date(p.created_at)),
            atOnce: !!p.at_once,
            plan: plan && { obstacle: plan.obstacle, hands: plan.hands, when: plan.if_this, then: plan.then_that },
            answer: answer && { in: answer.report_id, kept: answer.kept, why: answer.why },
          };
        }),
        noPledges: !promises,
        ambitions: Object.fromEntries((ambitions ?? []).map((a) => [inn(a.user_id), { text: a.text, shared: a.shared }])),
        closer: Object.fromEntries((checks ?? []).map((c) => [c.report_id, c.closer])),
        noAmbition: !ambitions,
        solves: (solves ?? []).map((x) => ({ by: inn(x.user_id), slug: x.slug, title: x.title, day: x.day })),
        leetcode: accounts?.[0] && { username: accounts[0].username, synced: accounts[0].synced_at ?? undefined },
        noLeetcode: !solves,
        noTidy: [...notes, ...todos].some((x) => x.merged_into === undefined),
        ready: {},
      };
      for (const r of reactions) ((s.reactions[`${r.report_id}@${r.circle_id}`] ??= {})[r.kind] ??= []).push(inn(r.user_id));
      saved = new Set(s.reports.filter((r) => r.authorId === ME).map((r) => r.id));

      const mine = s.circles.filter((c) => c.members.some((m) => m.id === ME));
      const counts = await Promise.all(mine.map((c) => rpc<number>('ready_count', { c: c.id })));
      mine.forEach((c, i) => (s.ready![c.id] = counts[i]));

      // A finished report that ended up empty is not a report. Writing goes on in a new one.
      const hollow = s.reports.filter(
        (r) => r.authorId === ME && r.day < now && !Object.keys(r.to).length && isEmpty(s, r.id),
      );
      let next = roll({ ...s, reports: s.reports.filter((r) => !hollow.includes(r)) }, now);
      let cur = openReport(next);
      if (hollow.some((r) => r.from === cur.from)) {
        cur = { ...cur, from: now };
        next = { ...next, reports: [...next.reports.slice(0, -1), cur] };
      }
      if (!Object.keys(cur.to).length) {
        next = replan(next, now);
        // Circles have changed since this was saved: let the database know when it closes now.
        if (saved.has(cur.id) && openReport(next).day !== cur.day) await rpc('send_report', { r: cur.id, to_circles: [] });
      }
      // Solves alone make a report. It has to exist for a circle to see them.
      const open = openReport(next);
      if (!saved.has(open.id) && solvedIn(next, open.id).length) {
        const id = await keep(open);
        next = { ...next, reports: next.reports.map((r) => (r.id === open.id ? { ...r, id } : r)) };
      }
      return next;
    },

    setLeetcode: (name: string) => rpc('set_leetcode', { name, tz: Intl.DateTimeFormat().resolvedOptions().timeZone }),
    /** The database asks LeetCode, and the answer takes a moment to arrive. */
    async syncLeetcode(wait = 1500): Promise<'done' | 'failed' | 'waiting'> {
      await rpc('sync_leetcode', {});
      for (let i = 0; i < 8; i++) {
        await new Promise((r) => setTimeout(r, wait));
        const said = await rpc<'done' | 'failed' | 'waiting'>('collect_leetcode', {});
        if (said !== 'waiting') return said;
      }
      return 'waiting';
    },

    async createProfile(name: string, handle: string) {
      const color = COLORS[Math.floor(Math.random() * COLORS.length)];
      await ok(db.from('profiles').insert({ id: uid, name, handle, color }));
    },
    saveProfile: (name: string, handle: string) => ok(db.from('profiles').update({ name, handle }).eq('id', uid)),
    search: (q: string) => rpc<Person[]>('search_people', { q }),

    async addNotes(report: Report, notes: Note[]) {
      const report_id = await keep(report);
      await ok(db.from('notes').insert(notes.map(({ id, text, bucket }) => ({ id, report_id, text, bucket }))));
    },
    moveNote: (id: string, bucket: Bucket) => ok(db.from('notes').update({ bucket }).eq('id', id)),
    tidy: (id: string, r: string, m: Merge) => rpc('tidy_notes', { n: id, r, words: m.text, from_notes: m.notes, from_todos: m.todos }),
    /** Removing a tidied note brings back what it was made of. */
    removeNote: (id: string) => ok(db.from('notes').delete().eq('id', id)),

    setAmbition: (text: string, shared: boolean) => rpc('set_ambition', { words: text, show_circles: shared }),
    async setCloser(report: Report, how: Kept) {
      await rpc('set_closer', { r: await keep(report), how });
    },

    async pledge(id: string, report: Report, text: string, atOnce = false) {
      // Left out when it is not needed, which is also what a database without 0003 understands.
      await rpc('make_promise', { p: id, r: await keep(report), words: text, ...(atOnce && { now_on: true }) });
    },
    dropPledge: (id: string) => rpc('drop_promise', { p: id }),
    planPledge: (id: string, plan: Plan) => rpc('plan_promise', { p: id, what_stops: plan.obstacle, in_my_hands: plan.hands, when_this: plan.when, do_that: plan.then }),
    async answerPledge(id: string, report: Report, kept: Kept, why: string) {
      await rpc('answer_promise', { p: id, r: await keep(report), how: kept, reason: why });
    },

    addTodo: (t: Todo) => ok(db.from('todos').insert({ id: t.id, text: t.text, done_in: t.doneIn ?? null })),
    async tick(id: string, report: Report | null) {
      const done_in = report && (await keep(report));
      await ok(db.from('todos').update({ done_in }).eq('id', id));
    },
    removeTodo: (id: string) => ok(db.from('todos').delete().eq('id', id)),

    async send(report: Report, circleIds: string[]) {
      await rpc('send_report', { r: await keep(report), to_circles: circleIds });
    },
    async react(key: string, kind: Reaction, on: boolean) {
      const [report_id, circle_id] = key.split('@');
      if (!on) return void (await ok(db.from('reactions').delete().match({ report_id, circle_id, kind, user_id: uid })));
      const { error } = await db.from('reactions').insert({ report_id, circle_id, kind });
      if (error && error.code !== DUPLICATE) throw error;
    },

    async createCircle(name: string, invited: string[], first: string, every: number): Promise<string> {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const c = await rpc<string>('create_circle', { circle_name: name, first_share: first, gap: every, tz });
      for (const who of invited) await rpc('invite_person', { c, who });
      return c;
    },
    rename: (c: string, name: string) => rpc('rename_circle', { c, circle_name: name }),
    invite: (c: string, who: string) => rpc('invite_person', { c, who }),
    uninvite: (c: string, who: string) => rpc('cancel_invite', { c, who }),
    answer: (c: string, yes: boolean) => rpc('answer_invite', { c, yes }),
    setRole: (c: string, who: string, role: Member['role']) => rpc('set_role', { c, who, new_role: role }),
    drop: (c: string, who: string) => rpc('drop_member', { c, who: out(who) }),
    setSchedule: (c: string, day: string, every: number, editors: Circle['editors']) => rpc('set_schedule', { c, next_day: day, gap: every, who_edits: editors }),

    /** Keeps handing out the same link while it is still good, since a new one cancels the old. */
    async inviteLink(c: string): Promise<string> {
      const soon = new Date(Date.now() + 86_400_000).toISOString();
      const [old] = await ok<{ token: string }[]>(db.from('invite_links').select('token').eq('circle_id', c).gt('expires_at', soon).limit(1));
      return old?.token ?? rpc<string>('make_invite_link', { c });
    },
    openLink: (t: string) => rpc<string>('open_invite_link', { t }),

    /** Carries over what someone wrote in this browser before they had an account. */
    async bring(old: State) {
      for (const r of old.reports.filter((x) => x.authorId === ME)) {
        const notes = old.notes.filter((n) => n.reportId === r.id);
        const done = old.todos.filter((t) => t.doneIn === r.id);
        if (!notes.length && !done.length) continue;
        const fresh = { ...r, id: crypto.randomUUID(), to: {} };
        const ids = risingIds(notes.length);
        await keep(fresh);
        if (notes.length) await this.addNotes(fresh, notes.map((n, i) => ({ ...n, id: ids[i] })));
        for (const t of done) await this.addTodo({ id: crypto.randomUUID(), text: t.text, doneIn: fresh.id });
      }
      for (const t of old.todos.filter((x) => !x.doneIn)) await this.addTodo({ id: crypto.randomUUID(), text: t.text });
    },
  };
}
export type Server = ReturnType<typeof server>;
