-- ASSA: people, circles, and reports that only the chosen circles can read, and only from their share day.
-- The rules live here, in the database. The app, the AI coach and the MCP server all go through them.

create extension if not exists pgcrypto;

/* ---------- tables ---------- */

create table profiles (
  id uuid primary key references auth.users on delete cascade,
  handle text not null unique check (handle ~ '^[a-z0-9_.]{3,20}$'),
  name text not null check (char_length(btrim(name)) between 1 and 40),
  color text not null default '#5ff5cf' check (color ~ '^#[0-9a-f]{6}$'),
  created_at timestamptz not null default now()
);

create table circles (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 40),
  next_share date not null,
  every int not null default 7 check (every between 1 and 90),
  editors text not null default 'admins' check (editors in ('admins', 'anyone')),
  timezone text not null default 'UTC',
  created_at timestamptz not null default now()
);

create table circle_members (
  circle_id uuid not null references circles on delete cascade,
  user_id uuid not null references profiles on delete cascade,
  role text not null default 'member' check (role in ('admin', 'member')),
  since date not null default current_date,
  joined_at timestamptz not null default clock_timestamp(),
  primary key (circle_id, user_id)
);
create index on circle_members (user_id);

create table invites (
  circle_id uuid not null references circles on delete cascade,
  user_id uuid not null references profiles on delete cascade,
  invited_by uuid references profiles on delete set null,
  created_at timestamptz not null default now(),
  primary key (circle_id, user_id)
);
create index on invites (user_id);

-- A link that lets someone ask to be let in without being searched for.
create table invite_links (
  token text primary key default encode(gen_random_bytes(16), 'hex'),
  circle_id uuid not null references circles on delete cascade,
  created_by uuid references profiles on delete set null,
  expires_at timestamptz not null default now() + interval '7 days'
);

create table reports (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null default auth.uid() references profiles on delete cascade,
  from_day date not null,
  day date not null,
  unique (author_id, from_day)
);

create table report_circles (
  report_id uuid not null references reports on delete cascade,
  circle_id uuid not null references circles on delete cascade,
  opens_on date not null,
  primary key (report_id, circle_id)
);
create index on report_circles (circle_id, opens_on);

create table notes (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references reports on delete cascade,
  text text not null check (char_length(text) between 1 and 500),
  bucket text not null check (bucket in ('well', 'wrong', 'improve')),
  got_better boolean,
  created_at timestamptz not null default clock_timestamp()
);
create index on notes (report_id);

create table todos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references profiles on delete cascade,
  text text not null check (char_length(text) between 1 and 200),
  done_in uuid references reports on delete set null,
  created_at timestamptz not null default clock_timestamp()
);
create index on todos (user_id);
create index on todos (done_in);

create table reactions (
  report_id uuid not null,
  circle_id uuid not null,
  user_id uuid not null default auth.uid() references profiles on delete cascade,
  kind text not null check (kind in ('strong', 'proud', 'push', 'same')),
  primary key (report_id, circle_id, user_id, kind),
  foreign key (report_id, circle_id) references report_circles on delete cascade
);

/* ---------- questions the rules ask ---------- */
-- "security definer" so a rule can look at memberships without going through the membership rule itself.

create function circle_today(c uuid) returns date
language sql stable security definer set search_path = public as
$$ select (now() at time zone timezone)::date from circles where id = c $$;

create function has_member(c uuid, u uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from circle_members where circle_id = c and user_id = u) $$;

