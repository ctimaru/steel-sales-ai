-- SUPER-AI1 E.1.B.2.C.5.2.B2: private runtime review only.
-- No operational migration identity, grants, routes, public/QA RPCs or legacy replacements.
DO $runtime_storage$ BEGIN IF NOT ((select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='private' and c.relname in ('super_ai1_e1b2_delivery_claims','super_ai1_e1b2_confirmations','super_ai1_e1b2_result_receipts','super_ai1_e1b2_verified_intents','super_ai1_e1b2_verified_events') and c.relkind='r' and c.relrowsecurity and pg_get_userbyid(c.relowner)='postgres' and not exists(select 1 from pg_policy x where x.polrelid=c.oid) and not exists(select 1 from aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) x where x.grantee<>c.relowner) and not exists(select 1 from pg_attribute a cross join lateral aclexplode(a.attacl) x where a.attrelid=c.oid and a.attnum>0 and x.grantee<>c.relowner) and not exists(select 1 from unnest(array['anon','authenticated','service_role']) r where has_table_privilege(r,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') or has_any_column_privilege(r,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')))=5 AND (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='private' and p.proname='super_ai1_e1b2_stamp_post' and p.pronargs=0 and pg_get_userbyid(p.proowner)='postgres' and not p.prosecdef and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where a.grantee<>p.proowner) and not exists(select 1 from unnest(array['anon','authenticated','service_role']) r where has_function_privilege(r,p.oid,'EXECUTE')))=1 AND (select count(*) from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace join pg_proc p on p.oid=t.tgfoid where n.nspname='private' and c.relname in ('super_ai1_e1b2_delivery_claims','super_ai1_e1b2_confirmations','super_ai1_e1b2_result_receipts','super_ai1_e1b2_verified_intents','super_ai1_e1b2_verified_events') and c.relname='super_ai1_e1b2_delivery_claims' and t.tgname='super_ai1_e1b2_stamp_post' and p.proname='super_ai1_e1b2_stamp_post' and not t.tgisinternal and t.tgenabled='O')=1) THEN RAISE EXCEPTION 'E1B2_RUNTIME_STORAGE_PREREQUISITE' USING ERRCODE='55000'; END IF; END $runtime_storage$;
DO $b2_private_gate$ BEGIN
IF current_database()<>'postgres' OR session_user<>'postgres' OR current_user<>'postgres' OR pg_is_in_recovery() THEN RAISE EXCEPTION 'E1B2_RUNTIME_TARGET' USING ERRCODE='55000'; END IF;
IF (select count(*) from pg_proc p where left(p.proname,15)='super_ai1_e1b2_')<>1 OR to_regprocedure('private.super_ai1_e1b2_stamp_post()') IS NULL THEN RAISE EXCEPTION 'E1B2_RUNTIME_ALREADY_OR_PARTIAL' USING ERRCODE='55000'; END IF;
IF EXISTS(select 1 from private.super_ai1_e1b2_confirmations) THEN RAISE EXCEPTION 'E1B2_LEDGER_NOT_EMPTY' USING ERRCODE='55000'; END IF;
IF EXISTS(select 1 from private.super_ai1_e1b2_delivery_claims) THEN RAISE EXCEPTION 'E1B2_LEDGER_NOT_EMPTY' USING ERRCODE='55000'; END IF;
IF EXISTS(select 1 from private.super_ai1_e1b2_result_receipts) THEN RAISE EXCEPTION 'E1B2_LEDGER_NOT_EMPTY' USING ERRCODE='55000'; END IF;
IF EXISTS(select 1 from private.super_ai1_e1b2_verified_intents) THEN RAISE EXCEPTION 'E1B2_LEDGER_NOT_EMPTY' USING ERRCODE='55000'; END IF;
IF EXISTS(select 1 from private.super_ai1_e1b2_verified_events) THEN RAISE EXCEPTION 'E1B2_LEDGER_NOT_EMPTY' USING ERRCODE='55000'; END IF;
IF NOT EXISTS(select 1 from pg_proc p where p.oid=to_regprocedure('private.netpro1b_allowed_for(uuid,text,text)') and md5(p.prosrc)='6cb56d82f27e3164fffc4e23a96dc6b9' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=true and p.provolatile='s' and p.proconfig=array['search_path=""']::text[] and has_function_privilege('authenticated',p.oid,'EXECUTE')=true and has_function_privilege('anon',p.oid,'EXECUTE')=false and has_function_privilege('service_role',p.oid,'EXECUTE')=false) THEN RAISE EXCEPTION 'E1B2_RUNTIME_DEPENDENCY: private.netpro1b_allowed_for(uuid,text,text)' USING ERRCODE='55000'; END IF;
IF NOT EXISTS(select 1 from pg_proc p where p.oid=to_regprocedure('private.netpro1b_europe_country(text)') and md5(p.prosrc)='50683aba38557125f6b3d8dd92f60608' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=false and p.provolatile='i' and p.proconfig=array['search_path=""']::text[] and has_function_privilege('authenticated',p.oid,'EXECUTE')=true and has_function_privilege('anon',p.oid,'EXECUTE')=false and has_function_privilege('service_role',p.oid,'EXECUTE')=false) THEN RAISE EXCEPTION 'E1B2_RUNTIME_DEPENDENCY: private.netpro1b_europe_country(text)' USING ERRCODE='55000'; END IF;
IF NOT EXISTS(select 1 from pg_proc p where p.oid=to_regprocedure('private.netpro1b_module_role(text)') and md5(p.prosrc)='38885f6a2f29f379f9aca6467b23733c' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=false and p.provolatile='i' and p.proconfig=array['search_path=""']::text[] and has_function_privilege('authenticated',p.oid,'EXECUTE')=true and has_function_privilege('anon',p.oid,'EXECUTE')=false and has_function_privilege('service_role',p.oid,'EXECUTE')=false) THEN RAISE EXCEPTION 'E1B2_RUNTIME_DEPENDENCY: private.netpro1b_module_role(text)' USING ERRCODE='55000'; END IF;
IF NOT EXISTS(select 1 from pg_proc p where p.oid=to_regprocedure('private.office_write_denied(uuid,text)') and md5(p.prosrc)='b1bd73878784111df6a852ae9b184cc6' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=true and p.provolatile='s' and p.proconfig=array['search_path=""']::text[] and has_function_privilege('authenticated',p.oid,'EXECUTE')=true and has_function_privilege('anon',p.oid,'EXECUTE')=false and has_function_privilege('service_role',p.oid,'EXECUTE')=true) THEN RAISE EXCEPTION 'E1B2_RUNTIME_DEPENDENCY: private.office_write_denied(uuid,text)' USING ERRCODE='55000'; END IF;
IF NOT EXISTS(select 1 from pg_proc p where p.oid=to_regprocedure('private.pa1_3_network_access_allowed_for(uuid)') and md5(p.prosrc)='55a1fb7056ee7f36826fdb9b2fb4ed03' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=true and p.provolatile='s' and p.proconfig=array['search_path=""']::text[] and has_function_privilege('authenticated',p.oid,'EXECUTE')=true and has_function_privilege('anon',p.oid,'EXECUTE')=false and has_function_privilege('service_role',p.oid,'EXECUTE')=true) THEN RAISE EXCEPTION 'E1B2_RUNTIME_DEPENDENCY: private.pa1_3_network_access_allowed_for(uuid)' USING ERRCODE='55000'; END IF;
IF NOT EXISTS(select 1 from pg_proc p where p.oid=to_regprocedure('private.rfqh2_best_network_contact(uuid)') and md5(p.prosrc)='d1f644a79c396f4899cd9b81cd371a32' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=true and p.provolatile='s' and p.proconfig=array['search_path=""']::text[] and has_function_privilege('authenticated',p.oid,'EXECUTE')=false and has_function_privilege('anon',p.oid,'EXECUTE')=false and has_function_privilege('service_role',p.oid,'EXECUTE')=false) THEN RAISE EXCEPTION 'E1B2_RUNTIME_DEPENDENCY: private.rfqh2_best_network_contact(uuid)' USING ERRCODE='55000'; END IF;
IF NOT EXISTS(select 1 from pg_proc p where p.oid=to_regprocedure('private.rfqh3_launch_campaign_impl(uuid,timestamptz,text,jsonb)') and md5(p.prosrc)='3319a96ccd636d3e0000eee3e1096bf8' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=true and p.provolatile='v' and p.proconfig=array['search_path=""']::text[] and has_function_privilege('authenticated',p.oid,'EXECUTE')=true and has_function_privilege('anon',p.oid,'EXECUTE')=false and has_function_privilege('service_role',p.oid,'EXECUTE')=false) THEN RAISE EXCEPTION 'E1B2_RUNTIME_DEPENDENCY: private.rfqh3_launch_campaign_impl(uuid,timestamptz,text,jsonb)' USING ERRCODE='55000'; END IF;
IF NOT EXISTS(select 1 from pg_proc p where p.oid=to_regprocedure('private.rfqh3_log_event(uuid,uuid,uuid,uuid,text,jsonb,uuid)') and md5(p.prosrc)='287ce33850138bb94a49f5145849f215' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=true and p.provolatile='v' and p.proconfig=array['search_path=""']::text[] and has_function_privilege('authenticated',p.oid,'EXECUTE')=false and has_function_privilege('anon',p.oid,'EXECUTE')=false and has_function_privilege('service_role',p.oid,'EXECUTE')=false) THEN RAISE EXCEPTION 'E1B2_RUNTIME_DEPENDENCY: private.rfqh3_log_event(uuid,uuid,uuid,uuid,text,jsonb,uuid)' USING ERRCODE='55000'; END IF;
IF NOT EXISTS(select 1 from pg_proc p where p.oid=to_regprocedure('private.rfqh3_mark_dispatch_result_impl(uuid,boolean,text,text)') and md5(p.prosrc)='cfd0bfb98e5b4a29434aed279d57873e' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=true and p.provolatile='v' and p.proconfig=array['search_path=""']::text[] and has_function_privilege('authenticated',p.oid,'EXECUTE')=true and has_function_privilege('anon',p.oid,'EXECUTE')=false and has_function_privilege('service_role',p.oid,'EXECUTE')=false) THEN RAISE EXCEPTION 'E1B2_RUNTIME_DEPENDENCY: private.rfqh3_mark_dispatch_result_impl(uuid,boolean,text,text)' USING ERRCODE='55000'; END IF;
IF NOT EXISTS(select 1 from pg_proc p where p.oid=to_regprocedure('public.lr5_account_lifecycle_state()') and md5(p.prosrc)='c532788949af08c2dc32a42a4bb3f609' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=false and p.provolatile='s' and p.proconfig=array['search_path=""']::text[] and has_function_privilege('authenticated',p.oid,'EXECUTE')=true and has_function_privilege('anon',p.oid,'EXECUTE')=false and has_function_privilege('service_role',p.oid,'EXECUTE')=true) THEN RAISE EXCEPTION 'E1B2_RUNTIME_DEPENDENCY: public.lr5_account_lifecycle_state()' USING ERRCODE='55000'; END IF;
IF NOT EXISTS(select 1 from pg_proc p where p.oid=to_regprocedure('public.lr5_current_legal_acceptance_state()') and md5(p.prosrc)='ddc188b0d8efce1a0e4545e628c5599c' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=false and p.provolatile='s' and p.proconfig=array['search_path=""']::text[] and has_function_privilege('authenticated',p.oid,'EXECUTE')=true and has_function_privilege('anon',p.oid,'EXECUTE')=false and has_function_privilege('service_role',p.oid,'EXECUTE')=true) THEN RAISE EXCEPTION 'E1B2_RUNTIME_DEPENDENCY: public.lr5_current_legal_acceptance_state()' USING ERRCODE='55000'; END IF;
END $b2_private_gate$;
create function private.super_ai1_e1b2_owner_scope_at(p_rfq_id uuid,p_delivery boolean)
returns uuid language plpgsql stable security invoker set search_path=''
as $$
declare v_user uuid := (select auth.uid()); v_org uuid;
begin
  if v_user is null or coalesce((select auth.jwt()->>'is_anonymous'),'false') <> 'false' then return null; end if;
  select r.organization_id into v_org
  from public.buyer_rfq_campaigns r
  join public.organizations o on o.id=r.organization_id
  join public.organization_memberships m on m.organization_id=r.organization_id
  where r.id=p_rfq_id and r.owner_user_id=v_user
    and ((p_delivery is false and r.status in ('draft','ready') and r.marketplace_request_id is null)
      or (p_delivery is true and r.status in ('launched','collecting') and (r.due_at is null or r.due_at>now())))
    and m.user_id=v_user and m.status='active' and m.role in ('admin','member')
    and o.onboarding_status='completed'
    and not private.office_write_denied(r.organization_id,'purchasing');
  if not found or v_org is null then return null; end if;
  if (public.lr5_account_lifecycle_state()->>'access_suspended') is distinct from 'false'
     or (public.lr5_current_legal_acceptance_state()->>'accepted') is distinct from 'true'
  then return null; end if;
  return v_org;
