-- EXPERT1 local browser fixture. Disposable local database only.
-- Synthetic identities. No customer data. Does not send email or RFQ.

begin;

-- Users are created by the local Auth admin API before this fixture runs.
-- Required emails:
--   expert1-buyer@example.test
--   expert1-owner@example.test
--   expert1-expert@example.test
--   expert1-expert2@example.test
--   expert1-staff@example.test
--   expert1-colleague@example.test
--   expert1-other@example.test

create temporary table expert1_fixture_users as
select id, email from auth.users
where email in (
  'expert1-buyer@example.test',
  'expert1-owner@example.test',
  'expert1-expert@example.test',
  'expert1-expert2@example.test',
  'expert1-staff@example.test',
  'expert1-colleague@example.test',
  'expert1-other@example.test'
);

do $$
begin
  if (select count(*) from expert1_fixture_users) <> 7 then
    raise exception 'EXPERT1 browser fixture requires the seven local Auth users';
  end if;
end $$;

insert into public.organizations(id, name, slug, created_by, onboarding_status)
values
  ('00000000-0000-0000-0000-00000000f001', 'Carpenteria Fixture A', 'expert1-fixture-a',
   (select id from expert1_fixture_users where email = 'expert1-buyer@example.test'), 'completed'),
  ('00000000-0000-0000-0000-00000000f002', 'Carpenteria Fixture B', 'expert1-fixture-b',
   (select id from expert1_fixture_users where email = 'expert1-other@example.test'), 'completed')
on conflict (id) do update set name = excluded.name, onboarding_status = 'completed';

insert into public.organization_memberships(organization_id, user_id, role, status, is_default)
select '00000000-0000-0000-0000-00000000f001', id, 'admin', 'active', true
from expert1_fixture_users where email = 'expert1-buyer@example.test'
on conflict do nothing;

insert into public.organization_memberships(organization_id, user_id, role, status, is_default)
select '00000000-0000-0000-0000-00000000f001', id, 'member', 'active', true
from expert1_fixture_users where email = 'expert1-colleague@example.test'
on conflict do nothing;

insert into public.organization_memberships(organization_id, user_id, role, status, is_default)
select '00000000-0000-0000-0000-00000000f002', id, 'admin', 'active', true
from expert1_fixture_users where email = 'expert1-other@example.test'
on conflict do nothing;

insert into public.user_legal_acceptances(
  user_id, subject_user_ref, privacy_notice_version, privacy_acknowledged_at,
  terms_version, terms_accepted_at, acceptance_source
)
select id, id, '2026-10-04-lr5-v1', now(), '2026-10-04-lr5-v1', now(), 'first_login'
from expert1_fixture_users
on conflict (subject_user_ref, privacy_notice_version, terms_version) do nothing;

insert into public.platform_user_roles(user_id, role, status, granted_by, reason)
select id, 'platform_superadmin', 'active', null, 'EXPERT1 local fixture owner'
from expert1_fixture_users where email = 'expert1-owner@example.test'
on conflict do nothing;

insert into public.platform_staff(user_id, status, activated_at)
select id, 'active', now()
from expert1_fixture_users
where email in ('expert1-expert@example.test','expert1-expert2@example.test','expert1-staff@example.test')
on conflict (user_id) do update set status = 'active', suspended_at = null, revoked_at = null;

insert into public.platform_staff_roles(user_id, role_key, status, assigned_by, reason)
select e.id, 'price_expert', 'active', o.id, 'EXPERT1 local fixture'
from expert1_fixture_users e
cross join expert1_fixture_users o
where e.email in ('expert1-expert@example.test','expert1-expert2@example.test')
  and o.email = 'expert1-owner@example.test'
on conflict do nothing;

insert into public.platform_staff_roles(user_id, role_key, status, assigned_by, reason)
select s.id, 'platform_auditor', 'active', o.id, 'EXPERT1 local fixture'
from expert1_fixture_users s
cross join expert1_fixture_users o
where s.email = 'expert1-staff@example.test'
  and o.email = 'expert1-owner@example.test'
on conflict do nothing;

insert into public.network_companies(id, legal_name, country_code, publication_status)
values
  ('00000000-0000-0000-0000-00000000f401', 'Fittizia Acciai Nord', 'IT', 'published'),
  ('00000000-0000-0000-0000-00000000f402', 'Fittizia Tubi Est', 'IT', 'published')
on conflict (id) do nothing;

update public.expert1_module_settings
   set enabled = true, updated_at = now()
 where singleton;

commit;
