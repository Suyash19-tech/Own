-- ASSA: what someone is really working towards, and promises that begin the day they are made.
-- Run this once, after 0002. Nothing already written is removed. One thing is corrected: a promise made in somebody's
-- very first report, while it is still open, now begins at once instead of when that report closes.

create table ambitions (
  user_id uuid primary key references profiles on delete cascade,
  text text not null check (char_length(btrim(text)) between 1 and 160),
  shared boolean not null default false,
  created_at timestamptz not null default clock_timestamp()
);

-- Whether a report brought its owner closer. For their eyes only.
create table ambition_checks (
  report_id uuid primary key references reports on delete cascade,
  closer text not null check (closer in ('yes', 'partly', 'no'))
);

-- Being invited is not enough: only people who are in a circle with me see what I chose to show.
create function in_a_circle_with(u uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from circle_members a join circle_members b using (circle_id) where a.user_id = auth.uid() and b.user_id = u)
$$;

alter table ambitions enable row level security;
alter table ambition_checks enable row level security;
create policy "my ambition, and those shown to my circles" on ambitions for select using (user_id = auth.uid() or (shared and in_a_circle_with(user_id)));
create policy "only my own checks" on ambition_checks for select using (is_author(report_id));

-- Empty words take it away.
create function set_ambition(words text, show_circles boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if btrim(words) = '' then
    delete from ambitions where user_id = auth.uid();
  else
    insert into ambitions (user_id, text, shared) values (auth.uid(), btrim(words), show_circles)
      on conflict (user_id) do update set text = excluded.text, shared = excluded.shared;
  end if;
end $$;

create function set_closer(r uuid, how text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_author(r) then raise exception 'Not your report'; end if;
  insert into ambition_checks values (r, how) on conflict (report_id) do update set closer = excluded.closer;
end $$;

/* ---------- promises that begin at once ---------- */

-- A report can now hold two: one lived during it, and one made for the next.
alter table promises add column at_once boolean not null default false;
alter table promises drop constraint promises_made_in_key;
alter table promises add constraint promises_made_in_once unique (made_in, at_once);

drop function make_promise(uuid, uuid, text);
create function make_promise(p uuid, r uuid, words text, now_on boolean default false) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_author(r) then raise exception 'Not your report'; end if;
  if exists (select 1 from promises where made_in = r and at_once = now_on and text <> btrim(words)) then
    if exists (select 1 from promises join promise_answers on promise_id = id where made_in = r and at_once = now_on) then raise exception 'You already answered for this one'; end if;
    if exists (select 1 from report_circles where report_id = r and opens_on <= circle_today(circle_id)) then raise exception 'Your circle has already read this promise'; end if;
  end if;
  insert into promises (id, user_id, made_in, text, at_once) values (p, auth.uid(), r, btrim(words), now_on)
    on conflict (made_in, at_once) do update set text = excluded.text;
end $$;

create or replace function answer_promise(p uuid, r uuid, how text, reason text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not owns_promise(p) then raise exception 'Not your promise'; end if;
  if not is_author(r) then raise exception 'Not your report'; end if;
  if not exists (select 1 from promises where id = p and at_once and made_in = r)
    and (select from_day from reports where id = r) <= (select from_day from reports join promises on made_in = reports.id where promises.id = p) then
    raise exception 'A promise is answered in a later report';
  end if;
  insert into promise_answers values (p, r, how, btrim(reason))
    on conflict (promise_id) do update set report_id = excluded.report_id, kept = excluded.kept, why = excluded.why;
end $$;

update promises p set at_once = true
  from reports r
  where r.id = p.made_in and r.day > current_date
    and not exists (select 1 from reports e where e.author_id = r.author_id and e.from_day < r.from_day)
    and not exists (select 1 from promise_answers a where a.promise_id = p.id)
    and not exists (select 1 from report_circles rc where rc.report_id = r.id and rc.opens_on <= current_date);

/* ---------- access ---------- */

revoke all on ambitions, ambition_checks from anon, authenticated;
grant select on ambitions, ambition_checks to authenticated;
revoke execute on function in_a_circle_with(uuid), set_ambition(text, boolean), set_closer(uuid, text), make_promise(uuid, uuid, text, boolean) from public, anon, authenticated;
grant execute on function in_a_circle_with(uuid), set_ambition(text, boolean), set_closer(uuid, text), make_promise(uuid, uuid, text, boolean) to authenticated;

notify pgrst, 'reload schema';
