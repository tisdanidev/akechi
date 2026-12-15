-- Akechi account sync. Run once in the Supabase SQL editor of a new project,
-- deploy supabase/functions/passphrase (accounts are made there, already
-- confirmed), then put the project URL and publishable key in app/js/config.js.
--
-- Every record the app makes (subjects, exams, study plans, focus sessions,
-- decks, cards, settings) is one row. `updated_at` is the client's edit time
-- (ms) and decides which edit wins; `synced_at` is the server's time and is
-- what devices pull by.

create table if not exists public.records (
  user_id    uuid        not null references auth.users (id) on delete cascade,
  kind       text        not null,
  id         text        not null,
  data       jsonb,
  updated_at bigint      not null,
  deleted    boolean     not null default false,
  synced_at  timestamptz not null default clock_timestamp(),
  primary key (user_id, kind, id)
);

create index if not exists records_pull on public.records (user_id, synced_at);

alter table public.records enable row level security;

revoke all on public.records from anon;
grant select, insert, update, delete on public.records to authenticated;

drop policy if exists "own records" on public.records;
create policy "own records" on public.records
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- The newer edit wins: an upsert carrying an older updated_at leaves the row alone.
create or replace function public.records_newer_wins() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.updated_at < old.updated_at then
    return old;
  end if;
  new.synced_at := clock_timestamp();
  return new;
end $$;

drop trigger if exists records_newer_wins on public.records;
create trigger records_newer_wins
  before insert or update on public.records
  for each row execute function public.records_newer_wins();
