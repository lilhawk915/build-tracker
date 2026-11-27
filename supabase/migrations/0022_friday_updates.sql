-- Friday build-update emails to clients. One row per job per week once the office acts on the draft:
-- 'sent' (the send-update function writes it, after the email went out from Blake's Gmail) or 'skipped'.
-- The draft itself is worked out in the app from the schedule and photos; nothing is stored until then.
-- Admin only: these are customer-facing and every one is reviewed before it goes.

create table public.client_updates (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs (id) on delete cascade,
  week_of date not null,
  status text not null check (status in ('sent', 'skipped')),
  to_email text not null default '',
  subject text not null default '',
  body_text text not null default '',
  photo_ids uuid[] not null default '{}',
  acted_by uuid default auth.uid(),
  acted_at timestamptz not null default now(),
  unique (job_id, week_of)
);
create index on public.client_updates (week_of);

alter table public.client_updates enable row level security;
create policy admin_all on public.client_updates for all to authenticated
  using (private.is_admin()) with check (private.is_admin());
