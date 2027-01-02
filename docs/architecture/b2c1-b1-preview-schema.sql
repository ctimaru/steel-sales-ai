-- B2C1.B.1+B.2 REVIEW CANDIDATE. NOT a numbered migration. Never apply in production.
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

-- Raw steel geometry; weight is recomputed by the shared canonical application engines.
alter table public.b2c1_personal_projects add constraint b2c1_project_owner_unique unique(id,owner_user_id);
create table public.b2c1_personal_materials (
 id uuid primary key,
 project_id uuid not null,
 owner_user_id uuid not null,
 shape text not null check (shape in ('round','square','rectangular')),
 method text not null check (method in ('en10219','en10210','geometric')),
 side_a_mm numeric not null check (side_a_mm>0 and side_a_mm<=1000 and scale(side_a_mm)<=3),
 side_b_mm numeric check (side_b_mm>0 and side_b_mm<=1000 and scale(side_b_mm)<=3),
 thickness_mm numeric not null check (thickness_mm>0 and thickness_mm<=100 and scale(thickness_mm)<=3),
 length_m numeric not null check (length_m>0 and length_m<=24 and scale(length_m)<=3),
 pieces integer not null check (pieces between 1 and 1000),
 created_at timestamptz not null default now(),
 foreign key (project_id,owner_user_id) references public.b2c1_personal_projects(id,owner_user_id) on delete cascade,
 check ((shape='rectangular' and side_b_mm is not null) or (shape<>'rectangular' and side_b_mm is null)),
 check (side_a_mm>2*thickness_mm and (side_b_mm is null or side_b_mm>2*thickness_mm)),
 check (shape='round' or method='geometric' or least(side_a_mm,coalesce(side_b_mm,side_a_mm))>6*thickness_mm)
);
create index b2c1_personal_materials_project_owner_created on public.b2c1_personal_materials(project_id,owner_user_id,created_at,id);
alter table public.b2c1_personal_materials enable row level security;
revoke all on public.b2c1_personal_materials from public,anon,authenticated;
grant select,delete on public.b2c1_personal_materials to authenticated;
grant insert (id,project_id,owner_user_id,shape,method,side_a_mm,side_b_mm,thickness_mm,length_m,pieces) on public.b2c1_personal_materials to authenticated;
create policy b2c1_material_select on public.b2c1_personal_materials for select to authenticated
using (owner_user_id=(select auth.uid()) and exists(select 1 from public.b2c1_personal_projects p where p.id=b2c1_personal_materials.project_id and p.owner_user_id=b2c1_personal_materials.owner_user_id));
create policy b2c1_material_insert on public.b2c1_personal_materials for insert to authenticated
with check (owner_user_id=(select auth.uid()) and exists(select 1 from public.b2c1_personal_projects p where p.id=b2c1_personal_materials.project_id and p.owner_user_id=b2c1_personal_materials.owner_user_id));
create policy b2c1_material_delete on public.b2c1_personal_materials for delete to authenticated
using (owner_user_id=(select auth.uid()) and exists(select 1 from public.b2c1_personal_projects p where p.id=b2c1_personal_materials.project_id and p.owner_user_id=b2c1_personal_materials.owner_user_id));
create function public.b2c1_material_limit() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if new.owner_user_id is distinct from (select auth.uid()) or not exists(
   select 1 from public.b2c1_personal_projects p where p.id=new.project_id and p.owner_user_id=new.owner_user_id
 ) then raise exception 'Personal project unavailable' using errcode='42501'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.project_id::text,0));
 if not exists(select 1 from public.b2c1_personal_materials m where m.id=new.id and m.project_id=new.project_id)
 and (select count(*) from public.b2c1_personal_materials m where m.project_id=new.project_id)>=100 then
   raise exception 'Personal project material limit' using errcode='23514';
 end if;
 return new;
end; $$;
revoke all on function public.b2c1_material_limit() from public,anon,authenticated;
create trigger b2c1_material_limit before insert on public.b2c1_personal_materials
for each row execute function public.b2c1_material_limit();
