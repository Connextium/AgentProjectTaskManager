begin;

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  description text not null default '' check (char_length(description) <= 2000),
  status text not null default 'planned'
    check (status in ('planned', 'active', 'completed', 'archived')),
  owner_id text not null check (char_length(owner_id) between 1 and 255),
  creation_key text check (char_length(creation_key) between 1 and 512),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, creation_key)
);

create table if not exists public.project_participants (
  project_id uuid not null references public.projects (id) on delete cascade,
  applicant_id text not null check (char_length(applicant_id) between 1 and 255),
  status text not null default 'pending' check (status in ('pending', 'approved')),
  requested_at timestamptz not null default now(),
  approved_at timestamptz,
  primary key (project_id, applicant_id),
  check ((status = 'approved') = (approved_at is not null))
);

create index if not exists project_participants_request_order
  on public.project_participants (project_id, requested_at, applicant_id);

alter table public.projects enable row level security;
alter table public.project_participants enable row level security;

-- The agent uses a server-side database connection. Remove Data API grants
-- that can be inherited from Supabase's default privileges.
revoke all privileges on table public.projects, public.project_participants from public;

do $$
declare
  api_role name;
begin
  for api_role in
    select rolname from pg_catalog.pg_roles
    where rolname in ('anon', 'authenticated', 'service_role')
  loop
    execute format(
      'revoke all privileges on table public.projects, public.project_participants from %I',
      api_role
    );
  end loop;
end;
$$;

commit;
