-- B2C1.B.2 isolated SQL acceptance. Only run in disposable local Supabase CI.
-- This is role/JWT-claim simulation, not hosted Supabase Auth acceptance.
begin;
select to_regclass('public.b2c1_preview_admissions') is null as needs_candidate \gset
\if :needs_candidate
\ir ../../docs/architecture/b2c1-b1-preview-schema.sql
\endif

create function pg_temp.b2c1_assert(ok boolean,msg text) returns void language plpgsql as $$
begin if not coalesce(ok,false) then raise exception 'B2C1 assertion failed: %',msg; end if; end $$;
create function pg_temp.b2c1_raises(stmt text,expected text) returns void language plpgsql as $$
begin
 begin execute stmt;
 exception when others then
  if sqlstate<>expected then raise exception 'Expected SQLSTATE %, got %: %',expected,sqlstate,sqlerrm; end if;
  return;
 end;
 raise exception 'B2C1 statement unexpectedly succeeded';
end $$;

insert into auth.users(id,email,email_confirmed_at) values
 ('00000000-0000-0000-0000-00000000bc01','b2c1-consumer-a@example.test',now()),
 ('00000000-0000-0000-0000-00000000bc02','b2c1-consumer-b@example.test',now());
insert into public.organizations(id,name,slug,created_by,onboarding_status) values
 ('00000000-0000-0000-0000-00000000bc10','B2C1 Synthetic Organization','b2c1-synthetic-organization','00000000-0000-0000-0000-00000000bc02','completed');
insert into public.organization_memberships(organization_id,user_id,role,business_role,status,is_default) values
 ('00000000-0000-0000-0000-00000000bc10','00000000-0000-0000-0000-00000000bc02','admin','sales_director','active',true),
 ('00000000-0000-0000-0000-00000000bc10','00000000-0000-0000-0000-00000000bc01','member','salesperson','active',true);
insert into public.b2c1_preview_admissions(user_id) values ('00000000-0000-0000-0000-00000000bc01');

select pg_temp.b2c1_assert(
 not has_table_privilege('anon','public.b2c1_personal_projects','SELECT')
 and not has_table_privilege('anon','public.b2c1_personal_materials','SELECT')
 and not has_table_privilege('authenticated','public.b2c1_preview_admissions','INSERT')
 and not has_table_privilege('authenticated','public.b2c1_personal_projects','UPDATE')
 and not has_table_privilege('authenticated','public.b2c1_personal_materials','UPDATE'),
 'deny anonymous, self-admission, owner changes');
select pg_temp.b2c1_assert(not exists(
 select 1 from information_schema.columns where table_schema='public'
 and table_name in ('b2c1_personal_projects','b2c1_personal_materials') and column_name='organization_id'
), 'no organization association');

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000bc01',true);
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-00000000bc01","role":"authenticated","is_anonymous":false}',true);
select pg_temp.b2c1_raises($q$insert into public.b2c1_personal_projects(owner_user_id,title) values(auth.uid(),'Denied before acceptance')$q$,'42501');
select public.lr5_record_legal_acceptance(true,true,'first_login');
select pg_temp.b2c1_raises($q$insert into public.b2c1_personal_projects(owner_user_id,title) values('00000000-0000-0000-0000-00000000bc02','Forged owner')$q$,'42501');
insert into public.b2c1_personal_projects(owner_user_id,title) values(auth.uid(),'Personal steel project') returning id as project_a \gset
select set_config('b2c1.test_project',:'project_a',true);
insert into public.b2c1_personal_materials(id,project_id,owner_user_id,shape,method,side_a_mm,thickness_mm,length_m,pieces)
values('00000000-0000-0000-0000-00000000bc11',:'project_a',auth.uid(),'round','geometric',40,2,1.5,4);
select pg_temp.b2c1_assert((select count(*)=1 from public.b2c1_personal_materials where project_id=:'project_a'),'owner can read own material');
select pg_temp.b2c1_raises($q$insert into public.b2c1_personal_materials(id,project_id,owner_user_id,shape,method,side_a_mm,thickness_mm,length_m,pieces)
 values(gen_random_uuid(),current_setting('b2c1.test_project')::uuid,auth.uid(),'round','geometric',4,2,1.5,4)$q$,'23514');
select pg_temp.b2c1_raises($q$insert into public.b2c1_personal_materials(id,project_id,owner_user_id,shape,method,side_a_mm,thickness_mm,length_m,pieces)
 values('00000000-0000-0000-0000-00000000bc11',current_setting('b2c1.test_project')::uuid,auth.uid(),'round','geometric',40,2,1.5,4)$q$,'23505');

