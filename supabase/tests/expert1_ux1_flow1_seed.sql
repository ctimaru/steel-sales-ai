-- EXPERT1-UX1 FLOW1: enable the module in disposable local Supabase ONLY.
-- Uses DEMOTEST2.3 producer as the sole platform owner so they can take
-- unassigned valuations. Never run against hosted/production databases.
\set ON_ERROR_STOP on
begin;

insert into public.platform_user_roles (user_id, role, status, granted_by, reason)
select :'producer_user_id'::uuid, 'platform_superadmin', 'active', null, 'EXPERT1-UX1 FLOW1 local owner'
where not exists (
  select 1 from public.platform_user_roles
  where role = 'platform_superadmin' and status = 'active'
);

-- Fail closed if another owner already occupies the unique active slot.
select 1 / (
  select count(*)::int from public.platform_user_roles
  where user_id = :'producer_user_id'::uuid
    and role = 'platform_superadmin'
    and status = 'active'
);

update public.expert1_module_settings
   set enabled = true, updated_at = now()
 where singleton;

commit;
