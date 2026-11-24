-- ==============================================================================
-- BurnNote Privacy-First Visitor Analytics Table (Zero Cookies, Zero PII)
-- Run once in Supabase Dashboard -> SQL Editor
-- ==============================================================================

create table if not exists public.autoposter_visits (
  id bigserial primary key,
  timestamp timestamptz not null default now(),
  path text not null,
  source text not null default 'direct',
  referrer_host text,
  visitor_hash text not null
);

create index if not exists idx_autoposter_visits_ts
  on public.autoposter_visits (timestamp desc);

create index if not exists idx_autoposter_visits_source
  on public.autoposter_visits (source);

alter table public.autoposter_visits enable row level security;
revoke all on public.autoposter_visits from anon, authenticated;
