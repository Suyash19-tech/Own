-- Own: several notes about the same thing can be read as one.
-- Run this once, after 0005. It adds one column to notes and one to todos, and changes nothing already written.
--
-- The notes and ticked to-dos behind a tidied note stay as they were written, and only point to it. Deleting the
-- tidied note lets go of them, so undoing is the same as deleting it.

alter table notes add column merged_into uuid references notes on delete set null;
alter table todos add column merged_into uuid references notes on delete set null;
create index on notes (merged_into);
create index on todos (merged_into);

/* ---------- who can read what ---------- */
-- Friends read the tidied note. What it was made of is only for the person who wrote it.

drop policy "read notes" on notes;
create policy "read notes" on notes for select using (is_author(report_id) or (merged_into is null and can_read(report_id)));

drop policy "my to-dos, and ticked ones in open reports" on todos;
create policy "my to-dos, and ticked ones in open reports" on todos for select
  using (user_id = auth.uid() or (merged_into is null and done_in is not null and can_read(done_in)));

/* ---------- actions ---------- */
-- merged_into has no direct write access. This function is the only way in.

-- Puts one note in place of others from the same part of the same report. A tidied note can be tidied again:
-- then what it was made of moves on to the new one.
create function tidy_notes(n uuid, r uuid, words text, from_notes uuid[], from_todos uuid[]) returns void
language plpgsql security definer set search_path = public as $$
declare
  parts text[];
  old uuid[];
  start timestamptz;
begin
  if not is_author(r) then raise exception 'Not your report'; end if;
  perform 1 from notes where report_id = r for update;
  perform 1 from todos where done_in = r for update;

  if cardinality(from_notes) + cardinality(from_todos) = 0
    or (select count(*) from notes where id = any(from_notes) and report_id = r and merged_into is null) <> cardinality(from_notes)
    or (select count(*) from todos where id = any(from_todos) and done_in = r and user_id = auth.uid() and merged_into is null) <> cardinality(from_todos)
  then raise exception 'Your notes have changed. Look again'; end if;

  -- A ticked to-do counts as something that went well.
  select array_agg(distinct bucket) into parts from (
    select bucket from notes where id = any(from_notes)
    union all select 'well' from todos where id = any(from_todos)) x;
  if cardinality(parts) <> 1 then raise exception 'These belong to different parts'; end if;

  select coalesce(array_agg(x.id), '{}') into old from notes x where x.id = any(from_notes)
    and (exists (select 1 from notes c where c.merged_into = x.id) or exists (select 1 from todos c where c.merged_into = x.id));
  -- It takes the place of the first one.
  select min(created_at) into start from notes where id = any(from_notes);

  insert into notes (id, report_id, text, bucket, created_at) values (n, r, btrim(words), parts[1], coalesce(start, clock_timestamp()));
  update notes set merged_into = n where (id = any(from_notes) and not id = any(old)) or merged_into = any(old);
  update todos set merged_into = n where id = any(from_todos) or merged_into = any(old);
  delete from notes where id = any(old);
end $$;

-- A tidied note must not go on saying that something was done once its to-do is unticked or deleted.
create function untidy_todo() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from notes where id = old.merged_into;
  return null;
end $$;
create trigger unticked after update of done_in on todos for each row
  when (old.merged_into is not null and new.done_in is distinct from old.done_in) execute function untidy_todo();
create trigger deleted after delete on todos for each row
  when (old.merged_into is not null) execute function untidy_todo();

revoke execute on function tidy_notes(uuid, uuid, text, uuid[], uuid[]), untidy_todo() from public, anon, authenticated;
grant execute on function tidy_notes(uuid, uuid, text, uuid[], uuid[]) to authenticated;

notify pgrst, 'reload schema';