-- Same account, anonymous JWT claim: fail closed even with admission and legal evidence.
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-00000000bc01","role":"authenticated","is_anonymous":true}',true);
select pg_temp.b2c1_assert((select count(*)=0 from public.b2c1_personal_projects),'anonymous claim cannot read personal projects');
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-00000000bc01","role":"authenticated","is_anonymous":false}',true);

-- Cross-user B has the same company, but cannot access A's personal project.
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000bc02',true);
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-00000000bc02","role":"authenticated","is_anonymous":false}',true);
select public.lr5_record_legal_acceptance(true,true,'first_login');
select pg_temp.b2c1_raises($q$insert into public.b2c1_preview_admissions(user_id) values(auth.uid())$q$,'42501');
select pg_temp.b2c1_raises($q$insert into public.b2c1_personal_projects(owner_user_id,title) values(auth.uid(),'No admission')$q$,'42501');
reset role;
insert into public.b2c1_preview_admissions(user_id) values ('00000000-0000-0000-0000-00000000bc02');
set local role authenticated;
select pg_temp.b2c1_assert((select count(*)=0 from public.b2c1_personal_projects where id=:'project_a') and
 (select count(*)=0 from public.b2c1_personal_materials where project_id=:'project_a'),'admitted same-company user cannot see A');
select pg_temp.b2c1_raises($q$insert into public.b2c1_personal_materials(id,project_id,owner_user_id,shape,method,side_a_mm,thickness_mm,length_m,pieces)
 values(gen_random_uuid(),current_setting('b2c1.test_project')::uuid,auth.uid(),'round','geometric',40,2,1.5,4)$q$,'42501');
delete from public.b2c1_personal_materials where id='00000000-0000-0000-0000-00000000bc11';
insert into public.b2c1_personal_projects(owner_user_id,title) values(auth.uid(),'B personal project') returning id as project_b \gset
select pg_temp.b2c1_assert((select count(*)=1 from public.b2c1_personal_projects),'B can only see own project');

select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000bc01',true);
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-00000000bc01","role":"authenticated","is_anonymous":false}',true);
select pg_temp.b2c1_assert((select count(*)=1 from public.b2c1_personal_materials where project_id=:'project_a'),'foreign delete did not remove A material');
insert into public.b2c1_personal_materials(id,project_id,owner_user_id,shape,method,side_a_mm,thickness_mm,length_m,pieces)
select gen_random_uuid(),:'project_a'::uuid,auth.uid(),'round','geometric',40,2,1.5,1 from generate_series(1,99);
select pg_temp.b2c1_assert((select count(*)=100 from public.b2c1_personal_materials where project_id=:'project_a'),'100 row bound accepted');
select pg_temp.b2c1_raises($q$insert into public.b2c1_personal_materials(id,project_id,owner_user_id,shape,method,side_a_mm,thickness_mm,length_m,pieces)
 values(gen_random_uuid(),current_setting('b2c1.test_project')::uuid,auth.uid(),'round','geometric',40,2,1.5,1)$q$,'23514');
delete from public.b2c1_personal_materials where id='00000000-0000-0000-0000-00000000bc11';
select pg_temp.b2c1_assert((select count(*)=99 from public.b2c1_personal_materials where project_id=:'project_a'),'owner removal verified');

reset role;
delete from public.b2c1_preview_admissions where user_id='00000000-0000-0000-0000-00000000bc01';
set local role authenticated;
select pg_temp.b2c1_assert((select count(*)=0 from public.b2c1_personal_projects) and (select count(*)=0 from public.b2c1_personal_materials),'revoked admission denies read');
select pg_temp.b2c1_raises($q$insert into public.b2c1_personal_projects(owner_user_id,title) values(auth.uid(),'Revoked')$q$,'42501');
reset role;
insert into public.b2c1_preview_admissions(user_id) values ('00000000-0000-0000-0000-00000000bc01');
set local role authenticated;
select public.lr5_request_account_erasure('DELETE_MY_ACCOUNT');
select pg_temp.b2c1_assert((public.lr5_account_lifecycle_state()->>'access_suspended')='true','account closure suspends A');
select pg_temp.b2c1_assert((select count(*)=0 from public.b2c1_personal_projects) and (select count(*)=0 from public.b2c1_personal_materials),'suspended account denied');
select pg_temp.b2c1_raises($q$insert into public.b2c1_personal_projects(owner_user_id,title) values(auth.uid(),'Suspended')$q$,'42501');
reset role;
rollback;
