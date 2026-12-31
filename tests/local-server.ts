import { readdirSync, readFileSync } from 'node:fs';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const folder = new URL('../supabase/migrations/', import.meta.url);
/** Every migration, in order. */
export const migrations = () => readdirSync(folder).sort().map((f) => readFileSync(new URL(f, folder), 'utf8'));

/**
 * A stand-in for Supabase on this computer: the real migrations in an in-process Postgres, behind the few
 * endpoints the app uses. For tests only. `node tests/local-server.ts 54399` keeps one running.
 */
export async function localServer(port = 0, files = migrations()) {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth; grant usage on schema auth to anon, authenticated;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  `);
  for (const sql of files) await db.exec(sql);

  const users = new Map<string, { id: string; password: string }>();
  const word = (s: string) => {
    if (!/^[a-z_]+$/.test(s)) throw new Error(`Unexpected name ${s}`);
    return s;
  };
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const session = (email: string, id: string) => {
    const exp = Math.floor(Date.now() / 1000) + 36_000;
    const user = { id, email, aud: 'authenticated', app_metadata: { providers: ['email'] }, user_metadata: {}, created_at: new Date().toISOString(), identities: [] };
    return { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: id, exp, role: 'authenticated' })}.x`, token_type: 'bearer', expires_in: 36_000, expires_at: exp, refresh_token: id, user };
  };
  const who = (req: IncomingMessage) => {
    const part = req.headers.authorization?.split('.')[1];
    return part ? (JSON.parse(Buffer.from(part, 'base64url').toString()).sub as string) : '';
  };

  async function rest(req: IncomingMessage, url: URL, body: unknown): Promise<unknown> {
    const uid = who(req);
    const run = (sql: string, args: unknown[]) =>
      db.transaction(async (tx) => {
        await tx.query("select set_config('test.uid', $1, true)", [uid]);
        await tx.exec(`set local role ${uid ? 'authenticated' : 'anon'}`);
        return (await tx.query<{ j: unknown }>(sql, args)).rows[0]?.j ?? null;
      });
    const path = url.pathname.replace('/rest/v1/', '');
    if (path.startsWith('rpc/')) {
      const args = Object.entries(body as Record<string, unknown>);
      const call = `${word(path.slice(4))}(${args.map(([k], i) => `${word(k)} => $${i + 1}`).join(', ')})`;
      return path === 'rpc/search_people'
        ? run(`select coalesce(json_agg(t), '[]') j from ${call} t`, args.map(([, v]) => v))
        : run(`select to_json(x) j from (select ${path === 'rpc/ready_count' || /circle$|link$/.test(path) ? call : `${call}::text`} x) t`, args.map(([, v]) => v));
    }
    const table = word(path);
    const args: unknown[] = [];
    const where: string[] = [];
    for (const [k, v] of url.searchParams) {
      if (['select', 'order', 'limit', 'offset', 'columns'].includes(k)) continue;
      const [, op, value] = v.match(/^(eq|gt)\.(.*)$/)!;
      args.push(value);
      where.push(`${word(k)} ${op === 'eq' ? '=' : '>'} $${args.length}`);
    }
    const cond = where.length ? ` where ${where.join(' and ')}` : '';
    if (req.method === 'GET') {
      const cols = url.searchParams.get('select') === '*' ? '*' : url.searchParams.get('select')!.split(',').map(word).join(', ');
      const order = url.searchParams.get('order')?.split(',').map((o) => `${word(o.split('.')[0])}${o.includes('.desc') ? ' desc' : ''}`).join(', ');
      const rows = (await run(
        `select coalesce(json_agg(t), '[]') j from (select ${cols} from ${table}${cond}${order ? ` order by ${order}` : ''} limit ${Number(url.searchParams.get('limit') ?? 1000)} offset ${Number(url.searchParams.get('offset') ?? 0)}) t`,
        args,
      )) as unknown[];
      return req.headers.accept?.includes('pgrst.object') ? rows[0] : rows;
    }
    if (req.method === 'DELETE') return run(`delete from ${table}${cond}`, args);
    const rows = Array.isArray(body) ? body : [body];
    const cols = Object.keys(rows[0]).map(word).join(', ');
    args.push(JSON.stringify(rows));
    const from = `from json_populate_recordset(null::${table}, $${args.length}::json)`;
    if (req.method === 'POST') return run(`insert into ${table} (${cols}) select ${cols} ${from}`, args);
    return run(`update ${table} set (${cols}) = row((select ${cols.split(', ')[0]} ${from})${cols.split(', ').slice(1).map((c) => `, (select ${c} ${from})`).join('')})${cond}`, args);
  }

  const http = createServer(async (req, res) => {
    const reply = (status: number, data?: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': '*, authorization', 'access-control-allow-methods': '*' });
      res.end(data === undefined ? '' : JSON.stringify(data));
    };
    if (req.method === 'OPTIONS') return reply(200);
    const url = new URL(req.url!, 'http://localhost');
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const body = raw ? JSON.parse(raw) : {};
    try {
      if (url.pathname === '/auth/v1/settings') return reply(200, { external: { email: true, google: false } });
      if (url.pathname === '/auth/v1/signup') {
        if (users.has(body.email)) return reply(422, { code: 'user_already_exists', error_code: 'user_already_exists', msg: 'User already registered' });
        const id = crypto.randomUUID();
        users.set(body.email, { id, password: body.password });
        await db.query('insert into auth.users values ($1)', [id]);
        return reply(200, session(body.email, id));
      }
      if (url.pathname === '/auth/v1/token') {
        const u = users.get(body.email);
        if (!u || u.password !== body.password) return reply(400, { code: 'invalid_credentials', error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
        return reply(200, session(body.email, u.id));
      }
      if (url.pathname === '/auth/v1/user') {
        const [email, u] = [...users].find(([, x]) => x.id === who(req))!;
        if (req.method === 'PUT') u.password = body.password;
        return reply(200, session(email, u.id).user);
      }
      if (url.pathname.startsWith('/auth/v1/')) return reply(204);
      return reply(200, await rest(req, url, body));
    } catch (e) {
      const { code = 'XX000', message } = e as { code?: string; message: string };
      reply(code === '42P01' ? 404 : code === '42501' ? 403 : code === '23505' ? 409 : 400, { code, message, details: null, hint: null });
    }
  });
  await new Promise<void>((done) => http.listen(port, '127.0.0.1', done));
  return { url: `http://127.0.0.1:${(http.address() as AddressInfo).port}`, db, close: () => (http.closeAllConnections(), http.close(), db.close()) };
}

if (process.argv[1]?.endsWith('local-server.ts')) console.log((await localServer(Number(process.argv[2]) || 54399)).url);
