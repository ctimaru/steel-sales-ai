-- B2C1.B.1 REVIEW CANDIDATE. NOT a numbered migration. Never apply in production.
-- Qualify using the repository's protected migration process; no live DDL yet.
-- Preview admission is operator-controlled; authenticated users cannot self-admit.
create table public.b2c1_preview_admissions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create table public.b2c1_personal_projects (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 120 and title !~ '[[:cntrl:]]'),
  created_at timestamptz not null default now()
);
create index b2c1_personal_projects_owner_created on public.b2c1_personal_projects(owner_user_id, created_at desc);
alter table public.b2c1_preview_admissions enable row level security;
alter table public.b2c1_personal_projects enable row level security;
revoke all on public.b2c1_preview_admissions, public.b2c1_personal_projects from public, anon, authenticated;
grant select on public.b2c1_preview_admissions, public.b2c1_personal_projects to authenticated;
grant insert (owner_user_id, title) on public.b2c1_personal_projects to authenticated;
create policy b2c1_admission_self on public.b2c1_preview_admissions for select to authenticated
using (user_id = (select auth.uid()) and (select auth.jwt()->>'is_anonymous') = 'false');
create policy b2c1_projects_self_select on public.b2c1_personal_projects for select to authenticated
using (
  owner_user_id = (select auth.uid())
  and (select auth.jwt()->>'is_anonymous') = 'false'
  and exists (select 1 from public.b2c1_preview_admissions a where a.user_id = (select auth.uid()))
  and (select public.lr5_account_lifecycle_state()->>'authenticated') = 'true'
  and (select public.lr5_account_lifecycle_state()->>'access_suspended') = 'false'
  and (select public.lr5_current_legal_acceptance_state()->>'authenticated') = 'true'
  and (select public.lr5_current_legal_acceptance_state()->>'accepted') = 'true'
);
create policy b2c1_projects_self_insert on public.b2c1_personal_projects for insert to authenticated
with check (
  owner_user_id = (select auth.uid())
  and (select auth.jwt()->>'is_anonymous') = 'false'
  and exists (select 1 from public.b2c1_preview_admissions a where a.user_id = (select auth.uid()))
  and (select public.lr5_account_lifecycle_state()->>'authenticated') = 'true'
  and (select public.lr5_account_lifecycle_state()->>'access_suspended') = 'false'
  and (select public.lr5_current_legal_acceptance_state()->>'authenticated') = 'true'
  and (select public.lr5_current_legal_acceptance_state()->>'accepted') = 'true'
);
-- No grant to create or alter admission, update, delete, or link a project to a company.
-- Account export/erasure, revocation, provider verified-email and real-session acceptance
-- must be qualified before any public implementation. Do not copy test fixtures into production.