end;
$$;
revoke all on function private.super_ai1_e1b2_owner_scope_at(uuid,boolean) from public,anon,authenticated,service_role;
create function private.super_ai1_e1b2_owner_scope(p_rfq_id uuid) returns uuid language sql stable security invoker set search_path='' as $$ select private.super_ai1_e1b2_owner_scope_at(p_rfq_id,false); $$;
revoke all on function private.super_ai1_e1b2_owner_scope(uuid) from public,anon,authenticated,service_role;
create function private.super_ai1_e1b2_producer_eligible_at(
  p_rfq_id uuid, p_company_id uuid, p_expected_contact_id uuid, p_expected_email text,p_delivery boolean
)
returns boolean language plpgsql stable security invoker set search_path=''
as $$
declare
  v_org uuid;
  v_country text;
  v_contact uuid;
  v_email text;
begin
  if p_rfq_id is null or p_company_id is null or (p_expected_contact_id is null) <> (p_expected_email is null) then return false; end if;
  v_org:=private.super_ai1_e1b2_owner_scope_at(p_rfq_id,p_delivery);
  if v_org is null or exists(select 1 from public.buyer_rfq_campaigns r where r.id=p_rfq_id and r.marketplace_request_id is not null) then return false; end if;

  -- First release slice: producer only; never infer country or role from input.
  select c.country_code into v_country
  from public.network_companies c
  where c.id=p_company_id and c.publication_status='published' and c.archived_at is null
    and exists (
      select 1 from public.network_company_role_assignments a
      join public.network_company_roles r on r.id=a.role_id
      where a.company_id=c.id and r.status='active'
        and r.canonical_key=private.netpro1b_module_role('producers')
    )
    and not exists (
      select 1 from public.organization_network_company_links l
      where l.network_company_id=c.id and l.link_status='active'
    );
  if not found or v_country is null
     or not private.netpro1b_europe_country(v_country)
     or not coalesce(private.netpro1b_allowed_for(v_org,'producers',v_country),false)
  then return false; end if;

  -- Existing privacy-reviewed resolver, narrowed to a verified company channel.
  -- If the canonical choice is unusable, fail closed; do not fall back to caller email.
  select b.network_contact_id,b.email into v_contact,v_email
  from private.rfqh2_best_network_contact(p_company_id) b
  join public.network_contacts c on c.id=b.network_contact_id and c.company_id=p_company_id
  where c.privacy_classification='company_channel'
    and c.verification_status='verified'
    and c.privacy_reviewed_at is not null and c.privacy_reviewed_by is not null
    and b.email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
    and not exists (
      select 1 from public.buyer_rfq_email_suppressions s where s.email_normalized=b.email
    );
  if not found or v_contact is null or v_email is null then return false; end if;
  if p_expected_contact_id is not null then
    -- Exact current recipient identity/address, for add and pre-dispatch checks.
    return v_contact=p_expected_contact_id and v_email=p_expected_email;
  end if;
  return true;
end;
$$;
revoke all on function private.super_ai1_e1b2_producer_eligible_at(uuid,uuid,uuid,text,boolean) from public,anon,authenticated,service_role;
create function private.super_ai1_e1b2_producer_eligible(p_rfq_id uuid,p_company_id uuid,p_expected_contact_id uuid default null,p_expected_email text default null) returns boolean language sql stable security invoker set search_path='' as $$ select private.super_ai1_e1b2_producer_eligible_at(p_rfq_id,p_company_id,p_expected_contact_id,p_expected_email,false); $$;
revoke all on function private.super_ai1_e1b2_producer_eligible(uuid,uuid,uuid,text) from public,anon,authenticated,service_role;
create function private.super_ai1_e1b2_delivery_allowed(p_dispatch_id uuid,p_email text default null)
returns boolean language plpgsql stable security invoker set search_path=''
as $$
declare d public.buyer_rfq_dispatches%rowtype; s public.buyer_rfq_suppliers%rowtype; v_org uuid;
begin
  select * into d from public.buyer_rfq_dispatches where id=p_dispatch_id and owner_user_id=(select auth.uid());
  if not found then return false; end if;
  v_org:=private.super_ai1_e1b2_owner_scope_at(d.rfq_id,true);
  if v_org is null or d.organization_id is distinct from v_org then return false; end if;
  select * into s from public.buyer_rfq_suppliers where id=d.supplier_id and rfq_id=d.rfq_id and owner_user_id=d.owner_user_id;
  if not found or s.supplier_email_normalized is null or s.supplier_email_normalized !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
    or (p_email is not null and s.supplier_email_normalized is distinct from p_email)
    or exists(select 1 from public.buyer_rfq_email_suppressions x where x.email_normalized=s.supplier_email_normalized)
  then return false; end if;
  if not coalesce(private.pa1_3_network_access_allowed_for(v_org),false)
    and (s.supplier_network_company_id is not null or s.supplier_network_contact_id is not null
      or s.identity_source in ('network_company','network_contact') or s.identity_key like 'network_company:%')
  then
    return coalesce(s.supplier_network_company_id is not null and s.supplier_network_contact_id is not null
      and s.supplier_organization_id is null and s.supplier_company_id is null and s.supplier_contact_id is null
      and s.delivery_channel='email' and s.identity_source='network_contact'
      and s.identity_key='network_company:'||s.supplier_network_company_id::text
      and private.super_ai1_e1b2_producer_eligible_at(d.rfq_id,s.supplier_network_company_id,s.supplier_network_contact_id,s.supplier_email_normalized,true),false);
  end if;
  return true;
end;
$$;
revoke all on function private.super_ai1_e1b2_delivery_allowed(uuid,text) from public,anon,authenticated,service_role;
create function private.super_ai1_e1b2_delivery_preflight_impl(p_dispatch_id uuid,p_recipient_email text,p_idempotency_key text,p_kind text)
returns boolean language plpgsql stable security definer set search_path=''
as $$
begin
  if p_recipient_email is null or p_idempotency_key is null or p_kind is null
     or not private.super_ai1_e1b2_delivery_allowed(p_dispatch_id,p_recipient_email) then return false; end if;
  if p_kind='invite' then
    return exists(select 1 from public.buyer_rfq_dispatches d join public.buyer_rfq_suppliers s on s.id=d.supplier_id and s.rfq_id=d.rfq_id
      where d.id=p_dispatch_id and d.owner_user_id=(select auth.uid()) and d.status='queued'
        and d.idempotency_key=p_idempotency_key and s.status='queued');
  elsif p_kind='reminder' then
    return exists(select 1 from public.buyer_rfq_dispatches d
      join public.buyer_rfq_suppliers s on s.id=d.supplier_id and s.rfq_id=d.rfq_id
      join public.buyer_rfq_dispatch_messages m on m.dispatch_id=d.id and m.rfq_id=d.rfq_id and m.supplier_id=d.supplier_id and m.owner_user_id=d.owner_user_id
      where d.id=p_dispatch_id and d.owner_user_id=(select auth.uid())
        and d.status in ('sent','delivered','opened','delivery_delayed') and s.status in ('sent','delivered','opened')
        and d.reminder_count<2 and m.message_kind='reminder' and m.status='queued'
        and m.sequence=d.reminder_count+1 and m.idempotency_key=p_idempotency_key);
  end if;
  return false;
end;
$$;
revoke all on function private.super_ai1_e1b2_delivery_preflight_impl(uuid,text,text,text) from public,anon,authenticated,service_role;
create function private.super_ai1_e1b2_claim_delivery(
  p_dispatch_id uuid,p_recipient_email text,p_idempotency_key text,
  p_kind text,p_payload_sha256 text
)
returns boolean language plpgsql volatile security invoker set search_path=''
as $$
declare
  d public.buyer_rfq_dispatches%rowtype;
  v_sequence integer;
  v_expected_key text;
  v_claimed uuid;
