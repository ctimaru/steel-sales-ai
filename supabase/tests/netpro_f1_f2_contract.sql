-- NETPRO F1/F2 local-only acceptance. No paid user or entitlement is created.
begin;
do $$
declare v record;
begin
 if to_regclass('public.network_pro_checkout_intents') is null then
   raise exception 'NETPRO F1 billing intent table missing';
 end if;
 select c.relrowsecurity into v
 from pg_class c where c.oid='public.network_pro_checkout_intents'::regclass;
 if not v.relrowsecurity then
   raise exception 'NETPRO F1 RLS must be enabled';
 end if;
 if has_table_privilege('anon','public.network_pro_checkout_intents','SELECT') or
    has_table_privilege('authenticated','public.network_pro_checkout_intents','SELECT') or
    has_table_privilege('authenticated','public.network_pro_checkout_intents','INSERT') or
    has_table_privilege('authenticated','public.network_pro_checkout_intents','UPDATE') then
   raise exception 'NETPRO F1 browser must have zero direct checkout access';
 end if;
 if not has_table_privilege('service_role','public.network_pro_checkout_intents','INSERT') then
   raise exception 'NETPRO F1 billing service must insert sessions';
 end if;
 if to_regprocedure('public.netpro_f2_apply_paid_period(uuid,text,text,text,text,text,timestamptz)') is null or
    to_regprocedure('public.netpro_f2_end_subscription(text,text,text)') is null then
   raise exception 'NETPRO F2 automatic lifecycle RPC missing';
 end if;
 if has_function_privilege('authenticated',
    'public.netpro_f2_apply_paid_period(uuid,text,text,text,text,text,timestamptz)','EXECUTE') or
    has_function_privilege('anon',
    'public.netpro_f2_apply_paid_period(uuid,text,text,text,text,text,timestamptz)','EXECUTE') or
    has_function_privilege('authenticated',
    'public.netpro_f2_end_subscription(text,text,text)','EXECUTE') or
    has_function_privilege('anon',
    'public.netpro_f2_end_subscription(text,text,text)','EXECUTE') then
   raise exception 'NETPRO F2 entitlement RPC must never be browser-callable';
 end if;
 if not has_function_privilege('service_role',
    'public.netpro_f2_apply_paid_period(uuid,text,text,text,text,text,timestamptz)','EXECUTE') or
    not has_function_privilege('service_role',
    'public.netpro_f2_end_subscription(text,text,text)','EXECUTE') then
   raise exception 'NETPRO F2 service role must be able to reconcile';
 end if;
 if not exists (
   select 1 from pg_indexes where schemaname='public'
     and indexname='network_pro_checkout_intents_active_org'
     and indexdef like '%pending%' and indexdef like '%paid%'
 ) then
   raise exception 'NETPRO F1 one-active-subscription index missing';
 end if;
 if not exists (
   select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
   where n.nspname='public' and p.proname='netpro_f2_apply_paid_period'
     and not p.prosecdef
     and coalesce(array_to_string(p.proconfig,','),'') like '%search_path=""%'
 ) then
   raise exception 'NETPRO F2 reconciliation must run invoker with pinned search path';
 end if;
end
$$;

-- Disposable lifecycle fixture: overlap a pilot grant with a Stripe module.
insert into auth.users(id,email,email_confirmed_at)
values ('00000000-0000-0000-0000-000000013221','netpro-f2@example.test',now());
insert into public.organizations(id,name,slug,created_by,country_code,industry)
values ('00000000-0000-0000-0000-000000013222','NETPRO F2 fixture','netpro-f2-fixture',
        '00000000-0000-0000-0000-000000013221','IT','steel');
insert into public.organization_memberships(organization_id,user_id,role,status,is_default)
values ('00000000-0000-0000-0000-000000013222',
        '00000000-0000-0000-0000-000000013221','admin','active',true);
insert into public.organization_product_entitlement_events(
  organization_id,product_key,event_type,source_kind,idempotency_key,effective_at,actor_authority_type
) values ('00000000-0000-0000-0000-000000013222','network_pro_producers_it',
          'granted','pilot','netpro-f2-fixture-pilot',now(),'system');
insert into public.network_pro_checkout_intents(
  id,organization_id,created_by,module_keys,territory,billing_interval,stripe_price_id,stripe_checkout_session_id
) values ('00000000-0000-0000-0000-000000013223','00000000-0000-0000-0000-000000013222',
          '00000000-0000-0000-0000-000000013221',array['producers','processors'],
          'IT','monthly','price_fixture0001','cs_test_fixture0001');

do $$
declare
 org uuid:='00000000-0000-0000-0000-000000013222';
 intent uuid:='00000000-0000-0000-0000-000000013223';
begin
 perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000013221',true);
 perform set_config('request.jwt.claim.role','authenticated',true);
 if not private.netpro1b_allowed_for(org,'producers','IT') or
    private.netpro1b_allowed_for(org,'processors','IT') then
   raise exception 'Pending checkout must preserve pilot rights and grant nothing';
 end if;
 perform set_config('request.jwt.claim.role','service_role',true);
 if public.netpro_f2_apply_paid_period(intent,'cs_test_fixture0001','sub_fixture1','cus_fixture1',
      'price_fixture0001','in_fixture1',now()+interval '30 days')->>'status'<>'active' or
    public.netpro_f2_apply_paid_period(intent,'cs_test_fixture0001','sub_fixture1','cus_fixture1',
      'price_fixture0001','in_fixture2',now()+interval '60 days')->>'status'<>'active' then
   raise exception 'Paid subscription and renewal must be recorded';
 end if;
 if public.netpro_f2_apply_paid_period(intent,'cs_test_fixture0001','sub_fixture1','cus_fixture1',
      'price_fixture0001','in_fixture1',now()+interval '30 days')->>'status'<>'already_recorded' then
   raise exception 'Delayed invoice must not shorten a renewal';
 end if;
 perform set_config('request.jwt.claim.role','authenticated',true);
 if not private.netpro1b_allowed_for(org,'processors','IT') or
    private.netpro1b_allowed_for(org,'processors','RO') or
    private.netpro1b_allowed_for(org,'end_users','IT') then
   raise exception 'Paid subscription must unlock only selected modules and territory';
 end if;
 perform set_config('request.jwt.claim.role','service_role',true);
 if public.netpro_f2_end_subscription('sub_fixture1','cus_fixture1','evt_fixture1')->>'status'<>'revoked' or
    public.netpro_f2_end_subscription('sub_fixture1','cus_fixture1','evt_fixture1')->>'status'<>'already_ended' then
   raise exception 'Subscription cancellation must be idempotent';
 end if;
 perform set_config('request.jwt.claim.role','authenticated',true);
 if private.netpro1b_allowed_for(org,'processors','IT') or
    not private.netpro1b_allowed_for(org,'producers','IT') then
   raise exception 'Canceling Stripe must preserve independent pilot access';
 end if;
end
$$;
rollback;