create function is_member(c uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select has_member(c, auth.uid()) $$;

create function is_admin(c uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from circle_members where circle_id = c and user_id = auth.uid() and role = 'admin') $$;

create function is_invited(c uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from invites where circle_id = c and user_id = auth.uid()) $$;

create function is_author(r uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from reports where id = r and author_id = auth.uid()) $$;

-- The heart of it: has this report opened for me in this circle?
create function opened_in(r uuid, c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from report_circles rc
    join reports rep on rep.id = rc.report_id
    join circle_members me on me.circle_id = rc.circle_id and me.user_id = auth.uid()
    join circle_members author on author.circle_id = rc.circle_id and author.user_id = rep.author_id
    where rc.report_id = r and rc.circle_id = c
      and rc.opens_on <= circle_today(rc.circle_id)
      and rc.opens_on >= me.since
  )
$$;

create function can_read(r uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select is_author(r) or exists (select 1 from report_circles where report_id = r and opened_in(r, circle_id)) $$;

create function knows(u uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select u = auth.uid()
    or exists (select 1 from circle_members a join circle_members b using (circle_id) where a.user_id = auth.uid() and b.user_id = u)
    or exists (select 1 from circle_members a join invites i using (circle_id) where a.user_id = auth.uid() and i.user_id = u)
    or exists (select 1 from invites i join circle_members b using (circle_id) where i.user_id = auth.uid() and b.user_id = u)
$$;

create function share_day(c uuid, earliest date) returns date
language sql stable security definer set search_path = public as $$
  select case when next_share >= earliest then next_share
    else next_share + (ceil((earliest - next_share)::numeric / every)::int * every) end
  from circles where id = c
$$;

/* ---------- who can read what ---------- */

alter table profiles enable row level security;
alter table circles enable row level security;
alter table circle_members enable row level security;
alter table invites enable row level security;
alter table invite_links enable row level security;
alter table reports enable row level security;
alter table report_circles enable row level security;
alter table notes enable row level security;
alter table todos enable row level security;
alter table reactions enable row level security;

create policy "people I share a circle with" on profiles for select using (knows(id));
create policy "make my profile" on profiles for insert with check (id = auth.uid());
create policy "edit my profile" on profiles for update using (id = auth.uid()) with check (id = auth.uid());

create policy "my circles and invites" on circles for select using (is_member(id) or is_invited(id));
create policy "members of my circles" on circle_members for select using (is_member(circle_id) or is_invited(circle_id));
create policy "invites I can see" on invites for select using (user_id = auth.uid() or is_member(circle_id));
create policy "links of circles I run" on invite_links for select using (is_admin(circle_id));

create policy "open or my own" on reports for select using (author_id = auth.uid() or can_read(id));
create policy "start my report" on reports for insert with check (author_id = auth.uid());
create policy "where a report went" on report_circles for select using (is_author(report_id) or opened_in(report_id, circle_id));

create policy "read notes" on notes for select using (can_read(report_id));
create policy "write my notes" on notes for insert with check (is_author(report_id));
create policy "edit my notes" on notes for update using (is_author(report_id)) with check (is_author(report_id));
create policy "delete my notes" on notes for delete using (is_author(report_id));

create policy "my to-dos, and ticked ones in open reports" on todos for select using (user_id = auth.uid() or (done_in is not null and can_read(done_in)));
create policy "add my to-dos" on todos for insert with check (user_id = auth.uid() and (done_in is null or is_author(done_in)));
create policy "edit my to-dos" on todos for update using (user_id = auth.uid()) with check (user_id = auth.uid() and (done_in is null or is_author(done_in)));
create policy "delete my to-dos" on todos for delete using (user_id = auth.uid());

create policy "reactions where I can read" on reactions for select using (is_author(report_id) or opened_in(report_id, circle_id));
create policy "react to others" on reactions for insert with check (user_id = auth.uid() and opened_in(report_id, circle_id) and not is_author(report_id));
create policy "take a reaction back" on reactions for delete using (user_id = auth.uid());

/* ---------- actions ---------- */
-- Circles, members, invites and sending have no direct write access. These functions are the only way in.

create function search_people(q text) returns table (id uuid, handle text, name text, color text)
language sql stable security definer set search_path = public as $$
  with t as (select lower(ltrim(btrim(q), '@')) as v)
  select p.id, p.handle, p.name, p.color
  from profiles p, t
  where auth.uid() is not null and p.id <> auth.uid() and char_length(t.v) >= 2
    and (strpos(p.handle, t.v) > 0 or strpos(lower(p.name), t.v) > 0)
  order by (p.handle = t.v) desc, starts_with(p.handle, t.v) desc, p.handle
  limit 6
$$;

create function create_circle(circle_name text, first_share date, gap int, tz text default 'UTC') returns uuid
language plpgsql security definer set search_path = public as $$
declare c uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if not exists (select 1 from pg_timezone_names where name = tz) then raise exception 'Unknown timezone'; end if;
  insert into circles (name, next_share, every, timezone) values (btrim(circle_name), first_share, gap, tz) returning id into c;
  insert into circle_members (circle_id, user_id, role, since) values (c, auth.uid(), 'admin', circle_today(c));
  return c;
end $$;

create function rename_circle(c uuid, circle_name text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin(c) then raise exception 'Only admins can do this'; end if;
  update circles set name = btrim(circle_name) where id = c;
end $$;

create function invite_person(c uuid, who uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin(c) then raise exception 'Only admins can do this'; end if;
  if has_member(c, who) then return; end if;
  insert into invites (circle_id, user_id, invited_by) values (c, who, auth.uid()) on conflict do nothing;
end $$;

create function cancel_invite(c uuid, who uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin(c) then raise exception 'Only admins can do this'; end if;
  delete from invites where circle_id = c and user_id = who;
end $$;

create function answer_invite(c uuid, yes boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from invites where circle_id = c and user_id = auth.uid();
  if not found then raise exception 'There is no invite'; end if;
  if yes then
    insert into circle_members (circle_id, user_id, since) values (c, auth.uid(), circle_today(c)) on conflict do nothing;
  end if;
end $$;

create function make_invite_link(c uuid) returns text
language plpgsql security definer set search_path = public as $$
declare t text;
begin
  if not is_admin(c) then raise exception 'Only admins can do this'; end if;
  delete from invite_links where circle_id = c;
  insert into invite_links (circle_id, created_by) values (c, auth.uid()) returning token into t;
  return t;
end $$;

-- Opening a link only turns into an invite. The person still says yes themselves.
create function open_invite_link(t text) returns uuid
language plpgsql security definer set search_path = public as $$
declare c uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select circle_id into c from invite_links where token = t and expires_at > now();
  if c is null then raise exception 'This link no longer works'; end if;
  if not is_member(c) then
    insert into invites (circle_id, user_id) values (c, auth.uid()) on conflict do nothing;
  end if;
  return c;
end $$;

create function set_role(c uuid, who uuid, new_role text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin(c) then raise exception 'Only admins can do this'; end if;
  perform 1 from circles where id = c for update;
  update circle_members set role = new_role where circle_id = c and user_id = who;
  if not exists (select 1 from circle_members where circle_id = c and role = 'admin') then raise exception 'A circle needs an admin'; end if;
end $$;

-- Removing someone, or leaving. A circle never goes without an admin, and disappears with its last member.
create function drop_member(c uuid, who uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if who is distinct from auth.uid() and not is_admin(c) then raise exception 'Only admins can do this'; end if;
  perform 1 from circles where id = c for update;
  delete from circle_members where circle_id = c and user_id = who;
  if not found then return; end if;
  -- What was still waiting is withdrawn. What was open is hidden, because its author is no longer a member.
  delete from report_circles rc using reports r
    where rc.report_id = r.id and rc.circle_id = c and r.author_id = who and rc.opens_on > circle_today(c);
  if not exists (select 1 from circle_members where circle_id = c) then
    delete from circles where id = c;
  elsif not exists (select 1 from circle_members where circle_id = c and role = 'admin') then
    update circle_members set role = 'admin' where circle_id = c
      and user_id = (select user_id from circle_members where circle_id = c order by since, joined_at limit 1);
  end if;
end $$;

create function set_schedule(c uuid, next_day date, gap int, who_edits text default null) returns void
language plpgsql security definer set search_path = public as $$
declare now_day date := circle_today(c);
begin
  if not (is_admin(c) or (is_member(c) and (select editors from circles where id = c) = 'anyone')) then
    raise exception 'Only admins can do this';
  end if;
  if next_day < now_day then raise exception 'That day has passed'; end if;
  if next_day = now_day and exists (select 1 from report_circles where circle_id = c and opens_on = now_day) then
    raise exception 'Reports already opened today';
  end if;
  update circles set next_share = next_day, every = gap,
    editors = case when is_admin(c) then coalesce(who_edits, editors) else editors end
    where id = c;
  update report_circles set opens_on = next_day where circle_id = c and opens_on > now_day;
  update reports r set day = (select min(opens_on) from report_circles where report_id = r.id)
    where r.day >= now_day and exists (select 1 from report_circles where report_id = r.id and circle_id = c);
end $$;

-- Addresses my report to circles. An empty list takes it back. Circles that already opened it keep it.
create function send_report(r uuid, to_circles uuid[]) returns void
language plpgsql security definer set search_path = public as $$
declare
  rep reports;
  c uuid;
  t date;
  next_day date;
  last_day date;
  gap int;
  joined date;
begin
  select * into rep from reports where id = r and author_id = auth.uid() for update;
  if not found then raise exception 'Not your report'; end if;
  if exists (select 1 from unnest(to_circles) x where not is_member(x)) then raise exception 'You are not in that circle'; end if;
  delete from report_circles where report_id = r and opens_on > circle_today(circle_id);
  foreach c in array to_circles loop
    t := circle_today(c);
    next_day := share_day(c, greatest(t, rep.from_day));
    if rep.day < t then
      select every into gap from circles where id = c;
      select since into joined from circle_members where circle_id = c and user_id = auth.uid();
      last_day := next_day - gap;
      -- A late one joins the share day it missed.
      if last_day >= rep.day and last_day >= joined then next_day := last_day; end if;
    end if;
    insert into report_circles (report_id, circle_id, opens_on) values (r, c, next_day) on conflict do nothing;
  end loop;
  if rep.day >= current_date then
    update reports set day = coalesce(
      (select min(opens_on) from report_circles where report_id = r),
      (select min(share_day(circle_id, greatest(circle_today(circle_id), rep.from_day))) from circle_members where user_id = auth.uid()),
      day) where id = r;
  end if;
end $$;

-- How many are ready for the next share day, without showing whose report says what.
create function ready_count(c uuid) returns int
language sql stable security definer set search_path = public as $$
  select case when is_member(c) then (
    select count(distinct r.author_id)::int from report_circles rc join reports r on r.id = rc.report_id
    where rc.circle_id = c and rc.opens_on = share_day(c, circle_today(c)) and has_member(c, r.author_id)
  ) end
$$;

/* ---------- access ---------- */

revoke all on all tables in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;

grant select on all tables in schema public to authenticated;
grant insert (id, handle, name, color), update (handle, name, color) on profiles to authenticated;
grant insert (id, from_day, day) on reports to authenticated;
grant insert (id, report_id, text, bucket), update (text, bucket, got_better), delete on notes to authenticated;
grant insert (id, text, done_in), update (text, done_in), delete on todos to authenticated;
grant insert (report_id, circle_id, kind), delete on reactions to authenticated;

-- Not granted: has_member, share_day and circle_today, which would answer questions about circles you are not in.
grant execute on function
  is_member(uuid), is_admin(uuid), is_invited(uuid), is_author(uuid), opened_in(uuid, uuid), can_read(uuid), knows(uuid),
  search_people(text), create_circle(text, date, int, text), rename_circle(uuid, text),
  invite_person(uuid, uuid), cancel_invite(uuid, uuid), answer_invite(uuid, boolean),
  make_invite_link(uuid), open_invite_link(text), set_role(uuid, uuid, text), drop_member(uuid, uuid),
  set_schedule(uuid, date, int, text), send_report(uuid, uuid[]), ready_count(uuid)
to authenticated;