begin
  if (select auth.uid()) is null
     or p_dispatch_id is null or p_recipient_email is null
     or p_idempotency_key is null or p_kind is null
     or p_kind not in ('invite','reminder')
     or p_payload_sha256 is null or p_payload_sha256 !~ '^[0-9a-f]{64}$'
     or char_length(p_idempotency_key)>200 or char_length(p_recipient_email)>320
  then return false; end if;
  -- Same row lock as existing retry/reminder preparation. Check live scope
  -- AFTER acquiring the lock, not on a cached UI result.
  select * into d from public.buyer_rfq_dispatches
    where id=p_dispatch_id and owner_user_id=(select auth.uid()) for update;
  if not found then return false; end if;
  if not private.super_ai1_e1b2_delivery_preflight_impl(
    p_dispatch_id,p_recipient_email,p_idempotency_key,p_kind
  ) then return false; end if;
  v_sequence:=case when p_kind='invite' then d.attempt_count+1 else d.reminder_count+1 end;
  v_expected_key:='rfqh3-'||d.id::text||'-'||p_kind||'-v'||v_sequence::text;
  if v_expected_key is distinct from p_idempotency_key then return false; end if;
  insert into private.super_ai1_e1b2_delivery_claims(
    dispatch_id,rfq_id,supplier_id,owner_user_id,organization_id,message_kind,
    sequence,idempotency_key,recipient_sha256,payload_sha256
  ) values (
    d.id,d.rfq_id,d.supplier_id,d.owner_user_id,d.organization_id,p_kind,
    v_sequence,v_expected_key,encode(sha256(convert_to(p_recipient_email,'UTF8')),'hex'),p_payload_sha256
  ) on conflict do nothing returning dispatch_id into v_claimed;
  return v_claimed is not null;
end;
$$;
revoke all on function private.super_ai1_e1b2_claim_delivery(uuid,text,text,text,text) from public,anon,authenticated,service_role;
create function private.super_ai1_e1b2_assert_unresolved_hold(p_dispatch_id uuid)
returns void language plpgsql stable security invoker set search_path=''
as $$
begin
  if exists(select 1 from private.super_ai1_e1b2_delivery_claims c where c.dispatch_id=p_dispatch_id)
  then raise exception 'RFQ delivery outcome requires reconciliation' using errcode='55000'; end if;
end;
$$;
revoke all on function private.super_ai1_e1b2_assert_unresolved_hold(uuid) from public,anon,authenticated,service_role;
create function private.super_ai1_e1b2_launch_confirmed_core(
  p_rfq_id uuid,p_due_at timestamptz,p_buyer_message text,p_dispatches jsonb
)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  v_user_id uuid := (select auth.uid());
  v_rfq public.buyer_rfq_campaigns%rowtype;
  v_supplier_count integer;
  v_dispatch_count integer;
  v_hourly_launch_count integer;
  v_daily_dispatch_count integer;
  v_row jsonb;
begin
  if v_user_id is null then raise exception 'Authenticated user required' using errcode='42501'; end if;

  select * into v_rfq
  from public.buyer_rfq_campaigns r
  where r.id=p_rfq_id and r.owner_user_id=v_user_id
  for update;

  if not found then raise exception 'RFQ not found or not owned by caller' using errcode='42501'; end if;
  if v_rfq.status not in ('draft','ready') then raise exception 'RFQ has already been launched'; end if;
  if p_due_at is not null and p_due_at<=now() then raise exception 'RFQ due date must be in the future'; end if;
  if p_buyer_message is not null and char_length(p_buyer_message)>4000 then raise exception 'RFQ message too long'; end if;
  if jsonb_typeof(p_dispatches)<>'array' then raise exception 'Dispatches must be an array'; end if;

  -- Revalidate stored contact/address before any queue or campaign write.
  if not coalesce(private.pa1_3_network_access_allowed_for(v_rfq.organization_id),false)
    and exists(select 1 from public.buyer_rfq_suppliers s where s.rfq_id=p_rfq_id and (s.supplier_network_company_id is not null or s.supplier_network_contact_id is not null or s.identity_source in ('network_company','network_contact') or s.identity_key like 'network_company:%')
      and not coalesce((s.supplier_network_company_id is not null and s.supplier_network_contact_id is not null and s.supplier_email_normalized is not null and s.supplier_organization_id is null and s.supplier_company_id is null and s.supplier_contact_id is null and s.delivery_channel='email' and s.identity_source='network_contact' and s.identity_key='network_company:'||s.supplier_network_company_id::text and private.super_ai1_e1b2_producer_eligible(p_rfq_id,s.supplier_network_company_id,s.supplier_network_contact_id,s.supplier_email_normalized)),false))
  then raise exception 'Scoped Network recipient is no longer eligible' using errcode='42501'; end if;

  select count(*)::integer into v_supplier_count
  from public.buyer_rfq_suppliers s where s.rfq_id=p_rfq_id;
  v_dispatch_count:=jsonb_array_length(p_dispatches);

  if v_supplier_count<1 then raise exception 'Add at least one supplier before launch'; end if;
  if v_supplier_count>100 or v_dispatch_count<>v_supplier_count then raise exception 'Dispatch set must match all RFQ suppliers'; end if;

  if exists (
    select 1 from public.buyer_rfq_suppliers s
    where s.rfq_id=p_rfq_id
      and (s.status<>'draft' or s.supplier_email_normalized is null)
  ) then
    raise exception 'Every supplier must be draft and have a usable email before launch';
  end if;

  if exists (
    select 1 from public.buyer_rfq_suppliers s
    join public.buyer_rfq_email_suppressions x on x.email_normalized=s.supplier_email_normalized
    where s.rfq_id=p_rfq_id
  ) then raise exception 'One or more supplier emails are suppressed'; end if;

  if (
    select count(distinct (item->>'supplier_id')) from jsonb_array_elements(p_dispatches) item
  )<>v_supplier_count then raise exception 'Dispatch supplier IDs must be unique'; end if;

  if exists (
    select 1 from jsonb_array_elements(p_dispatches) item
    left join public.buyer_rfq_suppliers s
      on s.id=(item->>'supplier_id')::uuid and s.rfq_id=p_rfq_id
    where s.id is null
  ) then raise exception 'Dispatch supplier does not belong to RFQ'; end if;

  select count(*)::integer into v_hourly_launch_count
  from public.buyer_rfq_campaigns r
  where r.owner_user_id=v_user_id and r.launched_at>=now()-interval '1 hour';
  if v_hourly_launch_count>=10 then raise exception 'Hourly RFQ launch limit reached'; end if;

  select count(*)::integer into v_daily_dispatch_count
  from public.buyer_rfq_dispatches d
  where d.owner_user_id=v_user_id and d.created_at>=now()-interval '24 hours';
  if v_daily_dispatch_count+v_dispatch_count>250 then raise exception 'Daily supplier invite limit reached'; end if;

  for v_row in select value from jsonb_array_elements(p_dispatches)
  loop
    if nullif(v_row->>'token_hash','') is null or nullif(v_row->>'idempotency_key','') is null
      then raise exception 'Dispatch security fields are required';
    end if;

    insert into public.buyer_rfq_dispatches(
      id,rfq_id,supplier_id,owner_user_id,organization_id,token_hash,idempotency_key,status
    ) values (
      (v_row->>'dispatch_id')::uuid,p_rfq_id,(v_row->>'supplier_id')::uuid,
      v_user_id,v_rfq.organization_id,v_row->>'token_hash',v_row->>'idempotency_key','queued'
    );
  end loop;

  update public.buyer_rfq_campaigns
  set status='launched',due_at=p_due_at,
      buyer_message=nullif(btrim(coalesce(p_buyer_message,'')),''),
      launched_at=now(),updated_at=now()
  where id=p_rfq_id;

  update public.buyer_rfq_suppliers
  set status='queued',queued_at=now(),updated_at=now()
  where rfq_id=p_rfq_id;

  perform private.rfqh3_log_event(
    p_rfq_id,null,v_user_id,v_rfq.organization_id,'campaign_launched',
    jsonb_build_object('supplier_count',v_supplier_count,'due_at',p_due_at),v_user_id
  );

  return jsonb_build_object('rfq_id',p_rfq_id,'supplier_count',v_supplier_count,'status','launched');
end;
$$;
revoke all on function private.super_ai1_e1b2_launch_confirmed_core(uuid,timestamptz,text,jsonb) from public,anon,authenticated,service_role;
create function private.super_ai1_e1b2_mark_confirmed_core(
  p_dispatch_id uuid,
  p_success boolean,
  p_provider_message_id text default null,
  p_error text default null
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_dispatch public.buyer_rfq_dispatches%rowtype;
  v_sequence integer;
begin
  if v_user_id is null then
    raise exception 'Authenticated user required' using errcode='42501';
  end if;

  select *
  into v_dispatch
  from public.buyer_rfq_dispatches d
  where d.id=p_dispatch_id
    and d.owner_user_id=v_user_id
  for update;

  if not found then
    raise exception 'Dispatch not found or not owned by caller' using errcode='42501';
  end if;

  v_sequence := v_dispatch.attempt_count + 1;

  if p_success then
    if nullif(btrim(coalesce(p_provider_message_id,'')),'') is null then
      raise exception 'Provider message ID required on successful send';
    end if;

    insert into public.buyer_rfq_dispatch_messages(
      dispatch_id,rfq_id,supplier_id,owner_user_id,message_kind,sequence,
      idempotency_key,provider_message_id,status,sent_at
    ) values (
      v_dispatch.id,v_dispatch.rfq_id,v_dispatch.supplier_id,v_dispatch.owner_user_id,
      'invite',v_sequence,v_dispatch.idempotency_key,p_provider_message_id,'sent',now()
    )
    on conflict (idempotency_key) do update
    set provider_message_id=excluded.provider_message_id,
        status='sent',
        sent_at=coalesce(public.buyer_rfq_dispatch_messages.sent_at,now()),
        last_error=null,
        updated_at=now();

    update public.buyer_rfq_dispatches
    set status='sent',
        provider_message_id=p_provider_message_id,
        attempt_count=attempt_count+1,
        last_attempt_at=now(),
        sent_at=coalesce(sent_at,now()),
        last_error=null,
        updated_at=now()
    where id=p_dispatch_id;

    update public.buyer_rfq_suppliers
    set status='sent',
        provider_message_id=p_provider_message_id,
        sent_at=coalesce(sent_at,now()),
        last_error=null,
        updated_at=now()
    where id=v_dispatch.supplier_id;

    update public.buyer_rfq_campaigns
    set status='collecting',
        updated_at=now()
    where id=v_dispatch.rfq_id
      and status='launched';

    perform private.rfqh3_log_event(
      v_dispatch.rfq_id,v_dispatch.supplier_id,v_dispatch.owner_user_id,
      v_dispatch.organization_id,'email_sent',
      jsonb_build_object(
        'dispatch_id',v_dispatch.id,
        'provider_message_id',p_provider_message_id,
        'attempt',v_sequence
      ),
      v_user_id
    );
  else
    insert into public.buyer_rfq_dispatch_messages(
      dispatch_id,rfq_id,supplier_id,owner_user_id,message_kind,sequence,
      idempotency_key,status,last_error
    ) values (
      v_dispatch.id,v_dispatch.rfq_id,v_dispatch.supplier_id,v_dispatch.owner_user_id,
      'invite',v_sequence,v_dispatch.idempotency_key,'failed',
      left(coalesce(p_error,'Provider email error'),2000)
    )
    on conflict (idempotency_key) do update
    set status='failed',
        last_error=excluded.last_error,
        updated_at=now();

    update public.buyer_rfq_dispatches
    set status='failed',
        attempt_count=attempt_count+1,
        last_attempt_at=now(),
        last_error=left(coalesce(p_error,'Provider email error'),2000),
        updated_at=now()
    where id=p_dispatch_id;

    update public.buyer_rfq_suppliers
    set status='failed',
        last_error=left(coalesce(p_error,'Provider email error'),2000),
        updated_at=now()
    where id=v_dispatch.supplier_id;

    perform private.rfqh3_log_event(
      v_dispatch.rfq_id,v_dispatch.supplier_id,v_dispatch.owner_user_id,
      v_dispatch.organization_id,'dispatch_failed',
      jsonb_build_object(
        'dispatch_id',v_dispatch.id,
        'error',left(coalesce(p_error,'Provider email error'),500),
        'attempt',v_sequence
      ),
      v_user_id
    );
  end if;

  return jsonb_build_object(
    'dispatch_id',p_dispatch_id,
    'status',case when p_success then 'sent' else 'failed' end
  );
end;
$$;
revoke all on function private.super_ai1_e1b2_mark_confirmed_core(uuid,boolean,text,text) from public,anon,authenticated,service_role;
create function private.super_ai1_e1b2_hash(p_value text)
returns text language sql immutable strict security invoker set search_path=''
as $$ select pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p_value,'UTF8')),'hex'); $$;
revoke all on function private.super_ai1_e1b2_hash(text) from public,anon,authenticated,service_role;
create function private.super_ai1_e1b2_session()
returns uuid language plpgsql volatile security invoker set search_path='' as $$
declare raw text:=auth.jwt()->>'session_id'; sid uuid;
begin
  if auth.uid() is null or coalesce(auth.jwt()->>'is_anonymous','false')<>'false'
    or raw is null or raw !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
  then raise exception 'E1B2_SESSION' using errcode='42501'; end if;
  sid:=raw::uuid;
  perform 1 from auth.sessions s where s.id=sid and s.user_id=auth.uid()
    and (s.not_after is null or s.not_after>clock_timestamp()) for share nowait;
  if not found then raise exception 'E1B2_SESSION' using errcode='42501'; end if;
  return sid;
