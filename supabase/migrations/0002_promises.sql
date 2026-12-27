-- ASSA: one promise per report, answered in a later one.
-- Run this once, after 0001. It only adds things: nothing already written is touched.
--
-- Three tables, because they are for different eyes. The promise is read with the report it was made in, the answer
-- with the report it was given in, and the obstacle and the plan by nobody but their owner.

create table promises (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles on delete cascade,
  made_in uuid not null unique references reports on delete cascade,
  text text not null check (char_length(btrim(text)) between 1 and 200),
  created_at timestamptz not null default clock_timestamp()
);
create index on promises (user_id);

create table promise_plans (
  promise_id uuid primary key references promises on delete cascade,
  obstacle text not null default '' check (char_length(obstacle) <= 300),
  hands text not null default '' check (char_length(hands) <= 200),
  if_this text not null check (char_length(btrim(if_this)) between 1 and 200),
  then_that text not null check (char_length(btrim(then_that)) between 1 and 200)
);

create table promise_answers (
  promise_id uuid primary key references promises on delete cascade,
  report_id uuid not null unique references reports on delete cascade,
  kept text not null check (kept in ('yes', 'partly', 'no')),
  why text not null default '' check (char_length(why) <= 300)
);

/* ---------- who can read what ---------- */

create function owns_promise(p uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from promises where id = p and user_id = auth.uid()) $$;

-- An answer means nothing without its promise, so whoever may read the one may read the other.
create function answer_open(p uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from promise_answers where promise_id = p and can_read(report_id)) $$;

alter table promises enable row level security;
alter table promise_plans enable row level security;
alter table promise_answers enable row level security;

create policy "promises in reports I can read" on promises for select using (user_id = auth.uid() or can_read(made_in) or answer_open(id));
create policy "answers in reports I can read" on promise_answers for select using (can_read(report_id));
create policy "only my own plans" on promise_plans for select using (owns_promise(promise_id));

/* ---------- actions ---------- */

-- Makes the promise of a report, or changes it. The words are fixed once a circle has read them; the plan never is.
create function make_promise(p uuid, r uuid, words text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_author(r) then raise exception 'Not your report'; end if;
  if exists (select 1 from promises where made_in = r and text <> btrim(words)) then
    if exists (select 1 from promises join promise_answers on promise_id = id where made_in = r) then raise exception 'You already answered for this one'; end if;
    if exists (select 1 from report_circles where report_id = r and opens_on <= circle_today(circle_id)) then raise exception 'Your circle has already read this promise'; end if;
  end if;
  insert into promises (id, user_id, made_in, text) values (p, auth.uid(), r, btrim(words))
    on conflict (made_in) do update set text = excluded.text;
end $$;

create function drop_promise(p uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not owns_promise(p) then raise exception 'Not your promise'; end if;
  if exists (select 1 from promise_answers where promise_id = p) then raise exception 'You already answered for this one'; end if;
  if exists (select 1 from promises join report_circles on report_id = made_in where id = p and opens_on <= circle_today(circle_id)) then
    raise exception 'Your circle has already read this promise';
  end if;
  delete from promises where id = p;
end $$;

-- An empty plan takes it away.
create function plan_promise(p uuid, what_stops text, in_my_hands text, when_this text, do_that text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not owns_promise(p) then raise exception 'Not your promise'; end if;
  delete from promise_plans where promise_id = p;
  if btrim(when_this) <> '' and btrim(do_that) <> '' then
    insert into promise_plans values (p, btrim(what_stops), btrim(in_my_hands), btrim(when_this), btrim(do_that));
  end if;
end $$;

create function answer_promise(p uuid, r uuid, how text, reason text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not owns_promise(p) then raise exception 'Not your promise'; end if;
  if not is_author(r) then raise exception 'Not your report'; end if;
  if (select from_day from reports where id = r) <= (select from_day from reports join promises on made_in = reports.id where promises.id = p) then
    raise exception 'A promise is answered in a later report';
  end if;
  insert into promise_answers values (p, r, how, btrim(reason))
    on conflict (promise_id) do update set report_id = excluded.report_id, kept = excluded.kept, why = excluded.why;
end $$;

/* ---------- one more reaction, for a hard answer given honestly ---------- */

alter table reactions drop constraint reactions_kind_check;
alter table reactions add constraint reactions_kind_check check (kind in ('strong', 'proud', 'push', 'same', 'honest'));

/* ---------- access ---------- */

revoke all on promises, promise_plans, promise_answers from anon, authenticated;
grant select on promises, promise_plans, promise_answers to authenticated;
revoke execute on function
  owns_promise(uuid), answer_open(uuid), make_promise(uuid, uuid, text), drop_promise(uuid),
  plan_promise(uuid, text, text, text, text), answer_promise(uuid, uuid, text, text)
from public, anon, authenticated;
grant execute on function
  owns_promise(uuid), answer_open(uuid), make_promise(uuid, uuid, text), drop_promise(uuid),
  plan_promise(uuid, text, text, text, text), answer_promise(uuid, uuid, text, text)
to authenticated;

notify pgrst, 'reload schema';
