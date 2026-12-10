-- TNSP Scheduler: private Lisa + Andrew agenda
-- Run once in Supabase: SQL Editor -> New query -> paste -> Run.
--
-- BEFORE RUNNING: replace ANDREW_EMAIL_HERE (two places below) with the email
-- Andrew will sign in with.
--
-- This table is locked down with row-level security. Only signed-in users
-- whose email is Lisa's or Andrew's can read or change it. The public "anon"
-- key the rest of the Scheduler uses gets no access at all.

create table if not exists public.agenda_items (
  id           uuid primary key default gen_random_uuid(),
  title        text not null,
  category     text not null default 'Other',
  raised_by    text,
  decide_by    date,
  prep_notes   text default '',
  questions    text default '',
  status       text not null default 'open' check (status in ('open', 'decided')),
  decision     text default '',
  action_items text default '',
  decided_at   timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

alter table public.agenda_items enable row level security;

-- No access for the public key
revoke all on public.agenda_items from anon;
grant select, insert, update, delete on public.agenda_items to authenticated;

drop policy if exists "Lisa and Andrew only" on public.agenda_items;
create policy "Lisa and Andrew only" on public.agenda_items
  for all to authenticated
  using (
    lower(auth.jwt() ->> 'email') in ('lisa@truenorthscreenprinting.ca', lower('ANDREW_EMAIL_HERE'))
  )
  with check (
    lower(auth.jwt() ->> 'email') in ('lisa@truenorthscreenprinting.ca', lower('ANDREW_EMAIL_HERE'))
  );