end;
$$;
revoke all on function private.super_ai1_e1b2_session() from public,anon,authenticated,service_role;
create function private.super_ai1_e1b2_material(p_rfq uuid,p_delivery boolean)
returns text language plpgsql volatile security invoker
set search_path='' set timezone='UTC' set lock_timeout='1500ms' as $$
declare c public.buyer_rfq_campaigns%rowtype;
  b public.buyer_distintas%rowtype; o text; s jsonb; l jsonb; org uuid;
begin
  perform private.super_ai1_e1b2_session();
  select * into c from public.buyer_rfq_campaigns where id=p_rfq and owner_user_id=auth.uid() for update nowait;
  if not found then raise exception 'E1B2_SCOPE' using errcode='42501'; end if;
  org:=private.super_ai1_e1b2_owner_scope_at(p_rfq,p_delivery);
  if org is null or org is distinct from c.organization_id or c.marketplace_request_id is not null
  then raise exception 'E1B2_SCOPE' using errcode='42501'; end if;
  perform 1 from public.organization_memberships m where m.organization_id=org
    and m.user_id=auth.uid() and m.status='active' and m.role in ('admin','member') for share nowait;
  if not found then raise exception 'E1B2_SCOPE' using errcode='42501'; end if;
  select name into o from public.organizations where id=org for share nowait;
  select * into b from public.buyer_distintas where id=c.source_distinta_id
    and organization_id=org and owner_user_id=auth.uid() for update nowait;
  if not found then raise exception 'E1B2_SOURCE' using errcode='42501'; end if;
  perform 1 from public.buyer_distinta_lines where distinta_id=b.id order by id for share nowait;
  perform 1 from public.buyer_rfq_suppliers where rfq_id=p_rfq order by id for update nowait;
  select jsonb_agg(to_jsonb(x) order by x.id) into l from public.buyer_distinta_lines x where x.distinta_id=b.id;
  select jsonb_agg(jsonb_build_object('id',x.id,'name',x.supplier_name,'email',x.supplier_email_normalized,
    'company',x.supplier_network_company_id,'contact',x.supplier_network_contact_id,
    'source',x.identity_source,'key',x.identity_key,'channel',x.delivery_channel) order by x.id) into s
    from public.buyer_rfq_suppliers x where x.rfq_id=p_rfq;
  if l is null or jsonb_array_length(l) not between 1 and 200 or s is null or jsonb_array_length(s) not between 1 and 100
  then raise exception 'E1B2_MATERIAL_BOUNDS' using errcode='22023'; end if;
  if exists(select 1 from public.buyer_rfq_suppliers x where x.rfq_id=p_rfq and
    not coalesce(x.owner_user_id=auth.uid() and x.identity_source='network_contact'
      and x.supplier_network_company_id is not null and x.supplier_network_contact_id is not null
      and x.supplier_organization_id is null and x.supplier_company_id is null and x.supplier_contact_id is null
      and x.delivery_channel='email' and x.identity_key='network_company:'||x.supplier_network_company_id::text
      and x.supplier_email=x.supplier_email_normalized
      and private.super_ai1_e1b2_producer_eligible_at(p_rfq,x.supplier_network_company_id,
        x.supplier_network_contact_id,x.supplier_email_normalized,p_delivery),false))
  then raise exception 'E1B2_RECIPIENT' using errcode='42501'; end if;
  return private.super_ai1_e1b2_hash(jsonb_build_array('e1b2-material-v1',p_rfq,org,o,c.title,to_jsonb(b),l,s)::text);
end;
$$;
revoke all on function private.super_ai1_e1b2_material(uuid,boolean) from public,anon,authenticated,service_role;
create function private.super_ai1_e1b2_prepare_confirmation(
  p_rfq uuid,p_due timestamptz,p_message text,p_plan jsonb
) returns jsonb language plpgsql volatile security invoker
set search_path='' set timezone='UTC' set lock_timeout='1500ms' as $$
declare material text; op uuid; rev text; sid uuid; org uuid; expiry timestamptz;
  plan jsonb; item jsonb; msg text:=nullif(btrim(coalesce(p_message,'')),'');
  su public.buyer_rfq_suppliers%rowtype;
