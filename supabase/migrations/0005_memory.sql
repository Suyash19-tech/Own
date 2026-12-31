-- Own: the agents remember what they suggested.
-- Run this once, after 0004. It only adds one table: nothing already written is touched.
--
-- What became of a suggestion is not kept here. The to-do list already knows whether it was added and ticked off,
-- and agents/memory.py puts the two together.

create table suggestions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references profiles on delete cascade,
  text text not null check (char_length(btrim(text)) between 1 and 200),
  why text not null default '' check (char_length(why) <= 240),
  created_at timestamptz not null default now()
);
create index on suggestions (user_id, created_at desc);

-- Nobody else ever sees these, not even a circle that can read the report.
alter table suggestions enable row level security;
create policy "only my own suggestions" on suggestions for select using (user_id = auth.uid());
create policy "only for myself" on suggestions for insert with check (user_id = auth.uid());

revoke all on suggestions from anon, authenticated;
grant select, insert (text, why) on suggestions to authenticated;

notify pgrst, 'reload schema';
