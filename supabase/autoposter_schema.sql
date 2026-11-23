-- ==============================================================================
-- BurnNote 24/7 Cloud Autoposter Schema (Supabase PostgreSQL)
-- Run this once in Supabase Dashboard -> SQL Editor
-- ==============================================================================

create table if not exists public.autoposter_state (
  id text primary key default 'main',
  state jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.autoposter_history (
  id bigserial primary key,
  timestamp timestamptz not null default now(),
  channel_id text not null,
  platform text not null,
  target text not null,
  post_id text,
  status text not null,
  external_url text,
  error text,
  preview text
);

create index if not exists idx_autoposter_history_ts
  on public.autoposter_history (timestamp desc);

-- Lock down with Row Level Security (only SUPABASE_SERVICE_ROLE_KEY can access)
alter table public.autoposter_state enable row level security;
alter table public.autoposter_history enable row level security;

revoke all on public.autoposter_state from anon, authenticated;
revoke all on public.autoposter_history from anon, authenticated;
