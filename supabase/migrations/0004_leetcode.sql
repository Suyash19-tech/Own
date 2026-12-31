-- Own: LeetCode solves that arrive by themselves.
-- Run this once, after 0003. It only adds things: nothing already written is touched.
--
-- The database asks LeetCode itself (pg_net), so it works while nobody has the app open. An answer arrives a moment
-- after the question, so asking and saving are two steps. A nightly job does both (pg_cron), and so does "Sync".
-- LeetCode's API is public but not official. If it changes, syncing stops and nothing else does.

-- Supabase has both. The stand-in database of the tests has neither, and brings its own "net".
do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then create extension if not exists pg_net; end if;
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then create extension if not exists pg_cron; end if;
end $$;

create table leetcode_accounts (
  user_id uuid primary key references profiles on delete cascade,
  username text not null check (username ~ '^[A-Za-z0-9_-]{1,40}$'),
  -- decides which day a solve belongs to
  timezone text not null default 'Asia/Kolkata',
  synced_at timestamptz,
  asked_at timestamptz
);

create table leetcode_solves (
  user_id uuid not null references profiles on delete cascade,
  slug text not null,
  title text not null,
  day date not null,
  -- one row for each problem on each day, however often it was submitted
  primary key (user_id, day, slug)
);

-- Questions on their way. Nobody but the functions below looks here.
create table leetcode_requests (
  request_id bigint primary key,
  user_id uuid not null references leetcode_accounts on delete cascade,
  asked_at timestamptz not null default clock_timestamp()
);

/* ---------- who can read what ---------- */

alter table leetcode_accounts enable row level security;
alter table leetcode_solves enable row level security;
alter table leetcode_requests enable row level security;

create policy "only my own account" on leetcode_accounts for select using (user_id = auth.uid());
-- A solve is as visible as the report whose days it falls in.
create policy "my solves, and those in reports I can read" on leetcode_solves for select using (
  user_id = auth.uid()
  or exists (select 1 from reports r where r.author_id = leetcode_solves.user_id and leetcode_solves.day between r.from_day and r.day and can_read(r.id))
);

/* ---------- asking and saving ---------- */

create function leetcode_ask(u uuid) returns void
language plpgsql security definer set search_path = public as $$
declare name text; n bigint;
begin
  select username into name from leetcode_accounts where user_id = u;
  if name is null then return; end if;
  select net.http_post(
    url := 'https://leetcode.com/graphql',
    body := jsonb_build_object(
      'query', 'query($u: String!) { matchedUser(username: $u) { username } recentAcSubmissionList(username: $u, limit: 20) { title titleSlug timestamp } }',
      'variables', jsonb_build_object('u', name)),
    headers := '{"Content-Type": "application/json", "Referer": "https://leetcode.com"}'::jsonb
  ) into n;
  insert into leetcode_requests (request_id, user_id) values (n, u);
  update leetcode_accounts set asked_at = clock_timestamp() where user_id = u;
end $$;

-- Saves whatever has come back. Says how one person's sync stands: done, failed or waiting.
create function leetcode_take(u uuid default null) returns text
language plpgsql security definer set search_path = public as $$
declare q record; answer jsonb; said text := 'done';
begin
  for q in
    select w.request_id, w.user_id, a.timezone, a.username, h.status_code, h.content, h.id is not null as answered
    from leetcode_requests w
    join leetcode_accounts a on a.user_id = w.user_id
    left join net._http_response h on h.id = w.request_id
    where u is null or w.user_id = u
    order by w.request_id
  loop
    if not q.answered then
      said := 'waiting';
      continue;
    end if;
    delete from leetcode_requests where request_id = q.request_id;
    begin
      answer := q.content::jsonb -> 'data';
    exception when others then
      answer := null;
    end;
    if q.status_code is distinct from 200 or answer -> 'matchedUser' ->> 'username' is null
      or jsonb_typeof(answer -> 'recentAcSubmissionList') is distinct from 'array' then
      said := 'failed';
      continue;
    end if;
    insert into leetcode_solves (user_id, slug, title, day)
      select q.user_id, s ->> 'titleSlug', s ->> 'title', (to_timestamp((s ->> 'timestamp')::bigint) at time zone q.timezone)::date
      from jsonb_array_elements(answer -> 'recentAcSubmissionList') s
      on conflict do nothing;
    update leetcode_accounts set synced_at = clock_timestamp() where user_id = q.user_id;
    said := 'done';
  end loop;
  -- An answer that never came is not waited for.
  delete from leetcode_requests where asked_at < clock_timestamp() - interval '10 minutes';
  return said;
end $$;

create function leetcode_ask_everyone() returns void
language sql security definer set search_path = public as
$$ select leetcode_ask(user_id) from leetcode_accounts $$;

/* ---------- actions ---------- */

-- No name takes the account away. Another name starts afresh: the old solves were somebody else's.
create function set_leetcode(name text, tz text default 'Asia/Kolkata') returns void
language plpgsql security definer set search_path = public as $$
declare old text;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if not exists (select 1 from pg_timezone_names where pg_timezone_names.name = tz) then raise exception 'Unknown timezone'; end if;
  select username into old from leetcode_accounts where user_id = auth.uid();
  if lower(old) is distinct from lower(btrim(name)) then
    delete from leetcode_solves where user_id = auth.uid();
    delete from leetcode_accounts where user_id = auth.uid();
  end if;
  if btrim(name) <> '' then
    insert into leetcode_accounts (user_id, username, timezone) values (auth.uid(), btrim(name), tz)
      on conflict (user_id) do update set username = excluded.username, timezone = excluded.timezone;
  end if;
end $$;

create function sync_leetcode() returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from leetcode_accounts where user_id = auth.uid()) then raise exception 'Add your LeetCode username first'; end if;
  -- Pressing again and again should not send LeetCode more questions.
  if exists (select 1 from leetcode_accounts where user_id = auth.uid() and asked_at > clock_timestamp() - interval '20 seconds') then return; end if;
  perform leetcode_ask(auth.uid());
end $$;

create function collect_leetcode() returns text
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  return leetcode_take(auth.uid());
end $$;

/* ---------- access ---------- */

revoke all on leetcode_accounts, leetcode_solves, leetcode_requests from anon, authenticated;
grant select on leetcode_accounts, leetcode_solves to authenticated;
revoke execute on function
  leetcode_ask(uuid), leetcode_take(uuid), leetcode_ask_everyone(), set_leetcode(text, text), sync_leetcode(), collect_leetcode()
from public, anon, authenticated;
grant execute on function set_leetcode(text, text), sync_leetcode(), collect_leetcode() to authenticated;

/* ---------- every night ---------- */

-- Cron counts in UTC: 18:35 is 00:05 in India. The answers are saved five minutes later.
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('leetcode-ask', '35 18 * * *', 'select public.leetcode_ask_everyone()');
    perform cron.schedule('leetcode-take', '40 18 * * *', 'select public.leetcode_take()');
  end if;
end $$;

notify pgrst, 'reload schema';