begin
  sid:=private.super_ai1_e1b2_session();
  material:=private.super_ai1_e1b2_material(p_rfq,false);
  org:=private.super_ai1_e1b2_owner_scope(p_rfq);
  if p_due is not null and p_due<=clock_timestamp() or char_length(coalesce(msg,''))>4000
    or jsonb_typeof(p_plan) is distinct from 'array' or jsonb_array_length(p_plan) not between 1 and 100
  then raise exception 'E1B2_PLAN' using errcode='22023'; end if;
  for item in select value from jsonb_array_elements(p_plan) loop
    if jsonb_typeof(item) is distinct from 'object' then raise exception 'E1B2_PLAN' using errcode='22023'; end if;
    if not(item ?& array['dispatch_id','supplier_id','token_hash','idempotency_key','recipient_sha256','payload_sha256'])
      or (select count(*) from jsonb_object_keys(item))<>6
      or exists(select 1 from unnest(array['dispatch_id','supplier_id']) as k
        where jsonb_typeof(item->k) is distinct from 'string' or (item->>k) !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$')
      or exists(select 1 from unnest(array['token_hash','recipient_sha256','payload_sha256']) as k
        where jsonb_typeof(item->k) is distinct from 'string' or (item->>k) !~ '^[0-9a-f]{64}$')
      or (item->>'idempotency_key') is distinct from ('rfqh3-'||(item->>'dispatch_id')||'-invite-v1')
    then raise exception 'E1B2_PLAN' using errcode='22023'; end if;
    select * into su from public.buyer_rfq_suppliers where id=(item->>'supplier_id')::uuid and rfq_id=p_rfq and status='draft';
    if not found or private.super_ai1_e1b2_hash(su.supplier_email_normalized) is distinct from item->>'recipient_sha256'
    then raise exception 'E1B2_PLAN_RECIPIENT' using errcode='42501'; end if;
  end loop;
  if (select count(distinct value->>'supplier_id') from jsonb_array_elements(p_plan))<>jsonb_array_length(p_plan)
    or (select count(distinct value->>'dispatch_id') from jsonb_array_elements(p_plan))<>jsonb_array_length(p_plan)
    or (select count(*) from public.buyer_rfq_suppliers where rfq_id=p_rfq)<>jsonb_array_length(p_plan)
  then raise exception 'E1B2_PLAN_SET' using errcode='22023'; end if;
  select jsonb_agg(value order by value->>'supplier_id') into plan from jsonb_array_elements(p_plan);
  rev:=private.super_ai1_e1b2_hash(jsonb_build_array('e1b2-review-v1',sid,auth.uid(),org,p_rfq,material,p_due,msg,plan)::text);
  expiry:=clock_timestamp()+interval '5 minutes';
  insert into private.super_ai1_e1b2_confirmations(rfq_id,organization_id,actor_id,session_id,
    material_sha256,review_sha256,due_at,buyer_message,plan,expires_at)
  values(p_rfq,org,auth.uid(),sid,material,rev,p_due,msg,plan,expiry) returning operation_id into op;
  return jsonb_build_object('operation_id',op,'review_sha256',rev,'expires_at',expiry);
end;
$$;
revoke all on function private.super_ai1_e1b2_prepare_confirmation(uuid,timestamptz,text,jsonb) from public,anon,authenticated,service_role;
create function private.super_ai1_e1b2_confirm(p_operation uuid,p_review text)
returns text language plpgsql volatile security invoker set search_path=''
set timezone='UTC' set lock_timeout='1500ms' as $$
declare r private.super_ai1_e1b2_confirmations%rowtype; sid uuid; queued jsonb;
begin
  sid:=private.super_ai1_e1b2_session();
  select * into r from private.super_ai1_e1b2_confirmations where operation_id=p_operation
    and actor_id=auth.uid() and session_id=sid for update nowait;
  if not found or r.review_sha256 is distinct from p_review
  then raise exception 'E1B2_REVIEW' using errcode='42501'; end if;
  if r.confirmed_at is not null then
    if private.super_ai1_e1b2_owner_scope_at(r.rfq_id,true) is distinct from r.organization_id
    then raise exception 'E1B2_SCOPE' using errcode='42501'; end if;
    return 'already_confirmed';
  end if;
  if r.expires_at<=clock_timestamp() then raise exception 'E1B2_EXPIRED' using errcode='42501'; end if;
  if private.super_ai1_e1b2_material(r.rfq_id,false) is distinct from r.material_sha256
  then raise exception 'E1B2_STALE' using errcode='40001'; end if;
  if r.expires_at<=clock_timestamp() then raise exception 'E1B2_EXPIRED' using errcode='42501'; end if;
  select jsonb_agg(value-'recipient_sha256'-'payload_sha256' order by value->>'supplier_id')
    into queued from jsonb_array_elements(r.plan);
  perform private.super_ai1_e1b2_launch_confirmed_core(r.rfq_id,r.due_at,r.buyer_message,queued);
  update private.super_ai1_e1b2_confirmations set confirmed_at=clock_timestamp() where operation_id=p_operation;
  return 'confirmed_queued';
end;
$$;
revoke all on function private.super_ai1_e1b2_confirm(uuid,text) from public,anon,authenticated,service_role;
create function private.super_ai1_e1b2_confirmed_attempt(
  p_operation uuid,p_dispatch uuid,p_recipient text,p_key text,p_payload text
) returns boolean language plpgsql volatile security invoker set search_path=''
set timezone='UTC' set lock_timeout='1500ms' as $$
declare r private.super_ai1_e1b2_confirmations%rowtype; sid uuid; d public.buyer_rfq_dispatches%rowtype;
begin
  sid:=private.super_ai1_e1b2_session();
  select * into r from private.super_ai1_e1b2_confirmations where operation_id=p_operation
    and actor_id=auth.uid() and session_id=sid and confirmed_at is not null and expires_at>clock_timestamp() for update nowait;
  if not found then return false; end if;
  select * into d from public.buyer_rfq_dispatches where id=p_dispatch and rfq_id=r.rfq_id
    and owner_user_id=r.actor_id and organization_id=r.organization_id for update nowait;
  if not found or d.attempt_count<>0 or d.idempotency_key is distinct from p_key then return false; end if;
  if not exists(select 1 from jsonb_array_elements(r.plan) x where x->>'dispatch_id'=p_dispatch::text
    and x->>'supplier_id'=d.supplier_id::text and x->>'token_hash'=d.token_hash
    and x->>'idempotency_key'=p_key and x->>'payload_sha256'=p_payload
    and x->>'recipient_sha256'=private.super_ai1_e1b2_hash(p_recipient)) then return false; end if;
  if private.super_ai1_e1b2_material(r.rfq_id,true) is distinct from r.material_sha256
    or not exists(select 1 from public.buyer_rfq_campaigns c where c.id=r.rfq_id
      and c.due_at is not distinct from r.due_at and c.buyer_message is not distinct from r.buyer_message)
    or r.expires_at<=clock_timestamp() then return false; end if;
  return private.super_ai1_e1b2_delivery_preflight_impl(p_dispatch,p_recipient,p_key,'invite');
end;
$$;
revoke all on function private.super_ai1_e1b2_confirmed_attempt(uuid,uuid,text,text,text) from public,anon,authenticated,service_role;
create function private.super_ai1_e1b2_reserve_confirmed(
  p_operation uuid,p_dispatch uuid,p_recipient text,p_key text,p_payload text
) returns boolean language plpgsql volatile security invoker set search_path='' as $$
begin
  if not private.super_ai1_e1b2_confirmed_attempt(p_operation,p_dispatch,p_recipient,p_key,p_payload) then return false; end if;
  if not private.super_ai1_e1b2_claim_delivery(p_dispatch,p_recipient,p_key,'invite',p_payload) then return false; end if;
  update private.super_ai1_e1b2_delivery_claims set confirmation_id=p_operation
    where dispatch_id=p_dispatch and idempotency_key=p_key and confirmation_id is null;
  if not found then raise exception 'E1B2_CLAIM' using errcode='55000'; end if;
  return true;
end;
$$;
revoke all on function private.super_ai1_e1b2_reserve_confirmed(uuid,uuid,text,text,text) from public,anon,authenticated,service_role;
create function private.super_ai1_e1b2_authorize_post(
  p_operation uuid,p_dispatch uuid,p_recipient text,p_key text,p_payload text
) returns boolean language plpgsql volatile security invoker set search_path='' as $$
begin
  if not private.super_ai1_e1b2_confirmed_attempt(p_operation,p_dispatch,p_recipient,p_key,p_payload) then return false; end if;
  update private.super_ai1_e1b2_delivery_claims set execution_state='post_authorized'
    where dispatch_id=p_dispatch and confirmation_id=p_operation and idempotency_key=p_key
      and payload_sha256=p_payload and execution_state='reserved';
  return found;
end;
$$;
revoke all on function private.super_ai1_e1b2_authorize_post(uuid,uuid,text,text,text) from public,anon,authenticated,service_role;
create function private.super_ai1_e1b2_record_result(
  p_operation uuid,p_dispatch uuid,p_key text,p_payload text,p_event uuid,p_outcome text,p_provider uuid
) returns text language plpgsql volatile security invoker set search_path='' set lock_timeout='1500ms' as $$
declare r private.super_ai1_e1b2_confirmations%rowtype; c private.super_ai1_e1b2_delivery_claims%rowtype;
  old private.super_ai1_e1b2_result_receipts%rowtype; sid uuid;
begin
  sid:=private.super_ai1_e1b2_session();
  if p_event is null or p_outcome is null or p_outcome not in ('accepted','uncertain')
    or (p_outcome='accepted')<>(p_provider is not null)
  then raise exception 'E1B2_RESULT' using errcode='22023'; end if;
  select * into r from private.super_ai1_e1b2_confirmations where operation_id=p_operation
    and actor_id=auth.uid() and session_id=sid and confirmed_at is not null for update nowait;
  if not found then raise exception 'E1B2_RESULT_SCOPE' using errcode='42501'; end if;
  -- Evidence of an already authorized attempt may be recorded after PRO
  -- revocation, but never authorizes another POST. Keep the same live session.
  perform 1 from public.buyer_rfq_dispatches where id=p_dispatch and rfq_id=r.rfq_id
    and owner_user_id=r.actor_id and organization_id=r.organization_id for update nowait;
  if not found then raise exception 'E1B2_RESULT_SCOPE' using errcode='42501'; end if;
  select * into c from private.super_ai1_e1b2_delivery_claims where dispatch_id=p_dispatch
    and confirmation_id=p_operation and idempotency_key=p_key and payload_sha256=p_payload for update nowait;
  if not found or c.execution_state='reserved'
  then raise exception 'E1B2_RESULT_ATTEMPT' using errcode='42501'; end if;
  select * into old from private.super_ai1_e1b2_result_receipts where event_id=p_event;
  if found then
    if old.attempt_key=p_key and old.payload_sha256=p_payload and old.outcome=p_outcome and old.provider_id is not distinct from p_provider
    then return 'duplicate'; end if;
    raise exception 'E1B2_RESULT_EVENT_CONFLICT' using errcode='22023';
  end if;
  -- Preserve matched contradictory observations too; quarantine is sticky.
  if c.execution_state='conflict' then
    insert into private.super_ai1_e1b2_result_receipts(event_id,attempt_key,payload_sha256,outcome,provider_id)
      values(p_event,p_key,p_payload,p_outcome,p_provider);
    return 'conflict';
  end if;
  if p_outcome='accepted' and c.provider_id is not null and c.provider_id<>p_provider then
    insert into private.super_ai1_e1b2_result_receipts(event_id,attempt_key,payload_sha256,outcome,provider_id)
      values(p_event,p_key,p_payload,p_outcome,p_provider);
    update private.super_ai1_e1b2_delivery_claims set execution_state='conflict' where idempotency_key=p_key;
    return 'conflict';
  end if;
  if p_provider is not null and exists(select 1 from private.super_ai1_e1b2_delivery_claims x
      where x.provider_id=p_provider and x.idempotency_key<>p_key)
  then
    insert into private.super_ai1_e1b2_result_receipts(event_id,attempt_key,payload_sha256,outcome,provider_id)
      values(p_event,p_key,p_payload,p_outcome,p_provider);
    update private.super_ai1_e1b2_delivery_claims set execution_state='conflict' where idempotency_key=p_key;
    return 'conflict';
  end if;
  if p_outcome='accepted' and c.execution_state in ('post_authorized','uncertain') then
    -- Never overwrite a concurrent legacy state or consume the attempt twice.
    if not exists(select 1 from public.buyer_rfq_dispatches d where d.id=p_dispatch
      and d.status='queued' and d.attempt_count=0 and d.idempotency_key=p_key and d.provider_message_id is null)
    then
      update private.super_ai1_e1b2_delivery_claims set execution_state='conflict' where idempotency_key=p_key;
      return 'conflict';
    end if;
    perform private.super_ai1_e1b2_mark_confirmed_core(p_dispatch,true,p_provider::text,null);
    update private.super_ai1_e1b2_delivery_claims set execution_state='accepted',provider_id=p_provider where idempotency_key=p_key;
  elsif p_outcome='uncertain' and c.execution_state='post_authorized' then
    update private.super_ai1_e1b2_delivery_claims set execution_state='uncertain' where idempotency_key=p_key;
  end if;
  insert into private.super_ai1_e1b2_result_receipts(event_id,attempt_key,payload_sha256,outcome,provider_id)
    values(p_event,p_key,p_payload,p_outcome,p_provider);
  return (select execution_state from private.super_ai1_e1b2_delivery_claims where idempotency_key=p_key);
end;
$$;
revoke all on function private.super_ai1_e1b2_record_result(uuid,uuid,text,text,uuid,text,uuid) from public,anon,authenticated,service_role;
create function private.super_ai1_e1b2_mark_verified_core(p_dispatch_id uuid,p_owner_user_id uuid,p_provider_message_id text)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_user_id uuid := p_owner_user_id;
  v_dispatch public.buyer_rfq_dispatches%rowtype;
  v_sequence integer;
begin
  if v_user_id is null then
    raise exception 'Stored owner required' using errcode='42501';
  end if;

  select *
  into v_dispatch
  from public.buyer_rfq_dispatches d
  where d.id=p_dispatch_id
    and d.owner_user_id=v_user_id
  for update;

  if not found then
    raise exception 'Dispatch not found or not owned by caller' using errcode='42501';
  end if;

  if v_dispatch.status<>'queued' or v_dispatch.attempt_count<>0 or v_dispatch.provider_message_id is not null then raise exception 'E1B2_VERIFIED_STATE' using errcode='55000'; end if;
  v_sequence := v_dispatch.attempt_count + 1;

    if nullif(btrim(coalesce(p_provider_message_id,'')),'') is null then
      raise exception 'Provider message ID required on successful send';
    end if;

    insert into public.buyer_rfq_dispatch_messages(
      dispatch_id,rfq_id,supplier_id,owner_user_id,message_kind,sequence,
      idempotency_key,provider_message_id,status,sent_at
    ) values (
      v_dispatch.id,v_dispatch.rfq_id,v_dispatch.supplier_id,v_dispatch.owner_user_id,
      'invite',v_sequence,v_dispatch.idempotency_key,p_provider_message_id,'sent',now()
    )
    on conflict (idempotency_key) do update
    set provider_message_id=excluded.provider_message_id,
        status='sent',
        sent_at=coalesce(public.buyer_rfq_dispatch_messages.sent_at,now()),
        last_error=null,
        updated_at=now();

    update public.buyer_rfq_dispatches
    set status='sent',
        provider_message_id=p_provider_message_id,
        attempt_count=attempt_count+1,
        last_attempt_at=now(),
        sent_at=coalesce(sent_at,now()),
        last_error=null,
        updated_at=now()
    where id=p_dispatch_id;

    update public.buyer_rfq_suppliers
    set status='sent',
        provider_message_id=p_provider_message_id,
        sent_at=coalesce(sent_at,now()),
        last_error=null,
        updated_at=now()
    where id=v_dispatch.supplier_id;

    update public.buyer_rfq_campaigns
    set status='collecting',
        updated_at=now()
    where id=v_dispatch.rfq_id
      and status='launched';

    perform private.rfqh3_log_event(
      v_dispatch.rfq_id,v_dispatch.supplier_id,v_dispatch.owner_user_id,
      v_dispatch.organization_id,'email_sent',
      jsonb_build_object(
        'dispatch_id',v_dispatch.id,
        'provider_message_id',p_provider_message_id,
        'attempt',v_sequence,'source','verified_provider_receipt'
      ),
      null
    );
  return jsonb_build_object(
    'dispatch_id',p_dispatch_id,
    'status','sent'
  );
end;
$$;
revoke all on function private.super_ai1_e1b2_mark_verified_core(uuid,uuid,text) from public,anon,authenticated,service_role;
create function private.super_ai1_e1b2_review_projection(p_rfq uuid)
returns jsonb language plpgsql volatile security invoker set search_path=''
set timezone='UTC' set lock_timeout='1500ms' as $$
declare revision text; out jsonb;
begin
  revision:=private.super_ai1_e1b2_material(p_rfq,false);
  select jsonb_build_object('rfqId',c.id,'materialSha256',revision,
    'title',c.title,'buyerOrganizationName',o.name,
    'recipients',(select jsonb_agg(jsonb_build_object('id',s.id,'name',s.supplier_name,'email',s.supplier_email_normalized) order by s.id)
      from public.buyer_rfq_suppliers s where s.rfq_id=c.id),
    'lines',(select jsonb_agg(jsonb_build_object('position',l.line_position,'description',l.description,
      'standardCode',l.standard_code,'gradeCode',l.grade_code,'finishCode',l.finish_code,
      'quantityMode',l.quantity_mode,'quantity',l.quantity,'barLengthM',l.bar_length_m,
      'weightKgM',l.weight_kg_m,'lineMeters',l.line_meters,'lineTonnes',l.line_tonnes,'note',l.note)
      order by l.line_position,l.id) from public.buyer_distinta_lines l where l.distinta_id=c.source_distinta_id))
  into out from public.buyer_rfq_campaigns c join public.organizations o on o.id=c.organization_id where c.id=p_rfq;
  if out is null then raise exception 'E1B2_PROJECTION' using errcode='42501'; end if;
  return out;
end;
$$;
revoke all on function private.super_ai1_e1b2_review_projection(uuid) from public,anon,authenticated,service_role;
create function private.super_ai1_e1b2_prepare_bound(
 p_rfq uuid,p_expected_material text,p_due timestamptz,p_message text,p_plan jsonb,p_intents jsonb
) returns jsonb language plpgsql volatile security invoker set search_path=''
set timezone='UTC' set lock_timeout='1500ms' as $$
declare reviewed jsonb; op uuid; i jsonb; p jsonb;
begin
  if p_expected_material is null or p_expected_material !~ '^[0-9a-f]{64}$'
    or private.super_ai1_e1b2_material(p_rfq,false) is distinct from p_expected_material
  then raise exception 'E1B2_STALE_PROJECTION' using errcode='40001'; end if;
  if jsonb_typeof(p_intents) is distinct from 'array' or jsonb_typeof(p_plan) is distinct from 'array'
    or jsonb_array_length(p_intents) not between 1 and 100
    or jsonb_array_length(p_intents)<>jsonb_array_length(p_plan)
  then raise exception 'E1B2_INTENT_SET' using errcode='22023'; end if;
  reviewed:=private.super_ai1_e1b2_prepare_confirmation(p_rfq,p_due,p_message,p_plan);
  op:=(reviewed->>'operation_id')::uuid;
  for i in select value from jsonb_array_elements(p_intents) loop
    if jsonb_typeof(i) is distinct from 'object' then raise exception 'E1B2_INTENT' using errcode='22023'; end if;
    if not(i ?& array['dispatch_id','payload_sha256','correlation','sender_sha256','subject_sha256'])
      or (select count(*) from jsonb_object_keys(i))<>5
      or exists(select 1 from unnest(array['payload_sha256','correlation','sender_sha256','subject_sha256']) k
        where jsonb_typeof(i->k) is distinct from 'string' or (i->>k) !~ '^[0-9a-f]{64}$')
    then raise exception 'E1B2_INTENT' using errcode='22023'; end if;
    select value into p from jsonb_array_elements(p_plan)
      where value->>'dispatch_id'=i->>'dispatch_id' and value->>'payload_sha256'=i->>'payload_sha256';
    if not found then raise exception 'E1B2_INTENT_PLAN' using errcode='42501'; end if;
    insert into private.super_ai1_e1b2_verified_intents(operation_id,dispatch_id,correlation,payload_sha256,recipient_sha256,sender_sha256,subject_sha256)
    values(op,(p->>'dispatch_id')::uuid,i->>'correlation',p->>'payload_sha256',p->>'recipient_sha256',i->>'sender_sha256',i->>'subject_sha256');
  end loop;
  return reviewed;
end;
$$;
revoke all on function private.super_ai1_e1b2_prepare_bound(uuid,text,timestamptz,text,jsonb,jsonb) from public,anon,authenticated,service_role;
create function private.super_ai1_e1b2_reduce_outcome(kinds text[],provider_ack boolean)
returns text language sql immutable security invoker set search_path='' as $$
 select case
   when cardinality(array(select unnest(kinds) intersect select unnest(array['bounced','failed','suppressed'])))>1
     or ('delivered'=any(kinds) and kinds&&array['bounced','failed','suppressed']) then 'conflict'
   when 'complained'=any(kinds) then 'complained'
   when 'bounced'=any(kinds) then 'bounced'
   when 'failed'=any(kinds) then 'failed'
   when 'suppressed'=any(kinds) then 'suppressed'
   when 'delivered'=any(kinds) then 'delivered'
   when 'delayed'=any(kinds) then 'delayed'
   when 'accepted'=any(kinds) or provider_ack then 'accepted'
   else 'unobserved' end;
$$;
revoke all on function private.super_ai1_e1b2_reduce_outcome(text[],boolean) from public,anon,authenticated,service_role;
create function private.super_ai1_e1b2_reconcile_verified(
 p_event text,p_event_hash text,p_provider uuid,p_correlation text,p_sender_hash text,
 p_recipient_hash text,p_subject_hash text,p_occurred timestamptz,p_kind text,p_recipient text
) returns text language plpgsql volatile security invoker set search_path=''
set timezone='UTC' set lock_timeout='1500ms' as $$
declare i private.super_ai1_e1b2_verified_intents%rowtype;
 r private.super_ai1_e1b2_confirmations%rowtype; c private.super_ai1_e1b2_delivery_claims%rowtype;
 old private.super_ai1_e1b2_verified_events%rowtype; d public.buyer_rfq_dispatches%rowtype;
 kinds text[]; outcome text; projected_status text; is_rejected boolean;
 delivered_time timestamptz; bounced_time timestamptz; complained_time timestamptz;
begin
  if p_event is null or char_length(p_event) not between 1 and 200 or p_event ~ '[[:cntrl:]]'
    or p_event_hash is null or p_event_hash !~ '^[0-9a-f]{64}$' or p_provider is null
    or p_kind is null or p_kind not in ('accepted','delayed','delivered','bounced','complained','failed','suppressed')
    or p_recipient is null or char_length(p_recipient) not between 3 and 254
    or p_recipient<>lower(btrim(p_recipient))
    or private.super_ai1_e1b2_hash(p_recipient) is distinct from p_recipient_hash
    or p_occurred is null or p_occurred>clock_timestamp()+interval '5 minutes'
  then raise exception 'E1B2_EVENT_SHAPE' using errcode='22023'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('e1b2-event:'||p_event,0));
  select * into i from private.super_ai1_e1b2_verified_intents
    where correlation=p_correlation and sender_sha256=p_sender_hash and recipient_sha256=p_recipient_hash
      and subject_sha256=p_subject_hash;
  if not found then return 'unmatched'; end if;
  select * into r from private.super_ai1_e1b2_confirmations where operation_id=i.operation_id
    and confirmed_at is not null for update nowait;
  if not found then return 'not_authorized'; end if;
  select * into d from public.buyer_rfq_dispatches where id=i.dispatch_id and rfq_id=r.rfq_id
    and owner_user_id=r.actor_id and organization_id=r.organization_id for update nowait;
  if not found then return 'unmatched'; end if;
  select * into c from private.super_ai1_e1b2_delivery_claims
    where dispatch_id=i.dispatch_id and confirmation_id=i.operation_id and payload_sha256=i.payload_sha256
      and idempotency_key=d.idempotency_key and recipient_sha256=i.recipient_sha256
      and message_kind='invite' and sequence=1 for update nowait;
  if not found or c.execution_state='reserved' or c.post_authorized_at is null
    -- Provider timestamps are millisecond precision; floor the local stamp.
    or p_occurred<date_trunc('milliseconds',c.post_authorized_at) then return 'not_authorized'; end if;
  select * into old from private.super_ai1_e1b2_verified_events where event_id=p_event;
  if found then
    if old.event_sha256=p_event_hash and old.dispatch_id=i.dispatch_id and old.provider_id=p_provider
       and old.event_kind=p_kind and old.occurred_at=p_occurred then return 'duplicate'; end if;
    raise exception 'E1B2_EVENT_ID_CONFLICT' using errcode='22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('e1b2-provider:'||p_provider::text,0));

  select coalesce(array_agg(distinct e.event_kind),array[]::text[]) into kinds
    from private.super_ai1_e1b2_verified_events e
    where e.dispatch_id=i.dispatch_id and e.provider_id=p_provider and e.result='accepted';
  kinds:=array_append(kinds,p_kind);
  outcome:=private.super_ai1_e1b2_reduce_outcome(kinds,c.execution_state='accepted');
  if c.execution_state='conflict' or i.delivery_outcome='conflict'
    or (c.provider_id is not null and c.provider_id<>p_provider)
    or exists(select 1 from private.super_ai1_e1b2_delivery_claims x where x.provider_id=p_provider and x.dispatch_id<>i.dispatch_id)
    or exists(select 1 from public.buyer_rfq_dispatches x where x.provider_message_id=p_provider::text and x.id<>i.dispatch_id)
    or exists(select 1 from public.buyer_rfq_dispatch_messages x where x.provider_message_id=p_provider::text
      and (x.dispatch_id<>i.dispatch_id or x.idempotency_key<>c.idempotency_key))
    or (c.execution_state in ('post_authorized','uncertain')
      and (d.status<>'queued' or d.attempt_count<>0 or d.provider_message_id is not null
        or exists(select 1 from public.buyer_rfq_dispatch_messages m where m.dispatch_id=d.id and m.message_kind='invite')))
    or (c.execution_state in ('accepted','rejected')
      and (d.provider_message_id is distinct from p_provider::text or d.attempt_count<>1
        or not exists(select 1 from public.buyer_rfq_dispatch_messages m where m.dispatch_id=d.id
          and m.idempotency_key=c.idempotency_key and m.message_kind='invite' and m.sequence=1 and m.provider_message_id=p_provider::text)))
  then outcome:='conflict'; end if;
  if outcome='conflict' then
    update private.super_ai1_e1b2_delivery_claims set execution_state='conflict' where idempotency_key=c.idempotency_key;
    update private.super_ai1_e1b2_verified_intents set delivery_outcome='conflict' where dispatch_id=i.dispatch_id;
    insert into private.super_ai1_e1b2_verified_events(event_id,dispatch_id,provider_id,event_sha256,occurred_at,event_kind,result)
      values(p_event,i.dispatch_id,p_provider,p_event_hash,p_occurred,p_kind,'conflict');
    return 'conflict';
  end if;
  insert into private.super_ai1_e1b2_verified_events(event_id,dispatch_id,provider_id,event_sha256,occurred_at,event_kind,result)
    values(p_event,i.dispatch_id,p_provider,p_event_hash,p_occurred,p_kind,'accepted');

  is_rejected:=outcome in ('failed','suppressed');
  projected_status:=case outcome when 'accepted' then 'sent' when 'delayed' then 'delivery_delayed'
    when 'suppressed' then 'failed' else outcome end;
  if c.execution_state in ('post_authorized','uncertain') then
    if is_rejected then
      -- A signed failure can arrive before email.sent. Bind the exact
      -- provider record without manufacturing an email_sent event or sent_at.
      insert into public.buyer_rfq_dispatch_messages(dispatch_id,rfq_id,supplier_id,owner_user_id,message_kind,
        sequence,idempotency_key,provider_message_id,status,last_error)
      values(d.id,d.rfq_id,d.supplier_id,d.owner_user_id,'invite',1,c.idempotency_key,p_provider::text,'failed','VERIFIED_'||upper(outcome));
      update public.buyer_rfq_dispatches set provider_message_id=p_provider::text,attempt_count=1,
        last_attempt_at=p_occurred,status='failed',last_error='VERIFIED_'||upper(outcome),updated_at=now() where id=d.id;
      update public.buyer_rfq_suppliers set provider_message_id=p_provider::text,status='failed',
        last_error='VERIFIED_'||upper(outcome),updated_at=now() where id=d.supplier_id and status not in ('responded','declined','awarded');
    else
      perform private.super_ai1_e1b2_mark_verified_core(d.id,r.actor_id,p_provider::text);
    end if;
    update private.super_ai1_e1b2_delivery_claims set execution_state=case when is_rejected then 'rejected' else 'accepted' end,
      provider_id=p_provider where idempotency_key=c.idempotency_key;
  end if;

  select min(occurred_at) filter(where event_kind='delivered'),
         min(occurred_at) filter(where event_kind='bounced'),
         min(occurred_at) filter(where event_kind='complained')
    into delivered_time,bounced_time,complained_time
    from private.super_ai1_e1b2_verified_events where dispatch_id=i.dispatch_id and provider_id=p_provider and result='accepted';
  update public.buyer_rfq_dispatch_messages set status=projected_status,
    delivered_at=coalesce(least(delivered_at,delivered_time),delivered_time),
    bounced_at=coalesce(least(bounced_at,bounced_time),bounced_time),
    complained_at=coalesce(least(complained_at,complained_time),complained_time),
    last_error=case when outcome in ('failed','suppressed','bounced','complained') then 'VERIFIED_'||upper(outcome) else null end,
    updated_at=now() where dispatch_id=d.id and idempotency_key=c.idempotency_key;
  update public.buyer_rfq_dispatches set
    status=case when status='cancelled' or (status='opened' and outcome in ('accepted','delayed','delivered')) then status else projected_status end,
    delivered_at=coalesce(least(delivered_at,delivered_time),delivered_time),
    bounced_at=coalesce(least(bounced_at,bounced_time),bounced_time),
    complained_at=coalesce(least(complained_at,complained_time),complained_time),
    last_error=case when outcome in ('failed','suppressed','bounced','complained') then 'VERIFIED_'||upper(outcome) else null end,
    updated_at=now() where id=d.id;
  update public.buyer_rfq_suppliers set
    status=case when status in ('responded','declined','awarded','cancelled') or
        (status='opened' and outcome in ('accepted','delayed','delivered')) then status
      when outcome='delayed' then status else projected_status end,
    delivered_at=coalesce(least(delivered_at,delivered_time),delivered_time),
    last_error=case when outcome in ('failed','suppressed','bounced','complained') then 'VERIFIED_'||upper(outcome) else null end,
    updated_at=now() where id=d.supplier_id;
  if p_kind in ('bounced','complained') then
    -- Use the signed immutable address matched to the intent, NEVER a newly
    -- edited supplier mailbox. Preserve existing stronger opt-out/complaint.
    insert into public.buyer_rfq_email_suppressions(email_normalized,reason,provider,first_event_id)
    values(p_recipient,case when p_kind='complained' then 'complaint' else 'hard_bounce' end,'resend',p_event)
    on conflict(email_normalized) do update set
      reason=case when buyer_rfq_email_suppressions.reason in ('opt_out','complaint') then buyer_rfq_email_suppressions.reason else excluded.reason end,
      updated_at=clock_timestamp();
  end if;
  if p_kind<>'accepted' then
    perform private.rfqh3_log_event(d.rfq_id,d.supplier_id,d.owner_user_id,d.organization_id,
      case p_kind when 'delayed' then 'email_delivery_delayed' when 'suppressed' then 'email_suppressed' else 'email_'||p_kind end,
      jsonb_build_object('dispatch_id',d.id,'provider_message_id',p_provider,'provider_event_id',p_event,'source','verified_provider_receipt','delivery_outcome',outcome),null);
  end if;
  update private.super_ai1_e1b2_verified_intents set delivery_outcome=outcome where dispatch_id=i.dispatch_id;
  return outcome;
