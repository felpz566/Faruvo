-- Faruvo training infrastructure.
-- Run this in the Supabase SQL Editor after confirming the intended project.
-- All access is server-side through the service role; never expose that key to the browser.

create table if not exists public.training_jobs (
  id uuid primary key,
  user_id text not null,
  status text not null default 'queued'
    check (status in ('queued', 'running', 'completed', 'failed', 'cancelled')),
  model_name text not null default 'faruvo-small-from-scratch',
  dataset_path text not null,
  checkpoint_path text,
  config jsonb not null default '{}'::jsonb,
  metrics jsonb not null default '{}'::jsonb,
  error_message text,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz
);

create index if not exists training_jobs_user_created_idx
  on public.training_jobs (user_id, created_at desc);

create index if not exists training_jobs_status_created_idx
  on public.training_jobs (status, created_at asc);

create table if not exists public.training_metrics (
  id bigint generated always as identity primary key,
  job_id uuid not null references public.training_jobs(id) on delete cascade,
  step integer not null,
  epoch integer not null,
  loss double precision,
  tokens_processed bigint not null default 0,
  dataset_tokens_total bigint not null default 0,
  tokens_per_second double precision not null default 0,
  active_parameters bigint not null default 0,
  total_parameters bigint not null default 0,
  progress double precision not null default 0,
  device text,
  created_at timestamptz not null default now(),
  unique (job_id, step)
);

alter table public.training_metrics add column if not exists device text;

create index if not exists training_metrics_job_step_idx
  on public.training_metrics (job_id, step desc);

alter table public.training_jobs enable row level security;
alter table public.training_metrics enable row level security;

revoke all on public.training_jobs from anon, authenticated;
revoke all on public.training_metrics from anon, authenticated;
grant all on public.training_jobs to service_role;
grant all on public.training_metrics to service_role;
grant usage, select on sequence public.training_metrics_id_seq to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('faruvo-training-datasets', 'faruvo-training-datasets', false, 10485760, array['application/json']),
  ('faruvo-training-checkpoints', 'faruvo-training-checkpoints', false, 524288000, array['application/octet-stream'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- No anon/authenticated Storage policies are created. The trusted server/worker
-- accesses these private buckets using the service-role key only.