end;
$$;
revoke all on function private.super_ai1_e1b2_reconcile_verified(text,text,uuid,text,text,text,text,timestamptz,text,text) from public,anon,authenticated,service_role;
DO $b2_private_post$ BEGIN
IF NOT EXISTS(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.oid=to_regprocedure('private.super_ai1_e1b2_owner_scope_at(uuid,boolean)') and n.nspname='private' and pg_get_userbyid(p.proowner)='postgres' and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where a.grantee<>p.proowner) and not exists(select 1 from unnest(array['anon','authenticated','service_role']) r where has_function_privilege(r,p.oid,'EXECUTE')) and p.prosecdef=false and 'search_path=""'=any(p.proconfig)) THEN RAISE EXCEPTION 'E1B2_RUNTIME_ACL: owner_scope_at' USING ERRCODE='55000'; END IF;
IF NOT EXISTS(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.oid=to_regprocedure('private.super_ai1_e1b2_owner_scope(uuid)') and n.nspname='private' and pg_get_userbyid(p.proowner)='postgres' and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where a.grantee<>p.proowner) and not exists(select 1 from unnest(array['anon','authenticated','service_role']) r where has_function_privilege(r,p.oid,'EXECUTE')) and p.prosecdef=false and 'search_path=""'=any(p.proconfig)) THEN RAISE EXCEPTION 'E1B2_RUNTIME_ACL: owner_scope' USING ERRCODE='55000'; END IF;
IF NOT EXISTS(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.oid=to_regprocedure('private.super_ai1_e1b2_producer_eligible_at(uuid,uuid,uuid,text,boolean)') and n.nspname='private' and pg_get_userbyid(p.proowner)='postgres' and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where a.grantee<>p.proowner) and not exists(select 1 from unnest(array['anon','authenticated','service_role']) r where has_function_privilege(r,p.oid,'EXECUTE')) and p.prosecdef=false and 'search_path=""'=any(p.proconfig)) THEN RAISE EXCEPTION 'E1B2_RUNTIME_ACL: producer_eligible_at' USING ERRCODE='55000'; END IF;
IF NOT EXISTS(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.oid=to_regprocedure('private.super_ai1_e1b2_producer_eligible(uuid,uuid,uuid,text)') and n.nspname='private' and pg_get_userbyid(p.proowner)='postgres' and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where a.grantee<>p.proowner) and not exists(select 1 from unnest(array['anon','authenticated','service_role']) r where has_function_privilege(r,p.oid,'EXECUTE')) and p.prosecdef=false and 'search_path=""'=any(p.proconfig)) THEN RAISE EXCEPTION 'E1B2_RUNTIME_ACL: producer_eligible' USING ERRCODE='55000'; END IF;
IF NOT EXISTS(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.oid=to_regprocedure('private.super_ai1_e1b2_delivery_allowed(uuid,text)') and n.nspname='private' and pg_get_userbyid(p.proowner)='postgres' and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where a.grantee<>p.proowner) and not exists(select 1 from unnest(array['anon','authenticated','service_role']) r where has_function_privilege(r,p.oid,'EXECUTE')) and p.prosecdef=false and 'search_path=""'=any(p.proconfig)) THEN RAISE EXCEPTION 'E1B2_RUNTIME_ACL: delivery_allowed' USING ERRCODE='55000'; END IF;
IF NOT EXISTS(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.oid=to_regprocedure('private.super_ai1_e1b2_delivery_preflight_impl(uuid,text,text,text)') and n.nspname='private' and pg_get_userbyid(p.proowner)='postgres' and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where a.grantee<>p.proowner) and not exists(select 1 from unnest(array['anon','authenticated','service_role']) r where has_function_privilege(r,p.oid,'EXECUTE')) and p.prosecdef=true and 'search_path=""'=any(p.proconfig)) THEN RAISE EXCEPTION 'E1B2_RUNTIME_ACL: delivery_preflight_impl' USING ERRCODE='55000'; END IF;
IF NOT EXISTS(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.oid=to_regprocedure('private.super_ai1_e1b2_claim_delivery(uuid,text,text,text,text)') and n.nspname='private' and pg_get_userbyid(p.proowner)='postgres' and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where a.grantee<>p.proowner) and not exists(select 1 from unnest(array['anon','authenticated','service_role']) r where has_function_privilege(r,p.oid,'EXECUTE')) and p.prosecdef=false and 'search_path=""'=any(p.proconfig)) THEN RAISE EXCEPTION 'E1B2_RUNTIME_ACL: claim_delivery' USING ERRCODE='55000'; END IF;
IF NOT EXISTS(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.oid=to_regprocedure('private.super_ai1_e1b2_assert_unresolved_hold(uuid)') and n.nspname='private' and pg_get_userbyid(p.proowner)='postgres' and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where a.grantee<>p.proowner) and not exists(select 1 from unnest(array['anon','authenticated','service_role']) r where has_function_privilege(r,p.oid,'EXECUTE')) and p.prosecdef=false and 'search_path=""'=any(p.proconfig)) THEN RAISE EXCEPTION 'E1B2_RUNTIME_ACL: assert_unresolved_hold' USING ERRCODE='55000'; END IF;
IF NOT EXISTS(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.oid=to_regprocedure('private.super_ai1_e1b2_launch_confirmed_core(uuid,timestamptz,text,jsonb)') and n.nspname='private' and pg_get_userbyid(p.proowner)='postgres' and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where a.grantee<>p.proowner) and not exists(select 1 from unnest(array['anon','authenticated','service_role']) r where has_function_privilege(r,p.oid,'EXECUTE')) and p.prosecdef=true and 'search_path=""'=any(p.proconfig)) THEN RAISE EXCEPTION 'E1B2_RUNTIME_ACL: launch_confirmed_core' USING ERRCODE='55000'; END IF;
IF NOT EXISTS(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.oid=to_regprocedure('private.super_ai1_e1b2_mark_confirmed_core(uuid,boolean,text,text)') and n.nspname='private' and pg_get_userbyid(p.proowner)='postgres' and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where a.grantee<>p.proowner) and not exists(select 1 from unnest(array['anon','authenticated','service_role']) r where has_function_privilege(r,p.oid,'EXECUTE')) and p.prosecdef=true and 'search_path=""'=any(p.proconfig)) THEN RAISE EXCEPTION 'E1B2_RUNTIME_ACL: mark_confirmed_core' USING ERRCODE='55000'; END IF;
IF NOT EXISTS(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.oid=to_regprocedure('private.super_ai1_e1b2_hash(text)') and n.nspname='private' and pg_get_userbyid(p.proowner)='postgres' and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where a.grantee<>p.proowner) and not exists(select 1 from unnest(array['anon','authenticated','service_role']) r where has_function_privilege(r,p.oid,'EXECUTE')) and p.prosecdef=false and 'search_path=""'=any(p.proconfig)) THEN RAISE EXCEPTION 'E1B2_RUNTIME_ACL: hash' USING ERRCODE='55000'; END IF;
IF NOT EXISTS(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.oid=to_regprocedure('private.super_ai1_e1b2_session()') and n.nspname='private' and pg_get_userbyid(p.proowner)='postgres' and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where a.grantee<>p.proowner) and not exists(select 1 from unnest(array['anon','authenticated','service_role']) r where has_function_privilege(r,p.oid,'EXECUTE')) and p.prosecdef=false and 'search_path=""'=any(p.proconfig)) THEN RAISE EXCEPTION 'E1B2_RUNTIME_ACL: session' USING ERRCODE='55000'; END IF;
IF NOT EXISTS(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.oid=to_regprocedure('private.super_ai1_e1b2_material(uuid,boolean)') and n.nspname='private' and pg_get_userbyid(p.proowner)='postgres' and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where a.grantee<>p.proowner) and not exists(select 1 from unnest(array['anon','authenticated','service_role']) r where has_function_privilege(r,p.oid,'EXECUTE')) and p.prosecdef=false and 'search_path=""'=any(p.proconfig)) THEN RAISE EXCEPTION 'E1B2_RUNTIME_ACL: material' USING ERRCODE='55000'; END IF;
IF NOT EXISTS(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.oid=to_regprocedure('private.super_ai1_e1b2_prepare_confirmation(uuid,timestamptz,text,jsonb)') and n.nspname='private' and pg_get_userbyid(p.proowner)='postgres' and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where a.grantee<>p.proowner) and not exists(select 1 from unnest(array['anon','authenticated','service_role']) r where has_function_privilege(r,p.oid,'EXECUTE')) and p.prosecdef=false and 'search_path=""'=any(p.proconfig)) THEN RAISE EXCEPTION 'E1B2_RUNTIME_ACL: prepare_confirmation' USING ERRCODE='55000'; END IF;
IF NOT EXISTS(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.oid=to_regprocedure('private.super_ai1_e1b2_confirm(uuid,text)') and n.nspname='private' and pg_get_userbyid(p.proowner)='postgres' and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where a.grantee<>p.proowner) and not exists(select 1 from unnest(array['anon','authenticated','service_role']) r where has_function_privilege(r,p.oid,'EXECUTE')) and p.prosecdef=false and 'search_path=""'=any(p.proconfig)) THEN RAISE EXCEPTION 'E1B2_RUNTIME_ACL: confirm' USING ERRCODE='55000'; END IF;
IF NOT EXISTS(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.oid=to_regprocedure('private.super_ai1_e1b2_confirmed_attempt(uuid,uuid,text,text,text)') and n.nspname='private' and pg_get_userbyid(p.proowner)='postgres' and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where a.grantee<>p.proowner) and not exists(select 1 from unnest(array['anon','authenticated','service_role']) r where has_function_privilege(r,p.oid,'EXECUTE')) and p.prosecdef=false and 'search_path=""'=any(p.proconfig)) THEN RAISE EXCEPTION 'E1B2_RUNTIME_ACL: confirmed_attempt' USING ERRCODE='55000'; END IF;
IF NOT EXISTS(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.oid=to_regprocedure('private.super_ai1_e1b2_reserve_confirmed(uuid,uuid,text,text,text)') and n.nspname='private' and pg_get_userbyid(p.proowner)='postgres' and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where a.grantee<>p.proowner) and not exists(select 1 from unnest(array['anon','authenticated','service_role']) r where has_function_privilege(r,p.oid,'EXECUTE')) and p.prosecdef=false and 'search_path=""'=any(p.proconfig)) THEN RAISE EXCEPTION 'E1B2_RUNTIME_ACL: reserve_confirmed' USING ERRCODE='55000'; END IF;
IF NOT EXISTS(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.oid=to_regprocedure('private.super_ai1_e1b2_authorize_post(uuid,uuid,text,text,text)') and n.nspname='private' and pg_get_userbyid(p.proowner)='postgres' and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where a.grantee<>p.proowner) and not exists(select 1 from unnest(array['anon','authenticated','service_role']) r where has_function_privilege(r,p.oid,'EXECUTE')) and p.prosecdef=false and 'search_path=""'=any(p.proconfig)) THEN RAISE EXCEPTION 'E1B2_RUNTIME_ACL: authorize_post' USING ERRCODE='55000'; END IF;
IF NOT EXISTS(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.oid=to_regprocedure('private.super_ai1_e1b2_record_result(uuid,uuid,text,text,uuid,text,uuid)') and n.nspname='private' and pg_get_userbyid(p.proowner)='postgres' and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where a.grantee<>p.proowner) and not exists(select 1 from unnest(array['anon','authenticated','service_role']) r where has_function_privilege(r,p.oid,'EXECUTE')) and p.prosecdef=false and 'search_path=""'=any(p.proconfig)) THEN RAISE EXCEPTION 'E1B2_RUNTIME_ACL: record_result' USING ERRCODE='55000'; END IF;
IF NOT EXISTS(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.oid=to_regprocedure('private.super_ai1_e1b2_mark_verified_core(uuid,uuid,text)') and n.nspname='private' and pg_get_userbyid(p.proowner)='postgres' and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where a.grantee<>p.proowner) and not exists(select 1 from unnest(array['anon','authenticated','service_role']) r where has_function_privilege(r,p.oid,'EXECUTE')) and p.prosecdef=true and 'search_path=""'=any(p.proconfig)) THEN RAISE EXCEPTION 'E1B2_RUNTIME_ACL: mark_verified_core' USING ERRCODE='55000'; END IF;
IF NOT EXISTS(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.oid=to_regprocedure('private.super_ai1_e1b2_review_projection(uuid)') and n.nspname='private' and pg_get_userbyid(p.proowner)='postgres' and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where a.grantee<>p.proowner) and not exists(select 1 from unnest(array['anon','authenticated','service_role']) r where has_function_privilege(r,p.oid,'EXECUTE')) and p.prosecdef=false and 'search_path=""'=any(p.proconfig)) THEN RAISE EXCEPTION 'E1B2_RUNTIME_ACL: review_projection' USING ERRCODE='55000'; END IF;
IF NOT EXISTS(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.oid=to_regprocedure('private.super_ai1_e1b2_prepare_bound(uuid,text,timestamptz,text,jsonb,jsonb)') and n.nspname='private' and pg_get_userbyid(p.proowner)='postgres' and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where a.grantee<>p.proowner) and not exists(select 1 from unnest(array['anon','authenticated','service_role']) r where has_function_privilege(r,p.oid,'EXECUTE')) and p.prosecdef=false and 'search_path=""'=any(p.proconfig)) THEN RAISE EXCEPTION 'E1B2_RUNTIME_ACL: prepare_bound' USING ERRCODE='55000'; END IF;
IF NOT EXISTS(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.oid=to_regprocedure('private.super_ai1_e1b2_reduce_outcome(text[],boolean)') and n.nspname='private' and pg_get_userbyid(p.proowner)='postgres' and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where a.grantee<>p.proowner) and not exists(select 1 from unnest(array['anon','authenticated','service_role']) r where has_function_privilege(r,p.oid,'EXECUTE')) and p.prosecdef=false and 'search_path=""'=any(p.proconfig)) THEN RAISE EXCEPTION 'E1B2_RUNTIME_ACL: reduce_outcome' USING ERRCODE='55000'; END IF;
IF NOT EXISTS(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.oid=to_regprocedure('private.super_ai1_e1b2_reconcile_verified(text,text,uuid,text,text,text,text,timestamptz,text,text)') and n.nspname='private' and pg_get_userbyid(p.proowner)='postgres' and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where a.grantee<>p.proowner) and not exists(select 1 from unnest(array['anon','authenticated','service_role']) r where has_function_privilege(r,p.oid,'EXECUTE')) and p.prosecdef=false and 'search_path=""'=any(p.proconfig)) THEN RAISE EXCEPTION 'E1B2_RUNTIME_ACL: reconcile_verified' USING ERRCODE='55000'; END IF;
IF (select count(*) from pg_proc p where left(p.proname,15)='super_ai1_e1b2_')<>25 THEN RAISE EXCEPTION 'E1B2_RUNTIME_UNEXPECTED_FUNCTION' USING ERRCODE='55000'; END IF;
END $b2_private_post$;
