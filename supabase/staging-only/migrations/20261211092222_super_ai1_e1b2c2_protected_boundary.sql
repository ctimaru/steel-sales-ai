-- CLI-generated A4.3 STAGING-ONLY REVIEW package. NOT registered for APPLY.
-- Exact reviewed sections follow, preserving each source/ACL gate and installation order.
-- Historical installed assisted and core migrations must not be replayed.
-- Only promote after isolated rehearsal, exact integrated application acceptance and OPS1 registration.

-- SOURCE super_ai1_c2_unified_boundary_candidate.sql GIT BLOB 7f4409ae3942c4c1979026e6820b1efa458bd1cf
-- SUPER-AI1 B2.C2.A1: DISPOSABLE routing fence candidate, NOT a migration.
-- Exact repository source bodies verified against staged fingerprints. No new caller authority.
-- Accepted C1 admission storage is reused, not a second transport ledger.
DO $source_gate$ BEGIN
  if current_database()<>'postgres' or current_user<>'postgres' or session_user<>'postgres' then raise exception 'C2_TARGET' using errcode='55000'; end if;
  if (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='private' and left(p.proname,15)='super_ai1_e1b2_')<>25 then raise exception 'C2_CORE_REQUIRED' using errcode='55000'; end if;
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('private.rfqh3_launch_campaign_impl(uuid, timestamptz, text, jsonb)') and md5(p.prosrc)='3319a96ccd636d3e0000eee3e1096bf8' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=true and p.provolatile::text='v' and to_jsonb(p.proconfig)='["search_path=\"\""]'::jsonb and has_function_privilege('authenticated',p.oid,'execute')=true and has_function_privilege('anon',p.oid,'execute')=false and has_function_privilege('service_role',p.oid,'execute')=false) then raise exception 'C2_SOURCE_DRIFT private.rfqh3_launch_campaign_impl(uuid, timestamptz, text, jsonb)' using errcode='55000'; end if;
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('private.rfqh3_prepare_retry_impl(uuid, text, text)') and md5(p.prosrc)='f571801c2bd5884d0480b543fce12421' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=true and p.provolatile::text='v' and to_jsonb(p.proconfig)='["search_path=\"\""]'::jsonb and has_function_privilege('authenticated',p.oid,'execute')=true and has_function_privilege('anon',p.oid,'execute')=false and has_function_privilege('service_role',p.oid,'execute')=false) then raise exception 'C2_SOURCE_DRIFT private.rfqh3_prepare_retry_impl(uuid, text, text)' using errcode='55000'; end if;
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('private.rfqh3_mark_dispatch_result_impl(uuid, boolean, text, text)') and md5(p.prosrc)='cfd0bfb98e5b4a29434aed279d57873e' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=true and p.provolatile::text='v' and to_jsonb(p.proconfig)='["search_path=\"\""]'::jsonb and has_function_privilege('authenticated',p.oid,'execute')=true and has_function_privilege('anon',p.oid,'execute')=false and has_function_privilege('service_role',p.oid,'execute')=false) then raise exception 'C2_SOURCE_DRIFT private.rfqh3_mark_dispatch_result_impl(uuid, boolean, text, text)' using errcode='55000'; end if;
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('private.rfqh3_prepare_reminder_impl(uuid, text)') and md5(p.prosrc)='fa3fa2ba47a4175eb19ecc2ceb04fac1' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=true and p.provolatile::text='v' and to_jsonb(p.proconfig)='["search_path=\"\""]'::jsonb and has_function_privilege('authenticated',p.oid,'execute')=true and has_function_privilege('anon',p.oid,'execute')=false and has_function_privilege('service_role',p.oid,'execute')=false) then raise exception 'C2_SOURCE_DRIFT private.rfqh3_prepare_reminder_impl(uuid, text)' using errcode='55000'; end if;
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('private.rfqh3_mark_reminder_result_impl(uuid, text, boolean, text, text)') and md5(p.prosrc)='2de7321f556c23c16faf71f9375fda04' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=true and p.provolatile::text='v' and to_jsonb(p.proconfig)='["search_path=\"\""]'::jsonb and has_function_privilege('authenticated',p.oid,'execute')=true and has_function_privilege('anon',p.oid,'execute')=false and has_function_privilege('service_role',p.oid,'execute')=false) then raise exception 'C2_SOURCE_DRIFT private.rfqh3_mark_reminder_result_impl(uuid, text, boolean, text, text)' using errcode='55000'; end if;
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('private.rfqh6_buyer_post_impl(uuid, uuid, text, text, timestamptz, jsonb)') and md5(p.prosrc)='a30f4ecd531a77bbf3aa57dbbe14fc23' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=true and p.provolatile::text='v' and to_jsonb(p.proconfig)='["search_path=\"\""]'::jsonb and has_function_privilege('authenticated',p.oid,'execute')=true and has_function_privilege('anon',p.oid,'execute')=false and has_function_privilege('service_role',p.oid,'execute')=false) then raise exception 'C2_SOURCE_DRIFT private.rfqh6_buyer_post_impl(uuid, uuid, text, text, timestamptz, jsonb)' using errcode='55000'; end if;
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('private.rfqh6_prepare_reminder_impl(uuid)') and md5(p.prosrc)='8379e3362dc32d3dbed7654373a219d1' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=true and p.provolatile::text='v' and to_jsonb(p.proconfig)='["search_path=\"\""]'::jsonb and has_function_privilege('authenticated',p.oid,'execute')=true and has_function_privilege('anon',p.oid,'execute')=false and has_function_privilege('service_role',p.oid,'execute')=false) then raise exception 'C2_SOURCE_DRIFT private.rfqh6_prepare_reminder_impl(uuid)' using errcode='55000'; end if;
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('private.rfqh6_mark_notification_impl(uuid, text, text, text)') and md5(p.prosrc)='2c927ef155c2deb5224311a1c07eb5b0' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=true and p.provolatile::text='v' and to_jsonb(p.proconfig)='["search_path=\"\""]'::jsonb and has_function_privilege('authenticated',p.oid,'execute')=true and has_function_privilege('anon',p.oid,'execute')=false and has_function_privilege('service_role',p.oid,'execute')=false) then raise exception 'C2_SOURCE_DRIFT private.rfqh6_mark_notification_impl(uuid, text, text, text)' using errcode='55000'; end if;
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('private.rfqh3_ingest_resend_event_impl(text, text, text, text, jsonb)') and md5(p.prosrc)='5e00aa82f6b42ee7c553ce83e7d52fae' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=true and p.provolatile::text='v' and to_jsonb(p.proconfig)='["search_path=\"\""]'::jsonb and has_function_privilege('authenticated',p.oid,'execute')=false and has_function_privilege('anon',p.oid,'execute')=false and has_function_privilege('service_role',p.oid,'execute')=false) then raise exception 'C2_SOURCE_DRIFT private.rfqh3_ingest_resend_event_impl(text, text, text, text, jsonb)' using errcode='55000'; end if;
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('rfqh_secure.rfqh3_ingest_resend_event_impl(text, text, text, text, jsonb)') and md5(p.prosrc)='1ee10f32bfd38ce4d17298821f3f2db5' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=true and p.provolatile::text='v' and to_jsonb(p.proconfig)='["search_path=\"\""]'::jsonb and has_function_privilege('authenticated',p.oid,'execute')=false and has_function_privilege('anon',p.oid,'execute')=true and has_function_privilege('service_role',p.oid,'execute')=false) then raise exception 'C2_SOURCE_DRIFT rfqh_secure.rfqh3_ingest_resend_event_impl(text, text, text, text, jsonb)' using errcode='55000'; end if;
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('rfqh_assisted_private.require_rfq(text, uuid)') and md5(p.prosrc)='440acbcf940aa308e85faa56973a9b1e' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=true and p.provolatile::text='v' and to_jsonb(p.proconfig)='["search_path=\"\"","lock_timeout=1500ms"]'::jsonb and has_function_privilege('authenticated',p.oid,'execute')=false and has_function_privilege('anon',p.oid,'execute')=false and has_function_privilege('service_role',p.oid,'execute')=false) then raise exception 'C2_SOURCE_DRIFT rfqh_assisted_private.require_rfq(text, uuid)' using errcode='55000'; end if;
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('rfqh_assisted_private.record_ack(uuid, uuid, text, uuid)') and md5(p.prosrc)='676aa9f0623bd7f744039f2df842e83f' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=false and p.provolatile::text='v' and to_jsonb(p.proconfig)='["search_path=\"\"","lock_timeout=1500ms"]'::jsonb and has_function_privilege('authenticated',p.oid,'execute')=false and has_function_privilege('anon',p.oid,'execute')=false and has_function_privilege('service_role',p.oid,'execute')=false) then raise exception 'C2_SOURCE_DRIFT rfqh_assisted_private.record_ack(uuid, uuid, text, uuid)' using errcode='55000'; end if;
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('rfqh_assisted_private.record_observation(uuid, text, jsonb)') and md5(p.prosrc)='f2c1a794b48877d174fd5905c9e2f4b7' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=false and p.provolatile::text='v' and to_jsonb(p.proconfig)='["search_path=\"\"","TimeZone=UTC","lock_timeout=1500ms"]'::jsonb and has_function_privilege('authenticated',p.oid,'execute')=false and has_function_privilege('anon',p.oid,'execute')=false and has_function_privilege('service_role',p.oid,'execute')=false) then raise exception 'C2_SOURCE_DRIFT rfqh_assisted_private.record_observation(uuid, text, jsonb)' using errcode='55000'; end if;
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('rfqh_assisted_private.reconcile(uuid)') and md5(p.prosrc)='e565061e1e7c19947d4358a04c752c91' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=true and p.provolatile::text='v' and to_jsonb(p.proconfig)='["search_path=\"\"","lock_timeout=1500ms"]'::jsonb and has_function_privilege('authenticated',p.oid,'execute')=false and has_function_privilege('anon',p.oid,'execute')=false and has_function_privilege('service_role',p.oid,'execute')=false) then raise exception 'C2_SOURCE_DRIFT rfqh_assisted_private.reconcile(uuid)' using errcode='55000'; end if;
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('rfqh_secure.rfqh6_supplier_post_impl(text, text)') and md5(p.prosrc)='0f3cfea054016f8d86175975d2a9857d' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=true and p.provolatile::text='v' and to_jsonb(p.proconfig)='["search_path=\"\""]'::jsonb and has_function_privilege('authenticated',p.oid,'execute')=true and has_function_privilege('anon',p.oid,'execute')=true and has_function_privilege('service_role',p.oid,'execute')=false) then raise exception 'C2_SOURCE_DRIFT rfqh_secure.rfqh6_supplier_post_impl(text, text)' using errcode='55000'; end if;
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('rfqh_secure.rfqh6_supplier_notification_context_impl(text)') and md5(p.prosrc)='da6b19794b532185ca9d070263fc44b6' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=true and p.provolatile::text='v' and to_jsonb(p.proconfig)='["search_path=\"\""]'::jsonb and has_function_privilege('authenticated',p.oid,'execute')=true and has_function_privilege('anon',p.oid,'execute')=true and has_function_privilege('service_role',p.oid,'execute')=false) then raise exception 'C2_SOURCE_DRIFT rfqh_secure.rfqh6_supplier_notification_context_impl(text)' using errcode='55000'; end if;
END $source_gate$;

create table private.super_ai1_c1_admissions (
  rfq_id uuid primary key references public.buyer_rfq_campaigns(id),
  organization_id uuid not null references public.organizations(id),
  actor_id uuid not null references auth.users(id),
  secret_sha256 text not null check (secret_sha256 ~ '^[0-9a-f]{64}$'),
  granted_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  check (expires_at > granted_at and expires_at <= granted_at + interval '1 hour'),
  check (revoked_at is null or revoked_at >= granted_at)
);
alter table private.super_ai1_c1_admissions enable row level security;
revoke all on private.super_ai1_c1_admissions from public,anon,authenticated,service_role;

-- Admission is a permanent route pin, even when the grant expires or is revoked.
-- Serialize enrollment and legacy operations on the same campaign row.
create function private.super_ai1_c2_require_legacy(p_rfq uuid)
returns void language plpgsql volatile security invoker set search_path='' set lock_timeout='1500ms' as $c2$
begin
  if current_setting('transaction_isolation')<>'read committed' then raise exception 'C2_ISOLATION' using errcode='40001'; end if;
  perform 1 from public.buyer_rfq_campaigns where id=p_rfq for update nowait;
  if not found then raise exception 'C2_LEGACY_SCOPE' using errcode='42501'; end if;
  if exists(select 1 from private.super_ai1_c1_admissions where rfq_id=p_rfq)
     or exists(select 1 from private.super_ai1_e1b2_confirmations where rfq_id=p_rfq)
  then raise exception 'C2_TRUSTED_ROUTE_REQUIRED' using errcode='42501'; end if;
end;
$c2$;
revoke all on function private.super_ai1_c2_require_legacy(uuid) from public,anon,authenticated,service_role;

create function private.super_ai1_c2_pin_guard()
returns trigger language plpgsql volatile security invoker set search_path='' set lock_timeout='1500ms' as $c2$
begin
  if tg_op in ('DELETE','TRUNCATE') then raise exception 'C2_PIN_PERMANENT' using errcode='42501'; end if;
  if tg_op='UPDATE' then
    if (to_jsonb(new)-'revoked_at') is distinct from (to_jsonb(old)-'revoked_at')
       or old.revoked_at is not null or new.revoked_at is null or new.revoked_at>clock_timestamp()
    then raise exception 'C2_PIN_IMMUTABLE' using errcode='42501'; end if;
    return new;
  end if;
  if current_setting('transaction_isolation')<>'read committed' then raise exception 'C2_ISOLATION' using errcode='40001'; end if;
  perform 1 from public.buyer_rfq_campaigns c where c.id=new.rfq_id and c.owner_user_id=new.actor_id
    and c.organization_id=new.organization_id and c.status in ('draft','ready') and c.marketplace_request_id is null for update nowait;
  if not found or new.revoked_at is not null or new.expires_at<=clock_timestamp()
    or exists(select 1 from public.buyer_rfq_dispatches where rfq_id=new.rfq_id)
    or exists(select 1 from rfqh_assisted_private.review_grants where rfq_id=new.rfq_id)
    or exists(select 1 from private.super_ai1_e1b2_confirmations where rfq_id=new.rfq_id)
  then raise exception 'C2_PIN_PRECONDITION' using errcode='42501'; end if;
  return new;
end;
$c2$;
revoke all on function private.super_ai1_c2_pin_guard() from public,anon,authenticated,service_role;
create trigger super_ai1_c2_pin_guard before insert or update or delete on private.super_ai1_c1_admissions for each row execute function private.super_ai1_c2_pin_guard();
create trigger super_ai1_c2_no_truncate before truncate on private.super_ai1_c1_admissions for each statement execute function private.super_ai1_c2_pin_guard();

-- Exact body-only legacy amendments; no ACL, signature, core or route changes.
create or replace function private.rfqh3_launch_campaign_impl(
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
  perform private.super_ai1_c2_require_legacy(p_rfq_id);
  if v_rfq.status not in ('draft','ready') then raise exception 'RFQ has already been launched'; end if;
  if p_due_at is not null and p_due_at<=now() then raise exception 'RFQ due date must be in the future'; end if;
  if p_buyer_message is not null and char_length(p_buyer_message)>4000 then raise exception 'RFQ message too long'; end if;
  if jsonb_typeof(p_dispatches)<>'array' then raise exception 'Dispatches must be an array'; end if;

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

create or replace function private.rfqh3_prepare_retry_impl(
  p_dispatch_id uuid,p_token_hash text,p_idempotency_key text
)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  v_user_id uuid := (select auth.uid());
  v_dispatch public.buyer_rfq_dispatches%rowtype;
  v_email text;
begin
  if v_user_id is null then raise exception 'Authenticated user required' using errcode='42501'; end if;
  select d.* into v_dispatch from public.buyer_rfq_dispatches d
  where d.id=p_dispatch_id and d.owner_user_id=v_user_id for update;
  if not found then raise exception 'Dispatch not found or not owned by caller' using errcode='42501'; end if;
  perform private.super_ai1_c2_require_legacy(v_dispatch.rfq_id);
  select s.supplier_email_normalized into v_email from public.buyer_rfq_suppliers s where s.id=v_dispatch.supplier_id;
  if v_dispatch.status<>'failed' then raise exception 'Only failed dispatches can be retried'; end if;
  if exists (select 1 from public.buyer_rfq_email_suppressions x where x.email_normalized=v_email)
    then raise exception 'Supplier email is suppressed';
  end if;

  update public.buyer_rfq_dispatches
  set status='queued',token_hash=p_token_hash,idempotency_key=p_idempotency_key,
      last_error=null,queued_at=now(),updated_at=now()
  where id=p_dispatch_id;

  update public.buyer_rfq_suppliers
  set status='queued',queued_at=now(),last_error=null,updated_at=now()
  where id=v_dispatch.supplier_id;

  perform private.rfqh3_log_event(
    v_dispatch.rfq_id,v_dispatch.supplier_id,v_dispatch.owner_user_id,v_dispatch.organization_id,
    'dispatch_retry_queued',jsonb_build_object('dispatch_id',v_dispatch.id),v_user_id
  );

  return jsonb_build_object('dispatch_id',p_dispatch_id,'status','queued');
end;
$$;

create or replace function private.rfqh3_mark_dispatch_result_impl(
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
  perform private.super_ai1_c2_require_legacy(v_dispatch.rfq_id);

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

create or replace function private.rfqh3_prepare_reminder_impl(
  p_dispatch_id uuid,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_dispatch public.buyer_rfq_dispatches%rowtype;
  v_supplier public.buyer_rfq_suppliers%rowtype;
  v_campaign public.buyer_rfq_campaigns%rowtype;
  v_sequence integer;
  v_daily_reminders integer;
begin
  if v_user_id is null then
    raise exception 'Authenticated user required' using errcode='42501';
  end if;

  select * into v_dispatch
  from public.buyer_rfq_dispatches d
  where d.id=p_dispatch_id and d.owner_user_id=v_user_id
  for update;

  if not found then
    raise exception 'Dispatch not found or not owned by caller' using errcode='42501';
  end if;
  perform private.super_ai1_c2_require_legacy(v_dispatch.rfq_id);

  select * into v_supplier
  from public.buyer_rfq_suppliers s
  where s.id=v_dispatch.supplier_id;

  select * into v_campaign
  from public.buyer_rfq_campaigns r
  where r.id=v_dispatch.rfq_id;

  if v_campaign.status not in ('launched','collecting') then
    raise exception 'RFQ is not open for reminders';
  end if;

  if v_campaign.due_at is not null and v_campaign.due_at <= now() then
    raise exception 'RFQ deadline has passed';
  end if;

  if v_supplier.status not in ('sent','delivered','opened') then
    raise exception 'Supplier is not eligible for reminder';
  end if;

  if v_dispatch.status not in ('sent','delivered','opened','delivery_delayed') then
    raise exception 'Dispatch is not eligible for reminder';
  end if;

  if v_dispatch.reminder_count >= 2 then
    raise exception 'Reminder limit reached';
  end if;

  if v_dispatch.sent_at is null or v_dispatch.sent_at > now()-interval '24 hours' then
    raise exception 'First reminder cooldown not reached';
  end if;

  if v_dispatch.last_reminder_at is not null
     and v_dispatch.last_reminder_at > now()-interval '24 hours' then
    raise exception 'Reminder cooldown not reached';
  end if;

  if exists (
    select 1 from public.buyer_rfq_email_suppressions x
    where x.email_normalized=v_supplier.supplier_email_normalized
  ) then
    raise exception 'Supplier email is suppressed';
  end if;

  select count(*)::integer into v_daily_reminders
  from public.buyer_rfq_dispatch_messages m
  where m.owner_user_id=v_user_id
    and m.message_kind='reminder'
    and m.created_at>=now()-interval '24 hours';

  if v_daily_reminders >= 100 then
    raise exception 'Daily reminder limit reached';
  end if;

  v_sequence := v_dispatch.reminder_count + 1;

  insert into public.buyer_rfq_dispatch_messages(
    dispatch_id,rfq_id,supplier_id,owner_user_id,message_kind,sequence,
    idempotency_key,status
  ) values (
    v_dispatch.id,v_dispatch.rfq_id,v_dispatch.supplier_id,v_dispatch.owner_user_id,
    'reminder',v_sequence,p_idempotency_key,'queued'
  )
  on conflict (idempotency_key) do update
  set status=case
        when public.buyer_rfq_dispatch_messages.status='failed' then 'queued'
        else public.buyer_rfq_dispatch_messages.status
      end,
      last_error=case
        when public.buyer_rfq_dispatch_messages.status='failed' then null
        else public.buyer_rfq_dispatch_messages.last_error
      end,
      updated_at=now();

  return jsonb_build_object(
    'dispatch_id',v_dispatch.id,
    'supplier_id',v_dispatch.supplier_id,
    'attempt_count',v_dispatch.attempt_count,
    'reminder_sequence',v_sequence,
    'status','queued'
  );
end;
$$;

create or replace function private.rfqh3_mark_reminder_result_impl(
  p_dispatch_id uuid,
  p_idempotency_key text,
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
  v_message public.buyer_rfq_dispatch_messages%rowtype;
begin
  if v_user_id is null then
    raise exception 'Authenticated user required' using errcode='42501';
  end if;

  select * into v_dispatch
  from public.buyer_rfq_dispatches d
  where d.id=p_dispatch_id and d.owner_user_id=v_user_id
  for update;

  if not found then
    raise exception 'Dispatch not found or not owned by caller' using errcode='42501';
  end if;
  perform private.super_ai1_c2_require_legacy(v_dispatch.rfq_id);

  select * into v_message
  from public.buyer_rfq_dispatch_messages m
  where m.dispatch_id=p_dispatch_id
    and m.idempotency_key=p_idempotency_key
    and m.message_kind='reminder'
  for update;

  if not found then
    raise exception 'Prepared reminder not found';
  end if;

  if p_success then
    if nullif(btrim(coalesce(p_provider_message_id,'')),'') is null then
      raise exception 'Provider message ID required on successful reminder';
    end if;

    update public.buyer_rfq_dispatch_messages
    set provider_message_id=p_provider_message_id,
        status='sent',
        sent_at=coalesce(sent_at,now()),
        last_error=null,
        updated_at=now()
    where id=v_message.id;

    update public.buyer_rfq_dispatches
    set reminder_count=greatest(reminder_count,v_message.sequence),
        last_reminder_at=now(),
        last_error=null,
        updated_at=now()
    where id=p_dispatch_id;

    perform private.rfqh3_log_event(
      v_dispatch.rfq_id,v_dispatch.supplier_id,v_dispatch.owner_user_id,
      v_dispatch.organization_id,'reminder_sent',
      jsonb_build_object(
        'dispatch_id',v_dispatch.id,
        'provider_message_id',p_provider_message_id,
        'reminder_sequence',v_message.sequence
      ),
      v_user_id
    );
  else
    update public.buyer_rfq_dispatch_messages
    set status='failed',
        last_error=left(coalesce(p_error,'Provider email error'),2000),
        updated_at=now()
    where id=v_message.id;

    update public.buyer_rfq_dispatches
    set last_error=left(coalesce(p_error,'Provider email error'),2000),
        updated_at=now()
    where id=p_dispatch_id;

    perform private.rfqh3_log_event(
      v_dispatch.rfq_id,v_dispatch.supplier_id,v_dispatch.owner_user_id,
      v_dispatch.organization_id,'reminder_failed',
      jsonb_build_object(
        'dispatch_id',v_dispatch.id,
        'reminder_sequence',v_message.sequence,
        'error',left(coalesce(p_error,'Provider email error'),500)
      ),
      v_user_id
    );
  end if;

  return jsonb_build_object(
    'dispatch_id',p_dispatch_id,
    'reminder_sequence',v_message.sequence,
    'status',case when p_success then 'sent' else 'failed' end
  );
end;
$$;

create or replace function private.rfqh6_buyer_post_impl(
  p_rfq_id uuid,
  p_supplier_id uuid,
  p_message_type text,
  p_body text,
  p_due_at timestamptz default null,
  p_counter_targets jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_user_id uuid:=auth.uid();
  v_campaign public.buyer_rfq_campaigns%rowtype;
  v_supplier public.buyer_rfq_suppliers%rowtype;
  v_dispatch public.buyer_rfq_dispatches%rowtype;
  v_thread public.buyer_rfq_negotiation_threads%rowtype;
  v_message public.buyer_rfq_negotiation_messages%rowtype;
  v_body text;
  v_target jsonb;
  v_line public.buyer_distinta_lines%rowtype;
  v_basis text;
  v_value numeric;
  v_norm_t numeric;
  v_norm_m numeric;
  v_request_type text;
  v_next_status text;
  v_next_round integer;
  v_target_count integer:=0;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode='42501';
  end if;

  if p_message_type not in('message','clarification','revision_request','counter_target','bafo_request') then
    raise exception 'Invalid negotiation message type';
  end if;

  if jsonb_typeof(coalesce(p_counter_targets,'[]'::jsonb))<>'array' then
    raise exception 'Counter targets must be an array';
  end if;

  if jsonb_array_length(coalesce(p_counter_targets,'[]'::jsonb))>200 then
    raise exception 'Too many counter targets';
  end if;

  select * into v_campaign
  from public.buyer_rfq_campaigns r
  where r.id=p_rfq_id
    and r.owner_user_id=v_user_id
  for update;

  if not found then
    raise exception 'RFQ not found or not accessible' using errcode='42501';
  end if;
  perform private.super_ai1_c2_require_legacy(p_rfq_id);

  if v_campaign.status not in('launched','collecting') then
    raise exception 'RFQ is not open for negotiation';
  end if;

  select * into v_supplier
  from public.buyer_rfq_suppliers s
  where s.id=p_supplier_id
    and s.rfq_id=p_rfq_id
    and s.owner_user_id=v_user_id;

  if not found then
    raise exception 'Supplier not found or not accessible' using errcode='42501';
  end if;

  if v_supplier.status in('declined','cancelled','bounced','complained') then
    raise exception 'Supplier is not available for negotiation';
  end if;

  select * into v_dispatch
  from public.buyer_rfq_dispatches d
  where d.rfq_id=p_rfq_id
    and d.supplier_id=p_supplier_id
    and d.owner_user_id=v_user_id
    and d.status not in('cancelled','failed','bounced','complained')
  order by d.created_at desc
  limit 1;

  if not found then
    raise exception 'Active supplier dispatch not found';
  end if;

  v_body:=left(btrim(coalesce(p_body,'')),4000);
  if v_body='' then
    v_body:=case p_message_type
      when 'clarification' then 'Richiesta di chiarimento.'
      when 'revision_request' then 'Ti chiediamo di inviare una revisione della tua offerta.'
      when 'counter_target' then 'Ti proponiamo i counter target indicati per le righe selezionate.'
      when 'bafo_request' then 'Ti chiediamo la tua Best & Final Offer.'
      else null
    end;
  end if;

  if v_body is null or v_body='' then
    raise exception 'Message body is required';
  end if;

  if p_due_at is not null then
    if p_due_at<=now() then raise exception 'Negotiation deadline must be in the future'; end if;
    if p_due_at>now()+interval '90 days' then raise exception 'Negotiation deadline is too far in the future'; end if;
  end if;

  if p_message_type='bafo_request' and p_due_at is null then
    raise exception 'BAFO deadline is required';
  end if;

  if p_message_type='counter_target' and jsonb_array_length(coalesce(p_counter_targets,'[]'::jsonb))=0 then
    raise exception 'Counter target requires at least one line';
  end if;

  if p_message_type not in('counter_target','bafo_request')
    and jsonb_array_length(coalesce(p_counter_targets,'[]'::jsonb))>0 then
    raise exception 'Counter targets are only allowed for counter-target or BAFO requests';
  end if;

  select * into v_thread
  from public.buyer_rfq_negotiation_threads t
  where t.dispatch_id=v_dispatch.id
  for update;

  if not found then
    insert into public.buyer_rfq_negotiation_threads(
      rfq_id,supplier_id,dispatch_id,owner_user_id,organization_id
    ) values(
      p_rfq_id,p_supplier_id,v_dispatch.id,v_user_id,v_campaign.organization_id
    )
    returning * into v_thread;
  elsif v_thread.status='closed' then
    raise exception 'Negotiation thread is closed';
  end if;

  if (
    select count(*)
    from public.buyer_rfq_negotiation_messages m
    where m.thread_id=v_thread.id
      and m.sender_role='buyer'
      and m.created_at>=now()-interval '24 hours'
  )>=30 then
    raise exception 'Negotiation message daily limit reached';
  end if;

  v_request_type:=case p_message_type
    when 'clarification' then 'clarification'
    when 'revision_request' then 'revision'
    when 'counter_target' then 'counter_target'
    when 'bafo_request' then 'bafo'
    else null
  end;

  v_next_status:=case when p_message_type='bafo_request' then 'bafo_requested' else 'awaiting_supplier' end;
  v_next_round:=v_thread.round_no+case when v_request_type is null then 0 else 1 end;

  insert into public.buyer_rfq_negotiation_messages(
    thread_id,rfq_id,supplier_id,owner_user_id,organization_id,
    sender_role,actor_user_id,message_type,round_no,body,request_due_at,
    notification_status
  ) values(
    v_thread.id,p_rfq_id,p_supplier_id,v_user_id,v_campaign.organization_id,
    'buyer',v_user_id,p_message_type,v_next_round,v_body,p_due_at,'pending'
  )
  returning * into v_message;

  if jsonb_array_length(coalesce(p_counter_targets,'[]'::jsonb))>0 then
    for v_target in select value from jsonb_array_elements(p_counter_targets)
    loop
      select * into v_line
      from public.buyer_distinta_lines l
      where l.id=nullif(v_target->>'line_id','')::uuid
        and l.distinta_id=v_campaign.source_distinta_id;

      if not found then
        raise exception 'Counter target line does not belong to this RFQ';
      end if;

      v_basis:=nullif(v_target->>'basis','');
      v_value:=nullif(v_target->>'value','')::numeric;

      if v_basis not in('eur_t','eur_m') then
        raise exception 'Invalid counter target basis';
      end if;
      if v_value is null or v_value<=0 then
        raise exception 'Counter target must be positive';
      end if;
      if v_line.weight_kg_m<=0 then
        raise exception 'Line weight must be positive';
      end if;

      if v_basis='eur_t' then
        v_norm_t:=v_value;
        v_norm_m:=v_value*v_line.weight_kg_m/1000;
      else
        v_norm_m:=v_value;
        v_norm_t:=v_value*1000/v_line.weight_kg_m;
      end if;

      insert into public.buyer_rfq_negotiation_targets(
        thread_id,message_id,rfq_line_id,target_basis,target_value,
        normalized_eur_t,normalized_eur_m
      ) values(
        v_thread.id,v_message.id,v_line.id,v_basis,v_value,v_norm_t,v_norm_m
      );
      v_target_count:=v_target_count+1;
    end loop;
  end if;

  update public.buyer_rfq_negotiation_threads
  set
    status=v_next_status,
    active_request_type=v_request_type,
    request_due_at=p_due_at,
    active_request_at=case when v_request_type is null then active_request_at else now() end,
    round_no=v_next_round,
    reminder_count=case when v_request_type is null then reminder_count else 0 end,
    last_reminder_at=case when v_request_type is null then last_reminder_at else null end,
    last_message_at=now(),
    last_buyer_message_at=now(),
    updated_at=now()
  where id=v_thread.id
  returning * into v_thread;

  if p_due_at is not null and (v_campaign.due_at is null or p_due_at>v_campaign.due_at) then
    update public.buyer_rfq_campaigns
    set due_at=p_due_at,updated_at=now()
    where id=p_rfq_id;
  end if;

  perform private.rfqh3_log_event(
    p_rfq_id,p_supplier_id,v_user_id,v_campaign.organization_id,
    case p_message_type
      when 'bafo_request' then 'negotiation_bafo_requested'
      when 'counter_target' then 'negotiation_counter_target_sent'
      when 'revision_request' then 'negotiation_revision_requested'
      when 'clarification' then 'negotiation_clarification_requested'
      else 'negotiation_buyer_message'
    end,
    jsonb_build_object(
      'thread_id',v_thread.id,
      'message_id',v_message.id,
      'round_no',v_next_round,
      'due_at',p_due_at,
      'counter_target_count',v_target_count
    ),
    v_user_id
  );

  return jsonb_build_object(
    'thread_id',v_thread.id,
    'message_id',v_message.id,
    'status',v_thread.status,
    'round_no',v_thread.round_no,
    'request_due_at',v_thread.request_due_at
  );
end;
$$;

create or replace function private.rfqh6_prepare_reminder_impl(p_thread_id uuid)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_user_id uuid:=auth.uid();
  v_thread public.buyer_rfq_negotiation_threads%rowtype;
  v_message public.buyer_rfq_negotiation_messages%rowtype;
  v_body text;
  v_anchor timestamptz;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode='42501';
  end if;

  select * into v_thread
  from public.buyer_rfq_negotiation_threads t
  where t.id=p_thread_id
    and t.owner_user_id=v_user_id
  for update;

  if not found then
    raise exception 'Negotiation thread not found or not accessible' using errcode='42501';
  end if;
  perform private.super_ai1_c2_require_legacy(v_thread.rfq_id);

  if v_thread.status not in('awaiting_supplier','bafo_requested')
    or v_thread.active_request_type is null then
    raise exception 'No supplier action is currently pending';
  end if;

  if v_thread.reminder_count>=2 then
    raise exception 'Negotiation reminder limit reached';
  end if;

  v_anchor:=coalesce(v_thread.last_reminder_at,v_thread.active_request_at,v_thread.last_buyer_message_at,v_thread.created_at);
  if v_anchor>now()-interval '24 hours' then
    raise exception 'Negotiation reminder cooldown not reached';
  end if;

  v_body:=case v_thread.active_request_type
    when 'bafo' then 'Promemoria: attendiamo la tua Best & Final Offer.'
    when 'revision' then 'Promemoria: attendiamo la revisione della tua offerta.'
    when 'counter_target' then 'Promemoria: attendiamo un riscontro sui counter target condivisi.'
    else 'Promemoria: attendiamo un riscontro al chiarimento richiesto.'
  end;

  insert into public.buyer_rfq_negotiation_messages(
    thread_id,rfq_id,supplier_id,owner_user_id,organization_id,
    sender_role,actor_user_id,message_type,round_no,body,request_due_at,
    notification_status
  ) values(
    v_thread.id,v_thread.rfq_id,v_thread.supplier_id,v_thread.owner_user_id,v_thread.organization_id,
    'buyer',v_user_id,'reminder',v_thread.round_no,v_body,v_thread.request_due_at,'pending'
  )
  returning * into v_message;

  update public.buyer_rfq_negotiation_threads
  set reminder_count=reminder_count+1,last_reminder_at=now(),
      last_message_at=now(),last_buyer_message_at=now(),updated_at=now()
  where id=v_thread.id
  returning * into v_thread;

  perform private.rfqh3_log_event(
    v_thread.rfq_id,v_thread.supplier_id,v_thread.owner_user_id,v_thread.organization_id,
    'negotiation_reminder_sent',
    jsonb_build_object(
      'thread_id',v_thread.id,
      'message_id',v_message.id,
      'reminder_count',v_thread.reminder_count,
      'request_type',v_thread.active_request_type
    ),
    v_user_id
  );

  return jsonb_build_object(
    'thread_id',v_thread.id,
    'message_id',v_message.id,
    'rfq_id',v_thread.rfq_id,
    'supplier_id',v_thread.supplier_id,
    'reminder_count',v_thread.reminder_count
  );
end;
$$;

create or replace function private.rfqh6_mark_notification_impl(
  p_message_id uuid,
  p_status text,
  p_provider_message_id text default null,
  p_error text default null
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_user_id uuid:=auth.uid();
  v_message public.buyer_rfq_negotiation_messages%rowtype;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode='42501';
  end if;

  if p_status not in('sent','failed','skipped') then
    raise exception 'Invalid notification result';
  end if;

  select * into v_message
  from public.buyer_rfq_negotiation_messages m
  where m.id=p_message_id
    and m.owner_user_id=v_user_id
    and m.sender_role='buyer'
  for update;

  if not found then
    raise exception 'Negotiation message not found or not accessible' using errcode='42501';
  end if;
  perform private.super_ai1_c2_require_legacy(v_message.rfq_id);

  if exists(select 1 from rfqh_assisted_private.delivery_reservations where message_id=p_message_id)
  then raise exception 'ASSISTED_LEGACY_MARK_DENIED' using errcode='42501'; end if;
  update public.buyer_rfq_negotiation_messages
  set notification_status=p_status,
      notification_provider_message_id=case when p_status='sent' then nullif(p_provider_message_id,'') else null end,
      notification_error=case when p_status='failed' then left(coalesce(p_error,'Notification failed'),1000) else null end,
      notified_at=case when p_status in('sent','skipped') then now() else null end
  where id=p_message_id
  returning * into v_message;

  return jsonb_build_object(
    'message_id',v_message.id,
    'notification_status',v_message.notification_status
  );
end;
$$;

create or replace function private.rfqh3_ingest_resend_event_impl(
  p_db_secret text,p_event_id text,p_event_type text,p_provider_message_id text,
  p_payload jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_expected_hash text;
  v_dispatch public.buyer_rfq_dispatches%rowtype;
  v_email text;
  v_event_type text:=lower(btrim(coalesce(p_event_type,'')));
  v_inserted_event_id uuid;
begin
  select c.webhook_db_secret_sha256 into v_expected_hash
  from private.rfqh3_config c where c.singleton=true;

  if v_expected_hash is null
     or encode(extensions.digest(coalesce(p_db_secret,''),'sha256'),'hex')<>v_expected_hash
  then raise exception 'Invalid webhook database secret' using errcode='42501'; end if;

  if nullif(btrim(coalesce(p_event_id,'')),'') is null then raise exception 'Webhook event ID required'; end if;

  insert into public.buyer_rfq_webhook_events(
    provider_event_id,provider_message_id,event_type,payload
  ) values (
    p_event_id,nullif(btrim(coalesce(p_provider_message_id,'')),''),v_event_type,coalesce(p_payload,'{}'::jsonb)
  )
  on conflict (provider_event_id) do nothing
  returning id into v_inserted_event_id;

  if v_inserted_event_id is null then return jsonb_build_object('ok',true,'duplicate',true); end if;

  select d.* into v_dispatch from public.buyer_rfq_dispatches d
  where d.provider_message_id=p_provider_message_id limit 1;

  if not found then return jsonb_build_object('ok',true,'matched',false); end if;
  perform private.super_ai1_c2_require_legacy(v_dispatch.rfq_id);

  select s.supplier_email_normalized into v_email
  from public.buyer_rfq_suppliers s where s.id=v_dispatch.supplier_id;

  if v_event_type='email.delivered' then
    update public.buyer_rfq_dispatches
    set status=case when status='opened' then status else 'delivered' end,
        delivered_at=coalesce(delivered_at,now()),updated_at=now()
    where id=v_dispatch.id;
    update public.buyer_rfq_suppliers
    set status=case when status='opened' then status else 'delivered' end,
        delivered_at=coalesce(delivered_at,now()),updated_at=now()
    where id=v_dispatch.supplier_id;
  elsif v_event_type='email.delivery_delayed' then
    update public.buyer_rfq_dispatches
    set status=case when status='opened' then status else 'delivery_delayed' end,updated_at=now()
    where id=v_dispatch.id;
  elsif v_event_type='email.bounced' then
    update public.buyer_rfq_dispatches set status='bounced',bounced_at=coalesce(bounced_at,now()),updated_at=now()
    where id=v_dispatch.id;
    update public.buyer_rfq_suppliers set status='bounced',updated_at=now() where id=v_dispatch.supplier_id;
    if v_email is not null then
      insert into public.buyer_rfq_email_suppressions(email_normalized,reason,provider,first_event_id)
      values (v_email,'hard_bounce','resend',p_event_id)
      on conflict (email_normalized) do update set reason='hard_bounce',updated_at=now();
    end if;
  elsif v_event_type='email.complained' then
    update public.buyer_rfq_dispatches
    set status='complained',complained_at=coalesce(complained_at,now()),updated_at=now()
    where id=v_dispatch.id;
    update public.buyer_rfq_suppliers set status='complained',updated_at=now() where id=v_dispatch.supplier_id;
    if v_email is not null then
      insert into public.buyer_rfq_email_suppressions(email_normalized,reason,provider,first_event_id)
      values (v_email,'complaint','resend',p_event_id)
      on conflict (email_normalized) do update set reason='complaint',updated_at=now();
    end if;
  end if;

  update public.buyer_rfq_webhook_events
  set matched_dispatch_id=v_dispatch.id,processed=true,processed_at=now()
  where id=v_inserted_event_id;

  perform private.rfqh3_log_event(
    v_dispatch.rfq_id,v_dispatch.supplier_id,v_dispatch.owner_user_id,v_dispatch.organization_id,
    replace(v_event_type,'.','_'),
    jsonb_build_object('dispatch_id',v_dispatch.id,'provider_message_id',p_provider_message_id,'provider_event_id',p_event_id),
    null
  );

  return jsonb_build_object('ok',true,'matched',true,'dispatch_id',v_dispatch.id,'event_type',v_event_type);
end;
$$;

create or replace function rfqh_secure.rfqh3_ingest_resend_event_impl(
  p_db_secret text,
  p_event_id text,
  p_event_type text,
  p_provider_message_id text,
  p_payload jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_expected_hash text;
  v_dispatch public.buyer_rfq_dispatches%rowtype;
  v_message public.buyer_rfq_dispatch_messages%rowtype;
  v_email text;
  v_event_type text:=lower(btrim(coalesce(p_event_type,'')));
  v_inserted_event_id uuid;
  v_is_negotiation boolean:=false;
begin
  select c.webhook_db_secret_sha256 into v_expected_hash
  from private.rfqh3_config c where c.singleton=true;

  if v_expected_hash is null
     or encode(extensions.digest(coalesce(p_db_secret,''),'sha256'),'hex')<>v_expected_hash
  then
    raise exception 'Invalid webhook database secret' using errcode='42501';
  end if;

  -- Signed assisted events must never be downgraded to legacy routing.
  if p_payload#>'{data,tags,sss_negotiation_v1}' is not null
    or exists(select 1 from rfqh_assisted_private.transport_intents i where i.acknowledged_provider_id::text=p_provider_message_id)
    or exists(select 1 from rfqh_assisted_private.transport_event_receipts e where e.provider_id::text=p_provider_message_id)
  then return jsonb_build_object('ok',true,'ignored',true,'assisted',true); end if;
  if nullif(btrim(coalesce(p_event_id,'')),'') is null then
    raise exception 'Webhook event ID required';
  end if;

  insert into public.buyer_rfq_webhook_events(
    provider_event_id,provider_message_id,event_type,payload
  ) values (
    p_event_id,nullif(btrim(coalesce(p_provider_message_id,'')),''),v_event_type,
    coalesce(p_payload,'{}'::jsonb)
  )
  on conflict (provider_event_id) do nothing
  returning id into v_inserted_event_id;

  if v_inserted_event_id is null then
    return jsonb_build_object('ok',true,'duplicate',true);
  end if;

  select * into v_message
  from public.buyer_rfq_dispatch_messages m
  where m.provider_message_id=p_provider_message_id
  limit 1;

  if found then
    v_is_negotiation:=v_message.message_kind='negotiation';
    select * into v_dispatch
    from public.buyer_rfq_dispatches d
    where d.id=v_message.dispatch_id;
  else
    select * into v_dispatch
    from public.buyer_rfq_dispatches d
    where d.provider_message_id=p_provider_message_id
    limit 1;
  end if;

  if not found then
    return jsonb_build_object('ok',true,'matched',false);
  end if;
  perform private.super_ai1_c2_require_legacy(v_dispatch.rfq_id);

  select s.supplier_email_normalized into v_email
  from public.buyer_rfq_suppliers s
  where s.id=v_dispatch.supplier_id;

  if v_event_type='email.sent' then
    if v_message.id is not null then
      update public.buyer_rfq_dispatch_messages
      set status='sent',sent_at=coalesce(sent_at,now()),updated_at=now()
      where id=v_message.id;
    end if;

  elsif v_event_type='email.delivered' then
    if v_message.id is not null then
      update public.buyer_rfq_dispatch_messages
      set status='delivered',delivered_at=coalesce(delivered_at,now()),updated_at=now()
      where id=v_message.id;
    end if;

    if not v_is_negotiation then
      update public.buyer_rfq_dispatches
      set status=case when status='opened' then status else 'delivered' end,
          delivered_at=coalesce(delivered_at,now()),updated_at=now()
      where id=v_dispatch.id;

      update public.buyer_rfq_suppliers
      set status=case when status='opened' then status else 'delivered' end,
          delivered_at=coalesce(delivered_at,now()),updated_at=now()
      where id=v_dispatch.supplier_id
        and status in ('sent','delivered','opened');
    end if;

  elsif v_event_type='email.delivery_delayed' then
    if v_message.id is not null then
      update public.buyer_rfq_dispatch_messages
      set status='delivery_delayed',updated_at=now()
      where id=v_message.id;
    end if;

    if not v_is_negotiation then
      update public.buyer_rfq_dispatches
      set status=case when status='opened' then status else 'delivery_delayed' end,
          updated_at=now()
      where id=v_dispatch.id;
    else
      update public.buyer_rfq_dispatches
      set last_error='email.delivery_delayed',updated_at=now()
      where id=v_dispatch.id;
    end if;

  elsif v_event_type='email.bounced' then
    if v_message.id is not null then
      update public.buyer_rfq_dispatch_messages
      set status='bounced',bounced_at=coalesce(bounced_at,now()),updated_at=now()
      where id=v_message.id;
    end if;

    update public.buyer_rfq_dispatches
    set status=case
          when v_is_negotiation and status in('responded','declined') then status
          else 'bounced'
        end,
        bounced_at=coalesce(bounced_at,now()),
        last_error=case when v_is_negotiation then 'email.bounced' else last_error end,
        updated_at=now()
    where id=v_dispatch.id;

    update public.buyer_rfq_suppliers
    set status=case
          when v_is_negotiation and status in('responded','declined','awarded') then status
          else 'bounced'
        end,
        last_error=case when v_is_negotiation then 'email.bounced' else last_error end,
        updated_at=now()
    where id=v_dispatch.supplier_id;

    if v_email is not null then
      insert into public.buyer_rfq_email_suppressions(
        email_normalized,reason,provider,first_event_id
      ) values (v_email,'hard_bounce','resend',p_event_id)
      on conflict (email_normalized) do update
      set reason='hard_bounce',updated_at=now();
    end if;

  elsif v_event_type='email.complained' then
    if v_message.id is not null then
      update public.buyer_rfq_dispatch_messages
      set status='complained',complained_at=coalesce(complained_at,now()),updated_at=now()
      where id=v_message.id;
    end if;

    update public.buyer_rfq_dispatches
    set status=case
          when v_is_negotiation and status in('responded','declined') then status
          else 'complained'
        end,
        complained_at=coalesce(complained_at,now()),
        last_error=case when v_is_negotiation then 'email.complained' else last_error end,
        updated_at=now()
    where id=v_dispatch.id;

    update public.buyer_rfq_suppliers
    set status=case
          when v_is_negotiation and status in('responded','declined','awarded') then status
          else 'complained'
        end,
        last_error=case when v_is_negotiation then 'email.complained' else last_error end,
        updated_at=now()
    where id=v_dispatch.supplier_id;

    if v_email is not null then
      insert into public.buyer_rfq_email_suppressions(
        email_normalized,reason,provider,first_event_id
      ) values (v_email,'complaint','resend',p_event_id)
      on conflict (email_normalized) do update
      set reason='complaint',updated_at=now();
    end if;

  elsif v_event_type in ('email.failed','email.suppressed') then
    if v_message.id is not null then
      update public.buyer_rfq_dispatch_messages
      set status='failed',last_error=v_event_type,updated_at=now()
      where id=v_message.id;
    end if;

    if v_message.id is null or v_message.message_kind='invite' then
      update public.buyer_rfq_dispatches
      set status='failed',last_error=v_event_type,updated_at=now()
      where id=v_dispatch.id;

      update public.buyer_rfq_suppliers
      set status='failed',last_error=v_event_type,updated_at=now()
      where id=v_dispatch.supplier_id
        and status not in ('responded','declined','awarded');
    else
      update public.buyer_rfq_dispatches
      set last_error=v_event_type,updated_at=now()
      where id=v_dispatch.id;
    end if;
  end if;

  update public.buyer_rfq_webhook_events
  set matched_dispatch_id=v_dispatch.id,processed=true,processed_at=now()
  where id=v_inserted_event_id;

  perform private.rfqh3_log_event(
    v_dispatch.rfq_id,v_dispatch.supplier_id,v_dispatch.owner_user_id,v_dispatch.organization_id,
    replace(v_event_type,'.','_'),
    jsonb_build_object(
      'dispatch_id',v_dispatch.id,
      'message_id',v_message.id,
      'message_kind',v_message.message_kind,
      'provider_message_id',p_provider_message_id,
      'provider_event_id',p_event_id
    ),
    null
  );

  return jsonb_build_object(
    'ok',true,'matched',true,'dispatch_id',v_dispatch.id,'event_type',v_event_type
  );
end;
$$;

create or replace function rfqh_assisted_private.require_rfq(p_secret text,p_rfq uuid)
returns uuid language plpgsql security definer set search_path='' set lock_timeout='1500ms' as $fn$
declare org uuid;
begin
  perform rfqh_assisted_private.require_secret(p_secret);
  select organization_id into org from public.buyer_rfq_campaigns where id=p_rfq and owner_user_id=auth.uid();
  if not found then raise exception 'ASSISTED_SCOPE' using errcode='42501'; end if;
  perform private.super_ai1_c2_require_legacy(p_rfq);
  perform rfqh_assisted_private.require_access(org);
  return org;
end
$fn$;

create or replace function rfqh_assisted_private.record_ack(p_operation uuid,p_lease uuid,p_hash text,p_provider uuid)
returns jsonb language plpgsql set search_path='' set lock_timeout='1500ms' as $fn$
declare i rfqh_assisted_private.transport_intents%rowtype;
begin
  select * into i from rfqh_assisted_private.transport_intents x where x.operation_id=p_operation for update nowait;
  if not found or i.post_authorized_at is null or i.lease_id is distinct from p_lease or i.payload_hash is distinct from p_hash or p_provider is null
  then raise exception 'C5D2B3_ACK_SCOPE' using errcode='22023'; end if;
  perform private.super_ai1_c2_require_legacy((select g.rfq_id from rfqh_assisted_private.review_grants g where g.operation_id=p_operation));
  if i.acknowledged_provider_id is not null and i.acknowledged_provider_id<>p_provider
  then raise exception 'C5D2B3_ACK_MISMATCH' using errcode='22023'; end if;
  if i.acknowledged_provider_id is null then
    update rfqh_assisted_private.transport_intents set acknowledged_provider_id=p_provider where operation_id=p_operation;
  end if;
  return jsonb_build_object('duplicate',i.acknowledged_provider_id is not null,'notificationAllowed',false);
end
$fn$;

create or replace function rfqh_assisted_private.record_observation(p_operation uuid,p_event_id text,p_event jsonb)
returns jsonb language plpgsql set search_path='' set timezone='UTC' set lock_timeout='1500ms' as $fn$
declare i rfqh_assisted_private.transport_intents%rowtype; prior rfqh_assisted_private.transport_event_receipts%rowtype;
  kind text; provider_id uuid; occurred bigint; digest text; inserted integer;
begin
  select * into i from rfqh_assisted_private.transport_intents x where x.operation_id=p_operation for update nowait;
  if not found or i.post_authorized_at is null then raise exception 'C5D2B3_SCOPE' using errcode='42501'; end if;
  perform private.super_ai1_c2_require_legacy((select g.rfq_id from rfqh_assisted_private.review_grants g where g.operation_id=p_operation));
  if p_event_id is null or length(p_event_id) not between 1 and 200 or p_event_id ~ '[[:cntrl:]]'
    or jsonb_typeof(p_event) is distinct from 'object'
    or jsonb_typeof(p_event->'data') is distinct from 'object'
    or jsonb_typeof(p_event->'created_at') is distinct from 'string'
  then raise exception 'C5D2B3_EVENT' using errcode='22023'; end if;
  kind:=case p_event->>'type' when 'email.sent' then 'accepted' when 'email.delivery_delayed' then 'delayed'
    when 'email.delivered' then 'delivered' when 'email.bounced' then 'bounced' when 'email.complained' then 'complained'
    when 'email.failed' then 'failed' when 'email.suppressed' then 'suppressed' else null end;
  if kind is null or (p_event#>>'{data,email_id}') is null
    or (p_event#>>'{data,email_id}') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
    or p_event#>'{data,to}' is distinct from jsonb_build_array(i.intent#>>'{identity,recipient}')
    or p_event#>>'{data,from}' is distinct from i.intent->>'from'
    or p_event#>>'{data,subject}' is distinct from i.intent->>'subject'
    or p_event#>>'{data,tags,sss_negotiation_v1}' is distinct from i.correlation
  then raise exception 'C5D2B3_EVENT_SCOPE' using errcode='22023'; end if;
  provider_id:=(p_event#>>'{data,email_id}')::uuid;
  occurred:=floor(extract(epoch from (p_event->>'created_at')::timestamptz)*1000)::bigint;
  if occurred is null or occurred<i.prepared_at_ms then raise exception 'C5D2B3_EVENT_TIME' using errcode='22023'; end if;
  digest:=pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p_event::text,'UTF8')),'hex');
  insert into rfqh_assisted_private.transport_event_receipts(event_id,operation_id,provider_id,event_kind,occurred_at_ms,event_hash)
  values(p_event_id,p_operation,provider_id,kind,occurred,digest) on conflict(event_id) do nothing;
  get diagnostics inserted=row_count;
  if inserted=0 then
    select * into prior from rfqh_assisted_private.transport_event_receipts x where x.event_id=p_event_id;
    if not found or prior.operation_id<>p_operation or prior.event_hash<>digest
    then raise exception 'C5D2B3_EVENT_REPLAY_MISMATCH' using errcode='22023'; end if;
  end if;
  return jsonb_build_object('duplicate',inserted=0,'notificationAllowed',false);
end
$fn$;

create or replace function rfqh_assisted_private.reconcile(p_operation uuid)
returns text language plpgsql security definer set search_path='' set lock_timeout='1500ms' as $fn$
declare i rfqh_assisted_private.transport_intents%rowtype; r rfqh_assisted_private.delivery_reservations%rowtype;
  ids uuid[]; provider uuid; kinds text[]; outcome text; failed_count integer;
begin
  select * into i from rfqh_assisted_private.transport_intents where operation_id=p_operation for update nowait;
  if not found then raise exception 'ASSISTED_RECEIPT_SCOPE' using errcode='42501'; end if;
  select * into r from rfqh_assisted_private.delivery_reservations where operation_id=p_operation for update nowait;
  if not found then raise exception 'ASSISTED_RECEIPT_SCOPE' using errcode='42501'; end if;
  perform private.super_ai1_c2_require_legacy((select g.rfq_id from rfqh_assisted_private.review_grants g where g.operation_id=p_operation));
  select array_agg(distinct v) into ids from (
    select i.acknowledged_provider_id as v where i.acknowledged_provider_id is not null
    union all select e.provider_id from rfqh_assisted_private.transport_event_receipts e where e.operation_id=p_operation
  ) p;
  select coalesce(array_agg(distinct e.event_kind),array[]::text[]) into kinds from rfqh_assisted_private.transport_event_receipts e where e.operation_id=p_operation;
  provider:=ids[1];
  failed_count:=cardinality(array(select unnest(kinds) intersect select unnest(array['bounced','failed','suppressed'])));
  if coalesce(cardinality(ids),0)>1 or (not ('complained'=any(kinds)) and
    (failed_count>1 or (failed_count>0 and 'delivered'=any(kinds))))
    or (provider is not null and exists(select 1 from public.buyer_rfq_dispatch_messages where provider_message_id=provider::text and id<>r.ledger_id))
  then outcome:='conflict';
  elsif 'complained'=any(kinds) then outcome:='complained';
  elsif 'bounced'=any(kinds) then outcome:='bounced';
  elsif 'failed'=any(kinds) then outcome:='failed';
  elsif 'suppressed'=any(kinds) then outcome:='suppressed';
  elsif 'delivered'=any(kinds) then outcome:='delivered';
  elsif 'delayed'=any(kinds) then outcome:='delayed';
  elsif 'accepted'=any(kinds) or i.acknowledged_provider_id is not null then outcome:='accepted';
  else outcome:='uncertain'; end if;

  -- Never suppress a newly edited mailbox: use the immutable envelope.
  if 'complained'=any(kinds) or 'bounced'=any(kinds) then
    insert into public.buyer_rfq_email_suppressions(email_normalized,reason,provider,first_event_id)
    values(r.projection->>'recipient',case when 'complained'=any(kinds) then 'complaint' else 'hard_bounce' end,'resend',
      (select e.event_id from rfqh_assisted_private.transport_event_receipts e where e.operation_id=p_operation and e.event_kind in ('complained','bounced') order by e.created_at limit 1))
    on conflict(email_normalized) do update set
      reason=case when buyer_rfq_email_suppressions.reason in ('opt_out','complaint') then buyer_rfq_email_suppressions.reason else excluded.reason end,
      updated_at=clock_timestamp();
  end if;
  if outcome not in ('conflict','uncertain') and provider is not null then
    begin
      update public.buyer_rfq_negotiation_messages set
        notification_status=case when outcome in ('bounced','complained','failed','suppressed') then 'failed' else 'sent' end,
        notification_provider_message_id=provider::text,
        notification_error=case when outcome in ('bounced','complained','failed','suppressed') then 'ASSISTED_'||upper(outcome) else null end,
        notified_at=case when outcome in ('accepted','delivered','delayed') then coalesce(notified_at,clock_timestamp()) else notified_at end
        where id=r.message_id;
      update public.buyer_rfq_dispatch_messages set provider_message_id=provider::text,
        status=case outcome when 'accepted' then 'sent' when 'delayed' then 'delivery_delayed' when 'suppressed' then 'failed' else outcome end,
        sent_at=case when outcome in ('accepted','delivered','delayed') then coalesce(sent_at,clock_timestamp()) else sent_at end,
        delivered_at=case when outcome='delivered' then coalesce(delivered_at,clock_timestamp()) else delivered_at end,
        bounced_at=case when outcome='bounced' then coalesce(bounced_at,clock_timestamp()) else bounced_at end,
        complained_at=case when outcome='complained' then coalesce(complained_at,clock_timestamp()) else complained_at end,
        last_error=case when outcome in ('bounced','complained','failed','suppressed') then 'ASSISTED_'||upper(outcome) else null end,
        updated_at=clock_timestamp() where id=r.ledger_id;
    exception when unique_violation then outcome:='conflict'; end;
  end if;
  if outcome='conflict' then
    update public.buyer_rfq_dispatch_messages set last_error='ASSISTED_DELIVERY_CONFLICT',updated_at=clock_timestamp() where id=r.ledger_id;
  end if;
  update rfqh_assisted_private.transport_intents set delivery_state=outcome where operation_id=p_operation;
  return outcome;
end
$fn$;

create or replace function rfqh_secure.rfqh6_supplier_post_impl(
  p_token_hash text,
  p_body text
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_dispatch public.buyer_rfq_dispatches%rowtype;
  v_campaign public.buyer_rfq_campaigns%rowtype;
  v_thread public.buyer_rfq_negotiation_threads%rowtype;
  v_message public.buyer_rfq_negotiation_messages%rowtype;
  v_body text;
  v_next_status text;
begin
  v_body:=left(btrim(coalesce(p_body,'')),4000);
  if v_body='' then
    raise exception 'Message body is required';
  end if;

  select * into v_dispatch
  from public.buyer_rfq_dispatches d
  where d.token_hash=p_token_hash
    and d.status not in('cancelled','failed','bounced','complained','declined')
  limit 1;

  if not found then
    raise exception 'RFQ invite is not available' using errcode='42501';
  end if;
  perform private.super_ai1_c2_require_legacy(v_dispatch.rfq_id);

  select * into v_campaign
  from public.buyer_rfq_campaigns r
  where r.id=v_dispatch.rfq_id
  for update;

  if not found or v_campaign.status not in('launched','collecting') then
    raise exception 'RFQ is not open for negotiation';
  end if;

  select * into v_thread
  from public.buyer_rfq_negotiation_threads t
  where t.dispatch_id=v_dispatch.id
  for update;

  if not found then
    insert into public.buyer_rfq_negotiation_threads(
      rfq_id,supplier_id,dispatch_id,owner_user_id,organization_id,
      status,last_message_at,last_supplier_message_at
    ) values(
      v_dispatch.rfq_id,v_dispatch.supplier_id,v_dispatch.id,
      v_dispatch.owner_user_id,v_dispatch.organization_id,
      'awaiting_buyer',now(),now()
    )
    returning * into v_thread;
  elsif v_thread.status='closed' then
    raise exception 'Negotiation thread is closed';
  end if;

  if (
    select count(*)
    from public.buyer_rfq_negotiation_messages m
    where m.thread_id=v_thread.id
      and m.sender_role='supplier'
      and m.created_at>=now()-interval '1 hour'
  )>=10 then
    raise exception 'Negotiation message hourly limit reached';
  end if;

  v_next_status:=case
    when v_thread.active_request_type='bafo' then 'bafo_requested'
    when v_thread.active_request_type in('revision','counter_target') then 'awaiting_supplier'
    else 'awaiting_buyer'
  end;

  insert into public.buyer_rfq_negotiation_messages(
    thread_id,rfq_id,supplier_id,owner_user_id,organization_id,
    sender_role,message_type,round_no,body,request_due_at,notification_status
  ) values(
    v_thread.id,v_thread.rfq_id,v_thread.supplier_id,v_thread.owner_user_id,v_thread.organization_id,
    'supplier','message',v_thread.round_no,v_body,v_thread.request_due_at,'not_required'
  )
  returning * into v_message;

  update public.buyer_rfq_negotiation_threads
  set status=v_next_status,last_message_at=now(),last_supplier_message_at=now(),updated_at=now()
  where id=v_thread.id
  returning * into v_thread;

  perform private.rfqh3_log_event(
    v_thread.rfq_id,v_thread.supplier_id,v_thread.owner_user_id,v_thread.organization_id,
    'negotiation_supplier_message',
    jsonb_build_object(
      'thread_id',v_thread.id,
      'message_id',v_message.id,
      'round_no',v_thread.round_no
    ),
    null
  );

  return jsonb_build_object(
    'thread_id',v_thread.id,
    'message_id',v_message.id,
    'status',v_thread.status
  );
end;
$$;

create or replace function rfqh_secure.rfqh6_supplier_notification_context_impl(
  p_token_hash text
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_dispatch public.buyer_rfq_dispatches%rowtype;
  v_campaign public.buyer_rfq_campaigns%rowtype;
  v_supplier public.buyer_rfq_suppliers%rowtype;
  v_buyer_email text;
  v_organization_name text;
begin
  select * into v_dispatch
  from public.buyer_rfq_dispatches d
  where d.token_hash=p_token_hash
    and d.status not in('cancelled','failed','bounced','complained','declined')
  limit 1;

  if not found then
    return jsonb_build_object('valid',false);
  end if;
  perform private.super_ai1_c2_require_legacy(v_dispatch.rfq_id);

  select * into v_campaign
  from public.buyer_rfq_campaigns r
  where r.id=v_dispatch.rfq_id;

  if not found or v_campaign.status not in('launched','collecting') then
    return jsonb_build_object('valid',false);
  end if;

  select * into v_supplier
  from public.buyer_rfq_suppliers s
  where s.id=v_dispatch.supplier_id;

  select u.email into v_buyer_email
  from auth.users u
  where u.id=v_dispatch.owner_user_id;

  select o.name into v_organization_name
  from public.organizations o
  where o.id=v_dispatch.organization_id;

  return jsonb_build_object(
    'valid',true,
    'rfq_id',v_dispatch.rfq_id,
    'buyer_email',v_buyer_email,
    'buyer_organization_name',coalesce(v_organization_name,'Buyer Smart Steel Sales'),
    'supplier_name',v_supplier.supplier_name,
    'rfq_title',v_campaign.title
  );
end;
$$;


-- SOURCE super_ai1_c2a2_transport_preflight_candidate.sql GIT BLOB d5f09c2bb43bf56fd62318b48b2814f40676259b
-- B2.C2.A2 REVIEW ONLY. Install only after exact A1 fence in disposable CI.
-- No generic caller-controlled transport authority or service-role execution.
do $gate$ begin
  if current_database()<>'postgres' or current_user<>'postgres' or session_user<>'postgres'
    or to_regclass('private.super_ai1_c1_admissions') is null
    or to_regprocedure('private.super_ai1_c2_require_legacy(uuid)') is null
    or to_regprocedure('public.rfqh3_delivery_preflight(uuid,text,text,text)') is not null
    or to_regprocedure('public.rfqh6_delivery_preflight(uuid,uuid,text,text)') is not null
  then raise exception 'C2A2_BOUNDARY_REQUIRED' using errcode='55000'; end if;
end $gate$;

-- Reuse the installed private, source-verified delivery reader. The public
-- wrapper is invoker; the narrow private implementation independently
-- validates real session, owner, permanent routing pin, recipient and queue.
create function private.super_ai1_c2_rfqh3_preflight(p_dispatch uuid,p_recipient text,p_key text,p_kind text)
returns boolean language plpgsql volatile security definer
set search_path='' set lock_timeout='1500ms' as $fn$
declare rfq uuid;
begin
  perform private.super_ai1_e1b2_session();
  if p_kind is null or p_kind not in ('invite','reminder') or p_recipient is null or p_key is null then return false; end if;
  select d.rfq_id into rfq from public.buyer_rfq_dispatches d
    where d.id=p_dispatch and d.owner_user_id=auth.uid();
  if not found then return false; end if;
  perform private.super_ai1_c2_require_legacy(rfq);
  return coalesce(private.super_ai1_e1b2_delivery_preflight_impl(p_dispatch,p_recipient,p_key,p_kind),false);
exception when insufficient_privilege or lock_not_available or serialization_failure then return false;
end;
$fn$;
revoke all on function private.super_ai1_c2_rfqh3_preflight(uuid,text,text,text) from public,anon,authenticated,service_role;
grant execute on function private.super_ai1_c2_rfqh3_preflight(uuid,text,text,text) to authenticated;
create function public.rfqh3_delivery_preflight(p_dispatch_id uuid,p_recipient_email text,p_idempotency_key text,p_kind text)
returns boolean language sql volatile security invoker set search_path=''
as $$ select private.super_ai1_c2_rfqh3_preflight(p_dispatch_id,p_recipient_email,p_idempotency_key,p_kind); $$;
revoke all on function public.rfqh3_delivery_preflight(uuid,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.rfqh3_delivery_preflight(uuid,text,text,text) to authenticated;

-- Legacy negotiation notifications are tied to the exact pending message
-- and canonical delivery ledger. Assisted reservations cannot fall back.
create function private.super_ai1_c2_rfqh6_preflight(p_message uuid,p_dispatch uuid,p_recipient text,p_key text)
returns boolean language plpgsql volatile security definer
set search_path='' set lock_timeout='1500ms' as $fn$
declare rfq uuid;
begin
  perform private.super_ai1_e1b2_session();
  if p_message is null or p_dispatch is null or p_recipient is null
    or p_key is distinct from 'rfqh6-'||p_message::text then return false; end if;
  select m.rfq_id into rfq from public.buyer_rfq_negotiation_messages m
    where m.id=p_message and m.owner_user_id=auth.uid() and m.sender_role='buyer';
  if not found then return false; end if;
  perform private.super_ai1_c2_require_legacy(rfq);
  if exists(select 1 from rfqh_assisted_private.delivery_reservations where message_id=p_message)
    or not coalesce(private.super_ai1_e1b2_delivery_allowed(p_dispatch,p_recipient),false) then return false; end if;
  return exists(
    select 1 from public.buyer_rfq_negotiation_messages m
    join public.buyer_rfq_negotiation_threads t on t.id=m.thread_id and t.rfq_id=m.rfq_id and t.supplier_id=m.supplier_id
    join public.buyer_rfq_dispatches d on d.id=t.dispatch_id and d.rfq_id=m.rfq_id and d.supplier_id=m.supplier_id
    join public.buyer_rfq_dispatch_messages l on l.dispatch_id=d.id and l.rfq_id=m.rfq_id and l.supplier_id=m.supplier_id
    where m.id=p_message and m.owner_user_id=auth.uid() and m.sender_role='buyer'
      and m.notification_status='pending' and m.notification_provider_message_id is null
      and d.id=p_dispatch and d.owner_user_id=m.owner_user_id and d.organization_id=m.organization_id
      and d.status in ('sent','delivered','opened','delivery_delayed')
      and l.owner_user_id=m.owner_user_id and l.message_kind='negotiation'
      and l.idempotency_key=p_key and l.status='queued' and l.provider_message_id is null);
exception when insufficient_privilege or lock_not_available or serialization_failure then return false;
end;
$fn$;
revoke all on function private.super_ai1_c2_rfqh6_preflight(uuid,uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function private.super_ai1_c2_rfqh6_preflight(uuid,uuid,text,text) to authenticated;
create function public.rfqh6_delivery_preflight(p_message_id uuid,p_dispatch_id uuid,p_recipient_email text,p_idempotency_key text)
returns boolean language sql volatile security invoker set search_path=''
as $$ select private.super_ai1_c2_rfqh6_preflight(p_message_id,p_dispatch_id,p_recipient_email,p_idempotency_key); $$;
revoke all on function public.rfqh6_delivery_preflight(uuid,uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.rfqh6_delivery_preflight(uuid,uuid,text,text) to authenticated;
notify pgrst,'reload schema';


-- SOURCE super_ai1_c2a2_typed_bridge_candidate.sql GIT BLOB dbdf720823dffeb0229c31a1b37cd0a7b45a5f1f
-- Disposable A2 integration only; C1 exact typed bridge suffix, no repeated admission table.
create function private.super_ai1_c1_require_admission(p_rfq uuid,p_secret text,p_delivery boolean)
returns void language plpgsql volatile security invoker
set search_path='' set lock_timeout='1500ms' as $$
declare a private.super_ai1_c1_admissions%rowtype;
begin
  perform private.super_ai1_e1b2_session();
  if p_secret is null or p_secret !~ '^[0-9a-f]{64}$' or p_delivery is null then
    raise exception 'C1_ADMISSION' using errcode='42501';
  end if;
  select * into a from private.super_ai1_c1_admissions
    where rfq_id=p_rfq and actor_id=auth.uid() for share nowait;
  if not found or a.revoked_at is not null or a.expires_at<=clock_timestamp()
    or a.secret_sha256 is distinct from private.super_ai1_e1b2_hash(p_secret) then
    raise exception 'C1_ADMISSION' using errcode='42501';
  end if;
  -- Same ordering as the canonical material reader. Revalidate under locks.
  perform 1 from public.buyer_rfq_campaigns c where c.id=p_rfq
    and c.organization_id=a.organization_id and c.owner_user_id=a.actor_id for update nowait;
  if not found or private.super_ai1_e1b2_owner_scope_at(p_rfq,p_delivery)
    is distinct from a.organization_id then
    raise exception 'C1_ADMISSION_SCOPE' using errcode='42501';
  end if;
  perform 1 from public.buyer_rfq_suppliers where rfq_id=p_rfq order by id for update nowait;
  if not found or exists(select 1 from public.buyer_rfq_suppliers s where s.rfq_id=p_rfq
    and not coalesce(s.owner_user_id=a.actor_id
      and s.supplier_email_normalized ~ '^[^@[:space:]]+@[^@[:space:]]+[.]example[.]test$',false)) then
    raise exception 'C1_SYNTHETIC_RECIPIENTS' using errcode='42501';
  end if;
  if a.expires_at<=clock_timestamp() then raise exception 'C1_ADMISSION' using errcode='42501'; end if;
end;
$$;
revoke all on function private.super_ai1_c1_require_admission(uuid,text,boolean) from public,anon,authenticated,service_role;

create function private.super_ai1_c1_project_impl(p_secret text,p_rfq uuid)
returns jsonb language plpgsql volatile security definer set search_path='' set lock_timeout='1500ms' as $$
begin
  perform private.super_ai1_c1_require_admission(p_rfq,p_secret,false);
  return private.super_ai1_e1b2_review_projection(p_rfq);
end;
$$;
create function private.super_ai1_c1_prepare_impl(p_secret text,p_rfq uuid,p_material text,p_due timestamptz,p_message text,p_plan jsonb,p_intents jsonb)
returns jsonb language plpgsql volatile security definer set search_path='' set lock_timeout='1500ms' as $$
begin
  perform private.super_ai1_c1_require_admission(p_rfq,p_secret,false);
  return private.super_ai1_e1b2_prepare_bound(p_rfq,p_material,p_due,p_message,p_plan,p_intents);
end;
$$;
create function private.super_ai1_c1_confirm_impl(p_secret text,p_operation uuid,p_revision text)
returns text language plpgsql volatile security definer set search_path='' set lock_timeout='1500ms' as $$
declare r private.super_ai1_e1b2_confirmations%rowtype; sid uuid;
begin
  sid:=private.super_ai1_e1b2_session();
  select * into r from private.super_ai1_e1b2_confirmations
    where operation_id=p_operation and actor_id=auth.uid() and session_id=sid;
  if not found or r.review_sha256 is distinct from p_revision then
    raise exception 'C1_REVIEW' using errcode='42501';
  end if;
  perform private.super_ai1_c1_require_admission(r.rfq_id,p_secret,r.confirmed_at is not null);
  return private.super_ai1_e1b2_confirm(p_operation,p_revision);
end;
$$;
revoke all on function private.super_ai1_c1_project_impl(text,uuid),private.super_ai1_c1_prepare_impl(text,uuid,text,timestamptz,text,jsonb,jsonb),private.super_ai1_c1_confirm_impl(text,uuid,text) from public,anon,authenticated,service_role;
grant execute on function private.super_ai1_c1_project_impl(text,uuid),private.super_ai1_c1_prepare_impl(text,uuid,text,timestamptz,text,jsonb,jsonb),private.super_ai1_c1_confirm_impl(text,uuid,text) to authenticated;

create function public.super_ai1_c1_project(p_secret text,p_rfq uuid)
returns jsonb language sql volatile security invoker set search_path=''
as $$ select private.super_ai1_c1_project_impl(p_secret,p_rfq); $$;
create function public.super_ai1_c1_prepare(p_secret text,p_rfq uuid,p_material text,p_due timestamptz,p_message text,p_plan jsonb,p_intents jsonb)
returns jsonb language sql volatile security invoker set search_path=''
as $$ select private.super_ai1_c1_prepare_impl(p_secret,p_rfq,p_material,p_due,p_message,p_plan,p_intents); $$;
create function public.super_ai1_c1_confirm(p_secret text,p_operation uuid,p_revision text)
returns text language sql volatile security invoker set search_path=''
as $$ select private.super_ai1_c1_confirm_impl(p_secret,p_operation,p_revision); $$;
revoke all on function public.super_ai1_c1_project(text,uuid),public.super_ai1_c1_prepare(text,uuid,text,timestamptz,text,jsonb,jsonb),public.super_ai1_c1_confirm(text,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.super_ai1_c1_project(text,uuid),public.super_ai1_c1_prepare(text,uuid,text,timestamptz,text,jsonb,jsonb),public.super_ai1_c1_confirm(text,uuid,text) to authenticated;
notify pgrst,'reload schema';


-- SOURCE super_ai1_c2a3_scoped_selection_candidate.sql GIT BLOB 932ca0550e056506f99970b80c376bbe116a1297
-- B2.C2.A3 selective RFQH2 bridge. Disposable candidate, NOT migration.
-- Actual hosted add_supplier prosrc exactly matched canonical blob 6fc4ee9.
do $source_gate$ begin
  if current_database()<>'postgres' or current_user<>'postgres' or session_user<>'postgres'
    or not exists(select 1 from pg_proc p where p.oid=to_regprocedure('private.rfqh2_add_supplier_impl(uuid,text,text,text,uuid,uuid,uuid,uuid,uuid)')
      and md5(p.prosrc)='168493878d6b9b160980c814b675dfe6' and p.prosecdef
      and p.proconfig=array['search_path=""'] and pg_get_userbyid(p.proowner)='postgres'
      and has_function_privilege('authenticated',p.oid,'execute')
      and not has_function_privilege('anon',p.oid,'execute')
      and not has_function_privilege('service_role',p.oid,'execute'))
    or (select p.prosrc from pg_proc p where p.oid=to_regprocedure('private.super_ai1_c2_require_legacy(uuid)')) is distinct from '
begin
  if current_setting(''transaction_isolation'')<>''read committed'' then raise exception ''C2_ISOLATION'' using errcode=''40001''; end if;
  perform 1 from public.buyer_rfq_campaigns where id=p_rfq for update nowait;
  if not found then raise exception ''C2_LEGACY_SCOPE'' using errcode=''42501''; end if;
  if exists(select 1 from private.super_ai1_c1_admissions where rfq_id=p_rfq)
     or exists(select 1 from private.super_ai1_e1b2_confirmations where rfq_id=p_rfq)
  then raise exception ''C2_TRUSTED_ROUTE_REQUIRED'' using errcode=''42501''; end if;
end;
'
  then raise exception 'C2A3_SELECTION_SOURCE_DRIFT' using errcode='55000'; end if;
end $source_gate$;

create or replace function private.rfqh2_add_supplier_impl(
  p_rfq_id uuid,
  p_identity_source text default 'manual',
  p_supplier_name text default null,
  p_supplier_email text default null,
  p_supplier_company_id uuid default null,
  p_supplier_contact_id uuid default null,
  p_supplier_network_company_id uuid default null,
  p_supplier_network_contact_id uuid default null,
  p_supplier_organization_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path=''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_rfq public.buyer_rfq_campaigns%rowtype;
  v_source text := lower(btrim(coalesce(p_identity_source,'manual')));
  v_name text := nullif(btrim(coalesce(p_supplier_name,'')),'');
  v_email text := nullif(lower(btrim(coalesce(p_supplier_email,''))),'');
  v_private_company_id uuid := p_supplier_company_id;
  v_private_contact_id uuid := p_supplier_contact_id;
  v_network_company_id uuid := p_supplier_network_company_id;
  v_network_contact_id uuid := p_supplier_network_contact_id;
  v_supplier_org_id uuid := p_supplier_organization_id;
  v_network_match uuid;
  v_scoped_network boolean := false;
  v_resolution text := 'manual';
  v_identity_key text;
  v_delivery_channel text;
  v_id uuid;
  v_count integer;
  v_contact record;
  v_company record;
  v_network record;
  v_org_name text;
begin
  if v_user_id is null then
    raise exception 'Authenticated user required' using errcode='42501';
  end if;

  select *
  into v_rfq
  from public.buyer_rfq_campaigns r
  where r.id=p_rfq_id
    and r.owner_user_id=v_user_id
  for update;

  if not found then
    raise exception 'RFQ not found or not owned by caller' using errcode='42501';
  end if;

  if v_rfq.status not in ('draft','ready') then
    raise exception 'Suppliers can only be added before launch';
  end if;

  select count(*)::integer
  into v_count
  from public.buyer_rfq_suppliers s
  where s.rfq_id=p_rfq_id;

  if v_count>=100 then
    raise exception 'Maximum 100 suppliers per RFQ';
  end if;

  if v_source not in (
    'manual','recent','private_contact','private_company',
    'network_contact','network_company','platform_organization'
  ) then
    raise exception 'Unsupported supplier identity source';
  end if;

  -- Same accepted C1 explicit company/contact/email path. No full Network grant.
  v_scoped_network := not coalesce(private.pa1_3_network_access_allowed_for(v_rfq.organization_id),false)
    and (v_network_company_id is not null or v_network_contact_id is not null or v_source in ('network_company','network_contact'));
  if v_scoped_network then
    perform private.super_ai1_e1b2_session();
    if v_source not in ('network_company','network_contact','recent')
      or v_private_company_id is not null or v_private_contact_id is not null
      or v_supplier_org_id is not null or v_network_company_id is null
      or v_network_contact_id is null or v_email is null
      or not coalesce(private.super_ai1_e1b2_producer_eligible(p_rfq_id,v_network_company_id,v_network_contact_id,v_email),false)
    then raise exception 'Scoped Network recipient is no longer eligible' using errcode='42501'; end if;
    select coalesce(nullif(btrim(c.trading_name),''),c.legal_name) into v_name from public.network_companies c where c.id=v_network_company_id;
    v_source:='network_contact'; v_resolution:='network_identity';
  else
  -- Resolve exact private contact first when explicitly selected or when a manual email matches.
  if v_private_contact_id is not null then
    select
      ct.id as contact_id,
      ct.company_id,
      ct.full_name,
      coalesce(ct.email_normalized,lower(btrim(ct.email))) as email,
      c.name as company_name
    into v_contact
    from public.contacts ct
    left join public.companies c
      on c.id=ct.company_id
     and c.organization_id=ct.organization_id
    where ct.id=v_private_contact_id
      and ct.organization_id=v_rfq.organization_id;

    if not found then
      raise exception 'Private supplier contact not found in buyer organization';
    end if;

    v_private_company_id := v_contact.company_id;
    v_name := coalesce(v_contact.company_name,v_contact.full_name,v_name);
    v_email := coalesce(v_contact.email,v_email);
    v_source := 'private_contact';
    v_resolution := 'private_identity';
  elsif v_private_company_id is null and v_email is not null then
    select
      ct.id as contact_id,
      ct.company_id,
      ct.full_name,
      coalesce(ct.email_normalized,lower(btrim(ct.email))) as email,
      c.name as company_name
    into v_contact
    from public.contacts ct
    left join public.companies c
      on c.id=ct.company_id
     and c.organization_id=ct.organization_id
    where ct.organization_id=v_rfq.organization_id
      and coalesce(ct.email_normalized,lower(btrim(ct.email)))=v_email
    order by ct.created_at desc,ct.id
    limit 1;

    if found then
      v_private_contact_id := v_contact.contact_id;
      v_private_company_id := v_contact.company_id;
      v_name := coalesce(v_contact.company_name,v_contact.full_name,v_name);
      v_email := v_contact.email;
      if v_source='manual' then
        v_source := 'private_contact';
      end if;
      v_resolution := 'email_matched_private_contact';
    end if;
  end if;

  -- Resolve an explicitly selected private company and choose a usable contact if needed.
  if v_private_company_id is not null then
    select c.id,c.name,c.country,c.vat_number_normalized
    into v_company
    from public.companies c
    where c.id=v_private_company_id
      and c.organization_id=v_rfq.organization_id;

    if not found then
      raise exception 'Private supplier company not found in buyer organization';
    end if;

    v_name := coalesce(v_company.name,v_name);

    if v_private_contact_id is null then
      select
        ct.id as contact_id,
        coalesce(ct.email_normalized,lower(btrim(ct.email))) as email,
        ct.full_name
      into v_contact
      from public.contacts ct
      where ct.organization_id=v_rfq.organization_id
        and ct.company_id=v_private_company_id
        and nullif(coalesce(ct.email_normalized,lower(btrim(ct.email))), '') is not null
      order by
        case when coalesce(ct.role,'') ilike '%acquist%' then 0 else 1 end,
        ct.created_at desc,
        ct.id
      limit 1;

      if found then
        v_private_contact_id := v_contact.contact_id;
        v_email := coalesce(v_email,v_contact.email);
      end if;
    end if;

    if v_resolution='manual' then
      v_resolution := 'private_identity';
    end if;

    v_network_match :=
      private.rfqh2_verified_network_match_for_private_company(
        v_rfq.organization_id,
        v_private_company_id
      );

    if v_network_match is not null then
      v_network_company_id := v_network_match;
      v_supplier_org_id :=
        private.rfqh2_linked_supplier_organization(
          v_network_company_id,
          v_rfq.organization_id
        );
      v_resolution := 'verified_vat_network_match';
    end if;
  end if;

  -- Resolve selected Network contact/company, but only for Network-entitled buyers.
  if v_network_contact_id is not null then
    if not private.pa1_3_network_access_allowed_for(v_rfq.organization_id) then
      raise exception 'Network access required for Network supplier selection' using errcode='42501';
    end if;

    select
      nc.id as contact_id,
      nc.company_id,
      nc.display_name,
      lower(btrim(nc.email)) as email,
      c.legal_name,
      c.trading_name
    into v_network
    from public.network_contacts nc
    join public.network_companies c on c.id=nc.company_id
    where nc.id=v_network_contact_id
      and c.publication_status='published'
      and c.archived_at is null
      and nc.publication_status='published'
      and nc.archived_at is null
      and nc.email is not null
      and nullif(btrim(nc.email),'') is not null
      and nc.privacy_review_expires_at is not null
      and nc.privacy_review_expires_at>now()
      and (
        (
          nc.privacy_classification='company_channel'
          and nc.privacy_legal_basis='not_applicable_company_data'
          and nc.lia_status='not_required'
          and nc.art14_status='not_required'
        )
        or
        (
          nc.privacy_classification='personal_contact'
          and nc.privacy_legal_basis='art6_1_f_legitimate_interest'
          and nc.lia_status='passed'
          and nc.art14_status in ('delivered','exempt_documented')
        )
      );

    if not found then
      raise exception 'Network contact is not available for supplier selection';
    end if;

    v_network_company_id := v_network.company_id;
    v_name := coalesce(v_network.trading_name,v_network.legal_name,v_network.display_name,v_name);
    v_email := coalesce(v_network.email,v_email);
    v_source := 'network_contact';
    v_resolution := 'network_identity';
  end if;

  if v_network_company_id is not null then
    if not private.pa1_3_network_access_allowed_for(v_rfq.organization_id) then
      raise exception 'Network access required for Network supplier selection' using errcode='42501';
    end if;

    select
      c.id,
      c.legal_name,
      c.trading_name
    into v_network
    from public.network_companies c
    where c.id=v_network_company_id
      and c.publication_status='published'
      and c.archived_at is null;

    if not found then
      raise exception 'Network supplier company not available';
    end if;

    v_name := coalesce(v_network.trading_name,v_network.legal_name,v_name);

    if v_network_contact_id is null then
      select *
      into v_contact
      from private.rfqh2_best_network_contact(v_network_company_id);

      if found then
        v_network_contact_id := v_contact.network_contact_id;
        v_email := coalesce(v_email,v_contact.email);
      end if;
    end if;

    v_supplier_org_id := coalesce(
      v_supplier_org_id,
      private.rfqh2_linked_supplier_organization(
        v_network_company_id,
        v_rfq.organization_id
      )
    );

    if v_source not in ('network_contact','private_contact','private_company') then
      v_source := 'network_company';
    end if;
    if v_resolution not in ('verified_vat_network_match') then
      v_resolution := 'network_identity';
    end if;
  end if;

  end if; -- original private/legacy resolution

  -- Direct registered organization selection is reserved for already-linked platform suppliers.
  if v_supplier_org_id is not null then
    if v_supplier_org_id=v_rfq.organization_id then
      raise exception 'Buyer organization cannot be added as its own supplier';
    end if;

    select o.name
    into v_org_name
    from public.organizations o
    where o.id=v_supplier_org_id;

    if v_org_name is null then
      raise exception 'Supplier organization not found';
    end if;

    v_name := coalesce(v_name,v_org_name);
    if v_source='manual' then
      v_source := 'platform_organization';
    end if;
    if v_resolution='manual' then
      v_resolution := 'registered_organization';
    end if;
  end if;

  if v_email is not null
     and v_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then
    raise exception 'Supplier email is invalid';
  end if;

  if v_name is not null and char_length(v_name)>200 then
    raise exception 'Supplier name is too long';
  end if;

  if v_supplier_org_id is null
     and v_network_company_id is null
     and v_private_company_id is null
     and v_email is null then
    raise exception 'At least one supplier identity is required';
  end if;

  v_identity_key := case
    when v_supplier_org_id is not null
      then 'organization:' || v_supplier_org_id::text
    when v_network_company_id is not null
      then 'network_company:' || v_network_company_id::text
    when v_private_company_id is not null
      then 'private_company:' || v_private_company_id::text
    else 'email:' || v_email
  end;

  if exists (
    select 1
    from public.buyer_rfq_suppliers s
    where s.rfq_id=p_rfq_id
      and (
        s.identity_key=v_identity_key
        or (
          v_supplier_org_id is not null
          and s.supplier_organization_id=v_supplier_org_id
        )
        or (
          v_network_company_id is not null
          and s.supplier_network_company_id=v_network_company_id
        )
        or (
          v_private_company_id is not null
          and s.supplier_company_id=v_private_company_id
        )
        or (
          v_email is not null
          and s.supplier_email_normalized=v_email
        )
      )
  ) then
    raise exception 'Supplier already added to this RFQ';
  end if;

  v_delivery_channel := case
    when v_supplier_org_id is not null and v_email is not null then 'both'
    when v_supplier_org_id is not null then 'platform'
    else 'email'
  end;

  if v_delivery_channel='email' and v_email is null then
    raise exception 'Supplier has no usable email or registered platform organization';
  end if;

  insert into public.buyer_rfq_suppliers(
    rfq_id,
    owner_user_id,
    supplier_organization_id,
    supplier_network_company_id,
    supplier_name,
    supplier_email,
    supplier_email_normalized,
    supplier_company_id,
    supplier_contact_id,
    supplier_network_contact_id,
    identity_source,
    identity_key,
    resolution_status,
    resolved_at,
    delivery_channel
  ) values (
    p_rfq_id,
    v_user_id,
    v_supplier_org_id,
    v_network_company_id,
    v_name,
    v_email,
    v_email,
    v_private_company_id,
    v_private_contact_id,
    v_network_contact_id,
    v_source,
    v_identity_key,
    v_resolution,
    now(),
    v_delivery_channel
  )
  returning id into v_id;

  return v_id;
exception
  when unique_violation then
    raise exception 'Supplier already added to this RFQ';
end;
$$;

-- The old C1 boundary also denied scoped Network RFQs before a pin existed.
-- Keep it when combining A1's permanent pin with the earlier scoped selection.
create or replace function private.super_ai1_c2_require_legacy(p_rfq uuid)
returns void language plpgsql volatile security invoker set search_path='' set lock_timeout='1500ms' as $c2$
begin
  if current_setting('transaction_isolation')<>'read committed' then raise exception 'C2_ISOLATION' using errcode='40001'; end if;
  perform 1 from public.buyer_rfq_campaigns where id=p_rfq for update nowait;
  if not found then raise exception 'C2_LEGACY_SCOPE' using errcode='42501'; end if;
  if exists(select 1 from private.super_ai1_c1_admissions where rfq_id=p_rfq)
     or exists(select 1 from private.super_ai1_e1b2_confirmations where rfq_id=p_rfq)
     or exists(select 1 from public.buyer_rfq_campaigns r join public.buyer_rfq_suppliers s on s.rfq_id=r.id
       where r.id=p_rfq and not coalesce(private.pa1_3_network_access_allowed_for(r.organization_id),false)
         and (s.supplier_network_company_id is not null or s.supplier_network_contact_id is not null or s.identity_source in ('network_company','network_contact') or s.identity_key like 'network_company:%'))
  then raise exception 'C2_TRUSTED_ROUTE_REQUIRED' using errcode='42501'; end if;
end;
$c2$;

-- Existing RLS is unchanged. Direct caller inserts cannot manufacture a
-- scoped supplier identity; only the canonical validated writer may insert it.
create function private.super_ai1_c2_scoped_supplier_insert_guard()
returns trigger language plpgsql security invoker set search_path='' as $fn$
declare v_org uuid;
begin
  if auth.uid() is null then return new; end if;
  if (new.supplier_network_company_id is not null or new.supplier_network_contact_id is not null or new.identity_source in ('network_company','network_contact') or new.identity_key like 'network_company:%') then
    select r.organization_id into v_org from public.buyer_rfq_campaigns r where r.id=new.rfq_id
      and r.owner_user_id=auth.uid() and new.owner_user_id=auth.uid();
    if not found then raise exception 'Scoped Network recipient is no longer eligible' using errcode='42501'; end if;
    if not coalesce(private.pa1_3_network_access_allowed_for(v_org),false) then
      if not has_function_privilege(current_user,'private.super_ai1_e1b2_producer_eligible(uuid,uuid,uuid,text)','execute')
      then raise exception 'Use canonical supplier selection' using errcode='42501'; end if;
      if not coalesce(new.status='draft' and new.supplier_email=new.supplier_email_normalized
        and new.supplier_network_company_id is not null and new.supplier_network_contact_id is not null
        and new.supplier_email_normalized is not null and new.supplier_organization_id is null
        and new.supplier_company_id is null and new.supplier_contact_id is null and new.delivery_channel='email'
        and new.identity_source='network_contact' and new.identity_key='network_company:'||new.supplier_network_company_id::text
        and private.super_ai1_e1b2_producer_eligible(new.rfq_id,new.supplier_network_company_id,new.supplier_network_contact_id,new.supplier_email_normalized),false)
      then raise exception 'Scoped Network recipient is no longer eligible' using errcode='42501'; end if;
    end if;
  end if;
  return new;
end;
$fn$;
revoke all on function private.super_ai1_c2_scoped_supplier_insert_guard() from public,anon,authenticated,service_role;
create trigger super_ai1_c2_scoped_supplier_insert_guard before insert on public.buyer_rfq_suppliers
for each row execute function private.super_ai1_c2_scoped_supplier_insert_guard();
notify pgrst,'reload schema';


-- SOURCE super_ai1_c2a3_supplier_preflight_candidate.sql GIT BLOB abb915a3f3e333a85f244a4ac3039ed756a52274
-- B2.C2.A3. Disposable review candidate; requires the exact A1+A2 boundary.
-- Supplier-to-buyer notification preflight reuses the established bearer
-- capability, but binds it to a recent stored supplier message and recipient.
-- It returns only a boolean; no new recipient data, mutation or transport grant.
do $gate$ begin
  if current_database()<>'postgres' or current_user<>'postgres' or session_user<>'postgres'
    or to_regprocedure('private.super_ai1_c2_require_legacy(uuid)') is null
    or to_regprocedure('public.rfqh3_delivery_preflight(uuid,text,text,text)') is null
    or to_regprocedure('public.rfqh6_delivery_preflight(uuid,uuid,text,text)') is null
    or to_regprocedure('public.rfqh6_supplier_delivery_preflight(text,uuid,text,text,text)') is not null
  then raise exception 'C2A3_BOUNDARY_REQUIRED' using errcode='55000'; end if;
end $gate$;

create function rfqh_secure.super_ai1_c2_supplier_preflight(
  p_token_hash text,p_message_id uuid,p_recipient text,p_key text,p_body text
) returns boolean language plpgsql volatile security definer
set search_path='' set lock_timeout='1500ms' as $fn$
declare context jsonb; dispatch public.buyer_rfq_dispatches%rowtype;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
    or p_message_id is null or p_recipient is null or p_recipient<>lower(btrim(p_recipient))
    or char_length(p_recipient)>254
    or p_key is distinct from 'rfqh6-supplier-'||p_message_id::text
    or p_body is null or char_length(p_body) not between 1 and 4000
  then return false; end if;
  -- The existing exact source-gated context checks token, campaign and the
  -- irreversible pin, taking the same campaign-row lock as enrollment.
  context:=rfqh_secure.rfqh6_supplier_notification_context_impl(p_token_hash);
  if context->>'valid' is distinct from 'true'
    or lower(btrim(context->>'buyer_email')) is distinct from p_recipient
  then return false; end if;
  select * into dispatch from public.buyer_rfq_dispatches
    where token_hash=p_token_hash and rfq_id=(context->>'rfq_id')::uuid
      and status not in ('cancelled','failed','bounced','complained','declined');
  if not found then return false; end if;
  return exists(
    select 1 from public.buyer_rfq_negotiation_messages m
    join public.buyer_rfq_negotiation_threads t on t.id=m.thread_id and t.dispatch_id=dispatch.id
      and t.rfq_id=dispatch.rfq_id and t.supplier_id=dispatch.supplier_id
    where m.id=p_message_id and m.rfq_id=dispatch.rfq_id and m.supplier_id=dispatch.supplier_id
      and m.owner_user_id=dispatch.owner_user_id and m.organization_id=dispatch.organization_id
      and t.owner_user_id=dispatch.owner_user_id and t.organization_id=dispatch.organization_id
      and m.sender_role='supplier' and m.message_type='message'
      and m.notification_status='not_required' and m.body=p_body
      and m.created_at>=clock_timestamp()-interval '5 minutes'
      and m.created_at<=clock_timestamp()
      and t.status<>'closed');
exception when insufficient_privilege or lock_not_available or serialization_failure then return false;
end;
$fn$;
revoke all on function rfqh_secure.super_ai1_c2_supplier_preflight(text,uuid,text,text,text) from public,anon,authenticated,service_role;
grant execute on function rfqh_secure.super_ai1_c2_supplier_preflight(text,uuid,text,text,text) to anon,authenticated;
create function public.rfqh6_supplier_delivery_preflight(
  p_token_hash text,p_message_id uuid,p_recipient_email text,p_idempotency_key text,p_body text
) returns boolean language sql volatile security invoker set search_path=''
as $$ select rfqh_secure.super_ai1_c2_supplier_preflight(p_token_hash,p_message_id,p_recipient_email,p_idempotency_key,p_body); $$;
revoke all on function public.rfqh6_supplier_delivery_preflight(text,uuid,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.rfqh6_supplier_delivery_preflight(text,uuid,text,text,text) to anon,authenticated;
notify pgrst,'reload schema';


-- SOURCE super_ai1_c2a4_order_isolation_candidate.sql GIT BLOB 5b1b15fd3508ea2c4f6b15f54668c298866063d2
-- SUPER-AI1 B2.C2.A4 REVIEW ONLY. Exact ordinary order paths kept; no order authority for governed RFQs.
-- Install after A1/A2/A3 only in the disposable fixture, never as an operational migration.
DO $source_gate$ BEGIN
  if current_database()<>'postgres' or current_user<>'postgres' or session_user<>'postgres'
    or to_regprocedure('private.super_ai1_c2_require_legacy(uuid)') is null
    or to_regprocedure('public.rfqh6_supplier_delivery_preflight(text,uuid,text,text,text)') is null
    or (select p.prosrc from pg_proc p where p.oid=to_regprocedure('private.super_ai1_c2_pin_guard()')) is distinct from '
begin
  if tg_op in (''DELETE'',''TRUNCATE'') then raise exception ''C2_PIN_PERMANENT'' using errcode=''42501''; end if;
  if tg_op=''UPDATE'' then
    if (to_jsonb(new)-''revoked_at'') is distinct from (to_jsonb(old)-''revoked_at'')
       or old.revoked_at is not null or new.revoked_at is null or new.revoked_at>clock_timestamp()
    then raise exception ''C2_PIN_IMMUTABLE'' using errcode=''42501''; end if;
    return new;
  end if;
  if current_setting(''transaction_isolation'')<>''read committed'' then raise exception ''C2_ISOLATION'' using errcode=''40001''; end if;
  perform 1 from public.buyer_rfq_campaigns c where c.id=new.rfq_id and c.owner_user_id=new.actor_id
    and c.organization_id=new.organization_id and c.status in (''draft'',''ready'') and c.marketplace_request_id is null for update nowait;
  if not found or new.revoked_at is not null or new.expires_at<=clock_timestamp()
    or exists(select 1 from public.buyer_rfq_dispatches where rfq_id=new.rfq_id)
    or exists(select 1 from rfqh_assisted_private.review_grants where rfq_id=new.rfq_id)
    or exists(select 1 from private.super_ai1_e1b2_confirmations where rfq_id=new.rfq_id)
  then raise exception ''C2_PIN_PRECONDITION'' using errcode=''42501''; end if;
  return new;
end;
'
  then raise exception 'C2A4_BOUNDARY_REQUIRED' using errcode='55000'; end if;
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('private.rfqh7_confirm_award_impl(uuid,text,jsonb)') and md5(p.prosrc)='c9dc4ea1cd8fa8eac43bcfb1d862fd94' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=true and p.provolatile::text='v' and to_jsonb(p.proconfig)='["search_path=\"\""]'::jsonb and has_function_privilege('authenticated',p.oid,'execute')=true and has_function_privilege('anon',p.oid,'execute')=false and has_function_privilege('service_role',p.oid,'execute')=false) then raise exception 'C2A4_ORDER_SOURCE_DRIFT private.rfqh7_confirm_award_impl(uuid,text,jsonb)' using errcode='55000'; end if;
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('private.rfqh9_prepare_issue_impl(uuid,text,text,text,timestamp with time zone)') and md5(p.prosrc)='015cdf650f0188fe686d79554553c106' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=true and p.provolatile::text='v' and to_jsonb(p.proconfig)='["search_path=\"\""]'::jsonb and has_function_privilege('authenticated',p.oid,'execute')=true and has_function_privilege('anon',p.oid,'execute')=false and has_function_privilege('service_role',p.oid,'execute')=false) then raise exception 'C2A4_ORDER_SOURCE_DRIFT private.rfqh9_prepare_issue_impl(uuid,text,text,text,timestamp with time zone)' using errcode='55000'; end if;
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('private.rfqh7_link_commercial_order_impl(uuid,uuid)') and md5(p.prosrc)='2f730fcefa9144a8c5efe80577db1d17' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=true and p.provolatile::text='v' and to_jsonb(p.proconfig)='["search_path=\"\""]'::jsonb and has_function_privilege('authenticated',p.oid,'execute')=true and has_function_privilege('anon',p.oid,'execute')=false and has_function_privilege('service_role',p.oid,'execute')=false) then raise exception 'C2A4_ORDER_SOURCE_DRIFT private.rfqh7_link_commercial_order_impl(uuid,uuid)' using errcode='55000'; end if;
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('private.rfqh9_update_po_terms_impl(uuid,text,text,date,integer,text)') and md5(p.prosrc)='6cb56e00316ff350cc26d292fb2d1a5e' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=true and p.provolatile::text='v' and to_jsonb(p.proconfig)='["search_path=\"\""]'::jsonb and has_function_privilege('authenticated',p.oid,'execute')=true and has_function_privilege('anon',p.oid,'execute')=false and has_function_privilege('service_role',p.oid,'execute')=false) then raise exception 'C2A4_ORDER_SOURCE_DRIFT private.rfqh9_update_po_terms_impl(uuid,text,text,date,integer,text)' using errcode='55000'; end if;
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('private.rfqh9_mark_issue_delivery_impl(uuid,text,text,text,text)') and md5(p.prosrc)='ad3d72004c239950b5c5764c3d010e33' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=true and p.provolatile::text='v' and to_jsonb(p.proconfig)='["search_path=\"\""]'::jsonb and has_function_privilege('authenticated',p.oid,'execute')=true and has_function_privilege('anon',p.oid,'execute')=false and has_function_privilege('service_role',p.oid,'execute')=false) then raise exception 'C2A4_ORDER_SOURCE_DRIFT private.rfqh9_mark_issue_delivery_impl(uuid,text,text,text,text)' using errcode='55000'; end if;
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('rfqh_secure.rfqh9_supplier_decide_impl(text,text,text,date,text)') and md5(p.prosrc)='97dbe545ca9f38cec37d6d0cf4bf4a64' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=true and p.provolatile::text='v' and to_jsonb(p.proconfig)='["search_path=\"\""]'::jsonb and has_function_privilege('authenticated',p.oid,'execute')=true and has_function_privilege('anon',p.oid,'execute')=true and has_function_privilege('service_role',p.oid,'execute')=false) then raise exception 'C2A4_ORDER_SOURCE_DRIFT rfqh_secure.rfqh9_supplier_decide_impl(text,text,text,date,text)' using errcode='55000'; end if;
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('private.rfqh13_request_approval_impl(uuid,text,uuid,text,jsonb)') and md5(p.prosrc)='eab357552c73d9347eacb9b20fc89406' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=true and p.provolatile::text='v' and to_jsonb(p.proconfig)='["search_path=\"\""]'::jsonb and has_function_privilege('authenticated',p.oid,'execute')=true and has_function_privilege('anon',p.oid,'execute')=true and has_function_privilege('service_role',p.oid,'execute')=true) then raise exception 'C2A4_ORDER_SOURCE_DRIFT private.rfqh13_request_approval_impl(uuid,text,uuid,text,jsonb)' using errcode='55000'; end if;
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('private.rfqh13_decide_approval_impl(uuid,text,text)') and md5(p.prosrc)='9bbc11aa38ebf4b8128a7b82029edd6e' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=true and p.provolatile::text='v' and to_jsonb(p.proconfig)='["search_path=\"\""]'::jsonb and has_function_privilege('authenticated',p.oid,'execute')=true and has_function_privilege('anon',p.oid,'execute')=true and has_function_privilege('service_role',p.oid,'execute')=true) then raise exception 'C2A4_ORDER_SOURCE_DRIFT private.rfqh13_decide_approval_impl(uuid,text,text)' using errcode='55000'; end if;
  if (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relname in ('buyer_procurement_approvals','buyer_purchase_order_drafts','buyer_purchase_order_lines','buyer_purchase_order_supplier_responses','buyer_purchase_order_version_lines','buyer_purchase_order_versions','buyer_rfq_award_allocations','buyer_rfq_awards') and c.relkind='r' and c.relrowsecurity
      and pg_get_userbyid(c.relowner)='postgres'
      and not has_table_privilege('authenticated',c.oid,'INSERT,UPDATE,DELETE')
      and not has_table_privilege('anon',c.oid,'INSERT,UPDATE,DELETE'))<>8
  then raise exception 'C2A4_ORDER_TABLE_DRIFT' using errcode='55000'; end if;
END $source_gate$;

create or replace function private.super_ai1_c2_pin_guard()
returns trigger language plpgsql volatile security invoker set search_path='' set lock_timeout='1500ms' as $c2$
begin
  if tg_op in ('DELETE','TRUNCATE') then raise exception 'C2_PIN_PERMANENT' using errcode='42501'; end if;
  if tg_op='UPDATE' then
    if (to_jsonb(new)-'revoked_at') is distinct from (to_jsonb(old)-'revoked_at')
       or old.revoked_at is not null or new.revoked_at is null or new.revoked_at>clock_timestamp()
    then raise exception 'C2_PIN_IMMUTABLE' using errcode='42501'; end if;
    return new;
  end if;
  if current_setting('transaction_isolation')<>'read committed' then raise exception 'C2_ISOLATION' using errcode='40001'; end if;
  perform 1 from public.buyer_rfq_campaigns c where c.id=new.rfq_id and c.owner_user_id=new.actor_id
    and c.organization_id=new.organization_id and c.status in ('draft','ready') and c.marketplace_request_id is null for update nowait;
  if not found or new.revoked_at is not null or new.expires_at<=clock_timestamp()
    or exists(select 1 from public.buyer_rfq_dispatches where rfq_id=new.rfq_id)
    or exists(select 1 from rfqh_assisted_private.review_grants where rfq_id=new.rfq_id)
    or exists(select 1 from private.super_ai1_e1b2_confirmations where rfq_id=new.rfq_id)
    or exists(select 1 from public.buyer_rfq_awards where rfq_id=new.rfq_id)
    or exists(select 1 from public.buyer_purchase_order_drafts where rfq_id=new.rfq_id)
    or exists(select 1 from public.buyer_purchase_order_versions where rfq_id=new.rfq_id)
    or exists(select 1 from public.buyer_procurement_approvals where rfq_id=new.rfq_id)
  then raise exception 'C2_PIN_PRECONDITION' using errcode='42501'; end if;
  return new;
end;
$c2$;

-- Body-only guard at canonical order ingress, preserving OID, ACL and existing approvals.
CREATE OR REPLACE FUNCTION private.rfqh7_confirm_award_impl(p_rfq_id uuid, p_reason text, p_allocations jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user_id uuid:=auth.uid();
  v_campaign public.buyer_rfq_campaigns%rowtype;
  v_award public.buyer_rfq_awards%rowtype;
  v_alloc jsonb;
  v_line public.buyer_distinta_lines%rowtype;
  v_supplier public.buyer_rfq_suppliers%rowtype;
  v_quote public.buyer_rfq_quotes%rowtype;
  v_quote_line public.buyer_rfq_quote_lines%rowtype;
  v_awarded_tonnes numeric;
  v_offered_tonnes numeric;
  v_awarded_meters numeric;
  v_existing_line_award numeric;
  v_line_total numeric;
  v_target_total numeric;
  v_total_eur numeric;
  v_total_tonnes numeric;
  v_target_eur numeric;
  v_supplier_count integer;
  v_line_count integer;
  v_mode text;
  v_po_id uuid;
  v_po_seq integer:=0;
  v_po record;
  v_po_json jsonb:='[]'::jsonb;
  v_reason text;
  v_approval_id uuid;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode='42501';
  end if;

  v_reason:=btrim(coalesce(p_reason,''));
  if char_length(v_reason)<3 or char_length(v_reason)>2000 then
    raise exception 'Award reason must be between 3 and 2000 characters';
  end if;

  if jsonb_typeof(coalesce(p_allocations,'[]'::jsonb))<>'array'
    or jsonb_array_length(coalesce(p_allocations,'[]'::jsonb))=0 then
    raise exception 'At least one award allocation is required';
  end if;

  if jsonb_array_length(p_allocations)>500 then
    raise exception 'Too many award allocations';
  end if;

  select * into v_campaign
  from public.buyer_rfq_campaigns r
  where r.id=p_rfq_id
    and r.owner_user_id=v_user_id
  for update;

  if not found then
    raise exception 'RFQ not found or not accessible' using errcode='42501';
  end if;
  perform private.super_ai1_c2_require_legacy(p_rfq_id);

  if v_campaign.status not in('launched','collecting') then
    raise exception 'RFQ is not eligible for award';
  end if;

  if exists(select 1 from public.buyer_rfq_awards a where a.rfq_id=p_rfq_id) then
    raise exception 'RFQ award is already confirmed';
  end if;

  v_approval_id:=private.rfqh13_assert_award_approval(
    p_rfq_id,v_reason,p_allocations
  );

  select count(*)::int,coalesce(sum(l.line_tonnes),0)::numeric,
    case when count(*) filter(where l.target_eur_t is null)>0 then null else sum(l.target_total_eur)::numeric end
  into v_line_count,v_total_tonnes,v_target_eur
  from public.buyer_distinta_lines l
  where l.distinta_id=v_campaign.source_distinta_id;

  if v_line_count<=0 then
    raise exception 'RFQ has no source lines';
  end if;

  insert into public.buyer_rfq_awards(
    rfq_id,owner_user_id,organization_id,award_mode,reason,line_count,
    supplier_count,total_tonnes,total_eur,target_total_eur,savings_eur,savings_pct
  ) values(
    p_rfq_id,v_user_id,v_campaign.organization_id,'split',v_reason,v_line_count,
    1,v_total_tonnes,0,v_target_eur,null,null
  )
  returning * into v_award;

  for v_alloc in select value from jsonb_array_elements(p_allocations)
  loop
    if nullif(v_alloc->>'line_id','') is null
      or nullif(v_alloc->>'supplier_id','') is null
      or nullif(v_alloc->>'awarded_tonnes','') is null then
      raise exception 'Award allocation requires line, supplier and awarded tonnes';
    end if;

    v_awarded_tonnes:=(v_alloc->>'awarded_tonnes')::numeric;
    if v_awarded_tonnes<=0 then
      raise exception 'Awarded tonnes must be positive';
    end if;

    select * into v_line
    from public.buyer_distinta_lines l
    where l.id=(v_alloc->>'line_id')::uuid
      and l.distinta_id=v_campaign.source_distinta_id;

    if not found then
      raise exception 'Award line does not belong to this RFQ';
    end if;

    select * into v_supplier
    from public.buyer_rfq_suppliers s
    where s.id=(v_alloc->>'supplier_id')::uuid
      and s.rfq_id=p_rfq_id
      and s.owner_user_id=v_user_id;

    if not found then
      raise exception 'Award supplier does not belong to this RFQ';
    end if;

    if v_supplier.status in('declined','bounced','complained','failed','cancelled','not_awarded') then
      raise exception 'Supplier is not eligible for award';
    end if;

    select * into v_quote
    from public.buyer_rfq_quotes q
    where q.rfq_id=p_rfq_id
      and q.supplier_id=v_supplier.id
    order by q.revision_no desc
    limit 1;

    if not found or v_quote.status<>'submitted' then
      raise exception 'Supplier latest quote must be submitted before award';
    end if;

    select * into v_quote_line
    from public.buyer_rfq_quote_lines ql
    where ql.quote_id=v_quote.id
      and ql.rfq_line_id=v_line.id;

    if not found or v_quote_line.response_status<>'quoted'
      or v_quote_line.normalized_eur_t is null
      or v_quote_line.normalized_eur_m is null then
      raise exception 'Selected supplier did not submit a comparable quote for this line';
    end if;

    v_offered_tonnes:=case
      when v_quote_line.offered_quantity is null then v_line.line_tonnes
      when v_quote_line.offered_quantity_mode='tonnes' then v_quote_line.offered_quantity
      when v_quote_line.offered_quantity_mode='meters' then v_quote_line.offered_quantity*v_line.weight_kg_m/1000
      when v_quote_line.offered_quantity_mode='bars'
        and v_line.bar_length_m is not null
        then v_quote_line.offered_quantity*v_line.bar_length_m*v_line.weight_kg_m/1000
      else v_line.line_tonnes
    end;

    if v_offered_tonnes is null or v_offered_tonnes<=0 then
      raise exception 'Selected supplier has no allocatable quantity for this line';
    end if;

    if v_awarded_tonnes>v_offered_tonnes+0.000001 then
      raise exception 'Award exceeds supplier offered quantity on line %',v_line.line_position;
    end if;

    select coalesce(sum(a.awarded_tonnes),0)
    into v_existing_line_award
    from public.buyer_rfq_award_allocations a
    where a.award_id=v_award.id
      and a.rfq_line_id=v_line.id;

    if v_existing_line_award+v_awarded_tonnes>v_line.line_tonnes+0.000001 then
      raise exception 'Award exceeds requested quantity on line %',v_line.line_position;
    end if;

    if exists(
      select 1
      from public.buyer_rfq_award_allocations a
      where a.award_id=v_award.id
        and a.rfq_line_id=v_line.id
        and a.supplier_id=v_supplier.id
    ) then
      raise exception 'Duplicate supplier allocation on line %',v_line.line_position;
    end if;

    v_awarded_meters:=case
      when v_line.weight_kg_m>0 then v_awarded_tonnes*1000/v_line.weight_kg_m
      else 0 end;
    v_line_total:=round(v_quote_line.normalized_eur_t*v_awarded_tonnes,2);
    v_target_total:=round(v_line.target_eur_t*v_awarded_tonnes,2);

    insert into public.buyer_rfq_award_allocations(
      award_id,rfq_id,rfq_line_id,supplier_id,quote_id,quote_line_id,
      owner_user_id,organization_id,line_position,description,
      awarded_tonnes,awarded_meters,unit_eur_t,unit_eur_m,line_total_eur,
      target_eur_t,target_total_eur,savings_eur,lead_time_days,delivery_date
    ) values(
      v_award.id,p_rfq_id,v_line.id,v_supplier.id,v_quote.id,v_quote_line.id,
      v_user_id,v_campaign.organization_id,v_line.line_position,v_line.description,
      v_awarded_tonnes,v_awarded_meters,v_quote_line.normalized_eur_t,
      v_quote_line.normalized_eur_m,v_line_total,v_line.target_eur_t,
      v_target_total,round(v_target_total-v_line_total,2),
      coalesce(v_quote_line.lead_time_days,v_quote.lead_time_days),
      coalesce(v_quote_line.delivery_date,v_quote.delivery_date)
    );
  end loop;

  if exists(
    select 1
    from public.buyer_distinta_lines l
    left join (
      select a.rfq_line_id,sum(a.awarded_tonnes) as awarded_tonnes
      from public.buyer_rfq_award_allocations a
      where a.award_id=v_award.id
      group by a.rfq_line_id
    ) x on x.rfq_line_id=l.id
    where l.distinta_id=v_campaign.source_distinta_id
      and abs(coalesce(x.awarded_tonnes,0)-l.line_tonnes)>0.000001
  ) then
    raise exception 'Award must cover 100%% of every RFQ line';
  end if;

  select
    count(distinct a.supplier_id)::int,
    coalesce(sum(a.line_total_eur),0)::numeric,
    coalesce(sum(a.awarded_tonnes),0)::numeric
  into v_supplier_count,v_total_eur,v_total_tonnes
  from public.buyer_rfq_award_allocations a
  where a.award_id=v_award.id;

  v_mode:=case when v_supplier_count=1 then 'full' else 'split' end;

  update public.buyer_rfq_awards
  set award_mode=v_mode,
      supplier_count=v_supplier_count,
      total_tonnes=v_total_tonnes,
      total_eur=round(v_total_eur,2),
      savings_eur=round(v_target_eur-v_total_eur,2),
      savings_pct=case when v_target_eur>0 then ((v_target_eur-v_total_eur)/v_target_eur)*100 else null end
  where id=v_award.id
  returning * into v_award;

  for v_po in
    select
      a.supplier_id,
      min(a.quote_id::text)::uuid as quote_id,
      sum(a.awarded_tonnes)::numeric as total_tonnes,
      sum(a.line_total_eur)::numeric as total_eur
    from public.buyer_rfq_award_allocations a
    where a.award_id=v_award.id
    group by a.supplier_id
    order by a.supplier_id
  loop
    v_po_seq:=v_po_seq+1;

    select * into v_supplier
    from public.buyer_rfq_suppliers s where s.id=v_po.supplier_id;

    select * into v_quote
    from public.buyer_rfq_quotes q where q.id=v_po.quote_id;

    insert into public.buyer_purchase_order_drafts(
      award_id,rfq_id,supplier_id,quote_id,owner_user_id,organization_id,
      po_draft_ref,supplier_name_snapshot,supplier_email_snapshot,
      supplier_company_id,supplier_network_company_id,supplier_organization_id,
      quote_revision_no,incoterm,payment_terms,validity_until,lead_time_days,
      delivery_date,total_tonnes,total_eur,notes
    ) values(
      v_award.id,p_rfq_id,v_supplier.id,v_quote.id,v_user_id,v_campaign.organization_id,
      'PO-'||upper(substr(replace(v_award.id::text,'-',''),1,8))||'-'||lpad(v_po_seq::text,2,'0'),
      v_supplier.supplier_name,v_supplier.supplier_email_normalized,
      v_supplier.supplier_company_id,v_supplier.supplier_network_company_id,
      v_supplier.supplier_organization_id,v_quote.revision_no,v_quote.incoterm,
      v_quote.payment_terms,v_quote.validity_until,v_quote.lead_time_days,
      v_quote.delivery_date,round(v_po.total_tonnes,6),round(v_po.total_eur,2),
      'Generato da RFQ award '||v_award.id::text||'. Bozza: nessun ordine è stato inviato automaticamente.'
    )
    returning id into v_po_id;

    insert into public.buyer_purchase_order_lines(
      po_draft_id,award_allocation_id,rfq_line_id,owner_user_id,organization_id,
      line_position,description,standard_code,grade_code,finish_code,
      awarded_tonnes,awarded_meters,unit_eur_t,unit_eur_m,line_total_eur,
      lead_time_days,delivery_date
    )
    select
      v_po_id,a.id,a.rfq_line_id,v_user_id,v_campaign.organization_id,
      a.line_position,a.description,l.standard_code,l.grade_code,l.finish_code,
      a.awarded_tonnes,a.awarded_meters,a.unit_eur_t,a.unit_eur_m,a.line_total_eur,
      a.lead_time_days,a.delivery_date
    from public.buyer_rfq_award_allocations a
    join public.buyer_distinta_lines l on l.id=a.rfq_line_id
    where a.award_id=v_award.id
      and a.supplier_id=v_supplier.id
    order by a.line_position;

    v_po_json:=v_po_json||jsonb_build_array(jsonb_build_object(
      'po_draft_id',v_po_id,
      'supplier_id',v_supplier.id,
      'supplier_name',v_supplier.supplier_name,
      'po_draft_ref','PO-'||upper(substr(replace(v_award.id::text,'-',''),1,8))||'-'||lpad(v_po_seq::text,2,'0'),
      'total_tonnes',round(v_po.total_tonnes,6),
      'total_eur',round(v_po.total_eur,2)
    ));

    perform private.rfqh3_log_event(
      p_rfq_id,v_supplier.id,v_user_id,v_campaign.organization_id,
      'purchase_order_draft_created',
      jsonb_build_object(
        'award_id',v_award.id,
        'po_draft_id',v_po_id,
        'total_tonnes',round(v_po.total_tonnes,6),
        'total_eur',round(v_po.total_eur,2)
      ),
      v_user_id
    );
  end loop;

  update public.buyer_rfq_campaigns
  set status='awarded',awarded_at=now(),updated_at=now()
  where id=p_rfq_id;

  update public.buyer_rfq_suppliers s
  set status='awarded',awarded_at=now(),updated_at=now()
  where s.rfq_id=p_rfq_id
    and exists(
      select 1 from public.buyer_rfq_award_allocations a
      where a.award_id=v_award.id and a.supplier_id=s.id
    );

  update public.buyer_rfq_suppliers s
  set status='not_awarded',updated_at=now()
  where s.rfq_id=p_rfq_id
    and s.status not in('awarded','declined','bounced','complained','failed','cancelled')
    and not exists(
      select 1 from public.buyer_rfq_award_allocations a
      where a.award_id=v_award.id and a.supplier_id=s.id
    );

  update public.buyer_rfq_negotiation_threads
  set status='closed',active_request_type=null,request_due_at=null,
      active_request_at=null,updated_at=now()
  where rfq_id=p_rfq_id
    and status<>'closed';

  perform private.rfqh3_log_event(
    p_rfq_id,null,v_user_id,v_campaign.organization_id,
    'rfq_award_confirmed',
    jsonb_build_object(
      'award_id',v_award.id,
      'award_mode',v_award.award_mode,
      'supplier_count',v_award.supplier_count,
      'line_count',v_award.line_count,
      'total_tonnes',v_award.total_tonnes,
      'total_eur',v_award.total_eur,
      'target_total_eur',v_award.target_total_eur,
      'savings_eur',v_award.savings_eur,
      'savings_pct',v_award.savings_pct,
      'reason',v_award.reason,
      'approval_id',v_approval_id
    ),
    v_user_id
  );

  perform private.rfqh13_consume_approval(v_approval_id,v_user_id);

  return jsonb_build_object(
    'award_id',v_award.id,
    'award_mode',v_award.award_mode,
    'supplier_count',v_award.supplier_count,
    'line_count',v_award.line_count,
    'total_tonnes',v_award.total_tonnes,
    'total_eur',v_award.total_eur,
    'target_total_eur',v_award.target_total_eur,
    'savings_eur',v_award.savings_eur,
    'savings_pct',v_award.savings_pct,
    'po_drafts',v_po_json
  );
end;
$function$;

CREATE OR REPLACE FUNCTION private.rfqh9_prepare_issue_impl(p_po_draft_id uuid, p_token_hash text, p_idempotency_key text, p_buyer_message text, p_confirmation_due_at timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user_id uuid:=auth.uid();
  v_po public.buyer_purchase_order_drafts%rowtype;
  v_org public.organizations%rowtype;
  v_version_no integer;
  v_version_id uuid;
  v_snapshot jsonb;
  v_snapshot_hash text;
  v_po_number text;
  v_line_count integer;
  v_approval_id uuid;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode='42501';
  end if;

  if p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid PO token hash';
  end if;

  if nullif(btrim(coalesce(p_idempotency_key,'')),'') is null then
    raise exception 'PO issue idempotency key required';
  end if;

  if p_confirmation_due_at is not null and p_confirmation_due_at<=now() then
    raise exception 'PO confirmation deadline must be in the future';
  end if;

  if p_buyer_message is not null and char_length(p_buyer_message)>4000 then
    raise exception 'Buyer message exceeds maximum length';
  end if;

  select * into v_po
  from public.buyer_purchase_order_drafts p
  where p.id=p_po_draft_id
    and p.owner_user_id=v_user_id
  for update;

  if not found then
    raise exception 'PO draft not found or not accessible' using errcode='42501';
  end if;
  perform private.super_ai1_c2_require_legacy(v_po.rfq_id);

  if v_po.status not in('draft','change_requested','supplier_rejected') then
    raise exception 'PO cannot be issued in current status';
  end if;

  v_approval_id:=private.rfqh13_assert_po_approval(
    v_po.id,p_buyer_message,p_confirmation_due_at
  );

  select * into v_org from public.organizations o where o.id=v_po.organization_id;

  select count(*)::int into v_line_count
  from public.buyer_purchase_order_lines l
  where l.po_draft_id=v_po.id;

  if v_line_count<1 then
    raise exception 'PO has no lines';
  end if;

  select coalesce(max(v.version_no),0)+1
  into v_version_no
  from public.buyer_purchase_order_versions v
  where v.po_draft_id=v_po.id;

  v_po_number:=v_po.po_draft_ref||'/V'||v_version_no::text;

  select jsonb_build_object(
    'po_draft_id',v_po.id,
    'rfq_id',v_po.rfq_id,
    'award_id',v_po.award_id,
    'po_number',v_po_number,
    'version_no',v_version_no,
    'buyer_organization_name',v_org.name,
    'buyer_organization_country',v_org.country_code,
    'supplier_name',v_po.supplier_name_snapshot,
    'supplier_email',v_po.supplier_email_snapshot,
    'currency_code',v_po.currency_code,
    'incoterm',v_po.incoterm,
    'payment_terms',v_po.payment_terms,
    'delivery_date',v_po.delivery_date,
    'lead_time_days',v_po.lead_time_days,
    'total_tonnes',v_po.total_tonnes,
    'total_eur',v_po.total_eur,
    'notes',v_po.notes,
    'lines',coalesce((
      select jsonb_agg(jsonb_build_object(
        'source_po_line_id',l.id,
        'rfq_line_id',l.rfq_line_id,
        'line_position',l.line_position,
        'description',l.description,
        'standard_code',l.standard_code,
        'grade_code',l.grade_code,
        'finish_code',l.finish_code,
        'awarded_tonnes',l.awarded_tonnes,
        'awarded_meters',l.awarded_meters,
        'unit_eur_t',l.unit_eur_t,
        'unit_eur_m',l.unit_eur_m,
        'line_total_eur',l.line_total_eur,
        'lead_time_days',l.lead_time_days,
        'delivery_date',l.delivery_date
      ) order by l.line_position)
      from public.buyer_purchase_order_lines l
      where l.po_draft_id=v_po.id
    ),'[]'::jsonb)
  ) into v_snapshot;

  v_snapshot_hash:=encode(extensions.digest(v_snapshot::text,'sha256'),'hex');

  update public.buyer_purchase_order_versions
  set status='superseded',updated_at=now()
  where po_draft_id=v_po.id
    and status in('issued','supplier_rejected','change_requested');

  insert into public.buyer_purchase_order_versions(
    po_draft_id,rfq_id,supplier_id,owner_user_id,organization_id,
    version_no,status,token_hash,idempotency_key,po_number,
    buyer_organization_name_snapshot,supplier_name_snapshot,supplier_email_snapshot,
    currency_code,incoterm,payment_terms,delivery_date,lead_time_days,
    total_tonnes,total_eur,buyer_message,notes,confirmation_due_at,
    snapshot,snapshot_sha256
  ) values(
    v_po.id,v_po.rfq_id,v_po.supplier_id,v_user_id,v_po.organization_id,
    v_version_no,'issued',p_token_hash,p_idempotency_key,v_po_number,
    v_org.name,v_po.supplier_name_snapshot,v_po.supplier_email_snapshot,
    v_po.currency_code,v_po.incoterm,v_po.payment_terms,v_po.delivery_date,v_po.lead_time_days,
    v_po.total_tonnes,v_po.total_eur,nullif(btrim(coalesce(p_buyer_message,'')),''),
    v_po.notes,p_confirmation_due_at,v_snapshot,v_snapshot_hash
  )
  returning id into v_version_id;

  insert into public.buyer_purchase_order_version_lines(
    po_version_id,source_po_line_id,rfq_line_id,owner_user_id,organization_id,
    line_position,description,standard_code,grade_code,finish_code,
    awarded_tonnes,awarded_meters,unit_eur_t,unit_eur_m,line_total_eur,
    lead_time_days,delivery_date
  )
  select
    v_version_id,l.id,l.rfq_line_id,v_user_id,v_po.organization_id,
    l.line_position,l.description,l.standard_code,l.grade_code,l.finish_code,
    l.awarded_tonnes,l.awarded_meters,l.unit_eur_t,l.unit_eur_m,l.line_total_eur,
    l.lead_time_days,l.delivery_date
  from public.buyer_purchase_order_lines l
  where l.po_draft_id=v_po.id
  order by l.line_position;

  update public.buyer_purchase_order_drafts
  set status='issued',issued_at=now(),updated_at=now()
  where id=v_po.id;

  perform private.rfqh3_log_event(
    v_po.rfq_id,v_po.supplier_id,v_user_id,v_po.organization_id,
    'purchase_order_issued',
    jsonb_build_object(
      'po_draft_id',v_po.id,
      'po_version_id',v_version_id,
      'version_no',v_version_no,
      'po_number',v_po_number,
      'snapshot_sha256',v_snapshot_hash,
      'confirmation_due_at',p_confirmation_due_at,
      'approval_id',v_approval_id
    ),
    v_user_id
  );

  perform private.rfqh13_consume_approval(v_approval_id,v_user_id);

  return jsonb_build_object(
    'po_draft_id',v_po.id,
    'po_version_id',v_version_id,
    'version_no',v_version_no,
    'po_number',v_po_number,
    'snapshot_sha256',v_snapshot_hash,
    'supplier_name',v_po.supplier_name_snapshot,
    'supplier_email',v_po.supplier_email_snapshot,
    'buyer_organization_name',v_org.name,
    'confirmation_due_at',p_confirmation_due_at
  );
end;
$function$;

create or replace function private.rfqh7_link_commercial_order_impl(
  p_po_draft_id uuid,
  p_order_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_user_id uuid:=auth.uid();
  v_po public.buyer_purchase_order_drafts%rowtype;
  v_order public.orders%rowtype;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode='42501';
  end if;

  select * into v_po
  from public.buyer_purchase_order_drafts p
  where p.id=p_po_draft_id
    and p.owner_user_id=v_user_id
  for update;

  if not found then
    raise exception 'PO draft not found or not accessible' using errcode='42501';
  end if;
  perform private.super_ai1_c2_require_legacy(v_po.rfq_id);

  select * into v_order
  from public.orders o
  where o.id=p_order_id
    and o.organization_id=v_po.organization_id;

  if not found then
    raise exception 'Commercial order not found in the same organization';
  end if;

  if not public.is_organization_member(v_po.organization_id,false) then
    raise exception 'Organization access required' using errcode='42501';
  end if;

  update public.buyer_purchase_order_drafts
  set commercial_order_id=p_order_id,updated_at=now()
  where id=v_po.id;

  perform private.rfqh3_log_event(
    v_po.rfq_id,v_po.supplier_id,v_user_id,v_po.organization_id,
    'purchase_order_commercial_order_linked',
    jsonb_build_object(
      'po_draft_id',v_po.id,
      'commercial_order_id',p_order_id
    ),
    v_user_id
  );

  return jsonb_build_object(
    'po_draft_id',v_po.id,
    'commercial_order_id',p_order_id
  );
end;
$$;

create or replace function private.rfqh9_update_po_terms_impl(
  p_po_draft_id uuid,
  p_incoterm text,
  p_payment_terms text,
  p_delivery_date date,
  p_lead_time_days integer,
  p_notes text
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_user_id uuid:=auth.uid();
  v_po public.buyer_purchase_order_drafts%rowtype;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode='42501';
  end if;

  select * into v_po
  from public.buyer_purchase_order_drafts p
  where p.id=p_po_draft_id
    and p.owner_user_id=v_user_id
  for update;

  if not found then
    raise exception 'PO draft not found or not accessible' using errcode='42501';
  end if;
  perform private.super_ai1_c2_require_legacy(v_po.rfq_id);

  if v_po.status not in('draft','change_requested','supplier_rejected') then
    raise exception 'PO terms cannot be changed in current status';
  end if;

  if p_lead_time_days is not null and (p_lead_time_days<0 or p_lead_time_days>3650) then
    raise exception 'Lead time is not valid';
  end if;

  if p_notes is not null and char_length(p_notes)>4000 then
    raise exception 'PO notes exceed maximum length';
  end if;

  update public.buyer_purchase_order_drafts
  set incoterm=nullif(btrim(coalesce(p_incoterm,'')),''),
      payment_terms=nullif(btrim(coalesce(p_payment_terms,'')),''),
      delivery_date=p_delivery_date,
      lead_time_days=p_lead_time_days,
      notes=nullif(btrim(coalesce(p_notes,'')),''),
      status='draft',
      updated_at=now()
  where id=v_po.id;

  perform private.rfqh3_log_event(
    v_po.rfq_id,v_po.supplier_id,v_user_id,v_po.organization_id,
    'purchase_order_terms_updated',
    jsonb_build_object('po_draft_id',v_po.id),
    v_user_id
  );

  return jsonb_build_object('po_draft_id',v_po.id,'status','draft');
end;
$$;

create or replace function private.rfqh9_mark_issue_delivery_impl(
  p_po_version_id uuid,
  p_status text,
  p_provider text,
  p_provider_message_id text,
  p_error text
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_user_id uuid:=auth.uid();
  v_version public.buyer_purchase_order_versions%rowtype;
  v_status text:=lower(btrim(coalesce(p_status,'')));
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode='42501';
  end if;

  if v_status not in('sent','failed','skipped') then
    raise exception 'Invalid PO delivery status';
  end if;

  select * into v_version
  from public.buyer_purchase_order_versions v
  where v.id=p_po_version_id
    and v.owner_user_id=v_user_id
  for update;

  if not found then
    raise exception 'PO version not found or not accessible' using errcode='42501';
  end if;
  perform private.super_ai1_c2_require_legacy(v_version.rfq_id);

  update public.buyer_purchase_order_versions
  set delivery_status=v_status,
      provider=nullif(btrim(coalesce(p_provider,'')),''),
      provider_message_id=case when v_status='sent' then nullif(btrim(coalesce(p_provider_message_id,'')),'') else provider_message_id end,
      delivery_error=case when v_status='failed' then left(coalesce(p_error,'PO delivery failed'),1000) else null end,
      updated_at=now()
  where id=v_version.id;

  perform private.rfqh3_log_event(
    v_version.rfq_id,v_version.supplier_id,v_user_id,v_version.organization_id,
    case when v_status='sent' then 'purchase_order_delivery_sent'
         when v_status='failed' then 'purchase_order_delivery_failed'
         else 'purchase_order_delivery_skipped' end,
    jsonb_build_object(
      'po_version_id',v_version.id,
      'provider',p_provider,
      'provider_message_id',p_provider_message_id,
      'error',p_error
    ),
    v_user_id
  );

  return jsonb_build_object('po_version_id',v_version.id,'delivery_status',v_status);
end;
$$;

create or replace function rfqh_secure.rfqh9_supplier_decide_impl(
  p_token_hash text,
  p_decision text,
  p_message text,
  p_confirmed_delivery_date date,
  p_supplier_reference text
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_version public.buyer_purchase_order_versions%rowtype;
  v_existing public.buyer_purchase_order_supplier_responses%rowtype;
  v_decision text:=lower(btrim(coalesce(p_decision,'')));
  v_message text:=nullif(btrim(coalesce(p_message,'')),'');
  v_reference text:=nullif(btrim(coalesce(p_supplier_reference,'')),'');
begin
  if v_decision not in('confirmed','rejected','change_requested') then
    raise exception 'Invalid supplier PO decision';
  end if;

  if v_message is not null and char_length(v_message)>4000 then
    raise exception 'Supplier message exceeds maximum length';
  end if;

  if v_reference is not null and char_length(v_reference)>200 then
    raise exception 'Supplier reference exceeds maximum length';
  end if;

  if v_decision in('rejected','change_requested') and v_message is null then
    raise exception 'Supplier message is required for rejection or change request';
  end if;

  select * into v_version
  from public.buyer_purchase_order_versions v
  where v.token_hash=p_token_hash
  for update;

  if not found then
    raise exception 'PO link is invalid' using errcode='42501';
  end if;
  perform private.super_ai1_c2_require_legacy(v_version.rfq_id);

  if v_version.status<>'issued' then
    select * into v_existing
    from public.buyer_purchase_order_supplier_responses r
    where r.po_version_id=v_version.id;

    if found then
      return jsonb_build_object(
        'po_version_id',v_version.id,
        'decision',v_existing.decision,
        'already_responded',true
      );
    end if;

    raise exception 'PO version is not open for supplier response';
  end if;

  if v_version.confirmation_due_at is not null and v_version.confirmation_due_at<=now() then
    raise exception 'PO confirmation deadline has passed';
  end if;

  if v_decision='confirmed'
     and p_confirmed_delivery_date is not null
     and v_version.delivery_date is distinct from p_confirmed_delivery_date then
    raise exception 'Confirmed delivery date must match issued PO; request a change instead';
  end if;

  insert into public.buyer_purchase_order_supplier_responses(
    po_version_id,po_draft_id,rfq_id,supplier_id,owner_user_id,organization_id,
    decision,message,confirmed_delivery_date,supplier_reference
  ) values(
    v_version.id,v_version.po_draft_id,v_version.rfq_id,v_version.supplier_id,
    v_version.owner_user_id,v_version.organization_id,
    v_decision,v_message,
    case
      when v_decision='confirmed' then coalesce(p_confirmed_delivery_date,v_version.delivery_date)
      else p_confirmed_delivery_date
    end,
    v_reference
  )
  returning * into v_existing;

  update public.buyer_purchase_order_versions
  set status=case
        when v_decision='confirmed' then 'supplier_confirmed'
        when v_decision='rejected' then 'supplier_rejected'
        else 'change_requested'
      end,
      supplier_responded_at=now(),
      updated_at=now()
  where id=v_version.id;

  update public.buyer_purchase_order_drafts
  set status=case
        when v_decision='confirmed' then 'supplier_confirmed'
        when v_decision='rejected' then 'supplier_rejected'
        else 'change_requested'
      end,
      delivery_date=case
        when v_decision='confirmed' then coalesce(p_confirmed_delivery_date,v_version.delivery_date)
        else delivery_date
      end,
      updated_at=now()
  where id=v_version.po_draft_id;

  perform private.rfqh3_log_event(
    v_version.rfq_id,v_version.supplier_id,v_version.owner_user_id,v_version.organization_id,
    case when v_decision='confirmed' then 'purchase_order_supplier_confirmed'
         when v_decision='rejected' then 'purchase_order_supplier_rejected'
         else 'purchase_order_supplier_change_requested' end,
    jsonb_build_object(
      'po_draft_id',v_version.po_draft_id,
      'po_version_id',v_version.id,
      'version_no',v_version.version_no,
      'decision',v_decision,
      'message',v_message,
      'confirmed_delivery_date',
        case when v_decision='confirmed'
          then coalesce(p_confirmed_delivery_date,v_version.delivery_date)
          else p_confirmed_delivery_date end,
      'supplier_reference',v_reference
    ),
    null
  );

  return jsonb_build_object(
    'po_version_id',v_version.id,
    'decision',v_decision,
    'already_responded',false
  );
end;
$$;

create or replace function private.rfqh13_request_approval_impl(
  p_rfq_id uuid,
  p_action_type text,
  p_po_draft_id uuid,
  p_reason text,
  p_context jsonb
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_actor uuid := auth.uid();
  v_campaign public.buyer_rfq_campaigns%rowtype;
  v_governance public.buyer_procurement_governance%rowtype;
  v_required boolean;
  v_hash text;
  v_expiry_hours integer;
  v_existing public.buyer_procurement_approvals%rowtype;
  v_approval public.buyer_procurement_approvals%rowtype;
  v_due timestamptz;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if p_action_type not in ('award','po_issue') then raise exception 'Unsupported approval action'; end if;
  if not private.rfqh13_can_manage_rfq(p_rfq_id,v_actor) then
    raise exception 'RFQ collaborator access required' using errcode='42501';
  end if;
  select * into v_campaign from public.buyer_rfq_campaigns r where r.id=p_rfq_id;
  if not found then raise exception 'RFQ not found'; end if;
  perform private.super_ai1_c2_require_legacy(p_rfq_id);
  select * into v_governance from public.buyer_procurement_governance g
  where g.organization_id=v_campaign.organization_id;
  v_expiry_hours:=coalesce(v_governance.approval_expiry_hours,168);
  v_required:=case p_action_type
    when 'award' then coalesce(v_governance.require_award_approval,false)
    else coalesce(v_governance.require_po_approval,false)
  end;
  if not v_required then return jsonb_build_object('required',false,'status','not_required'); end if;

  if p_action_type='award' then
    v_hash:=private.rfqh13_award_fingerprint(
      p_rfq_id,p_reason,coalesce(p_context->'allocations','[]'::jsonb)
    );
  else
    if p_po_draft_id is null then raise exception 'PO draft is required'; end if;
    if not exists(select 1 from public.buyer_purchase_order_drafts p where p.id=p_po_draft_id and p.rfq_id=p_rfq_id)
      then raise exception 'PO draft does not belong to RFQ'; end if;
    begin
      v_due:=nullif(p_context->>'confirmation_due_at','')::timestamptz;
    exception when others then
      raise exception 'Invalid PO confirmation deadline';
    end;
    v_hash:=private.rfqh13_po_fingerprint(p_po_draft_id,p_context->>'buyer_message',v_due);
  end if;

  update public.buyer_procurement_approvals
  set status='expired',updated_at=now()
  where rfq_id=p_rfq_id and action_type=p_action_type
    and coalesce(po_draft_id,'00000000-0000-0000-0000-000000000000'::uuid)
        =coalesce(p_po_draft_id,'00000000-0000-0000-0000-000000000000'::uuid)
    and status in ('pending','approved') and expires_at<=now();

  select * into v_existing
  from public.buyer_procurement_approvals a
  where a.rfq_id=p_rfq_id and a.action_type=p_action_type
    and coalesce(a.po_draft_id,'00000000-0000-0000-0000-000000000000'::uuid)
        =coalesce(p_po_draft_id,'00000000-0000-0000-0000-000000000000'::uuid)
    and a.payload_sha256=v_hash and a.status in ('pending','approved') and a.expires_at>now()
  order by case a.status when 'approved' then 0 else 1 end,a.requested_at desc
  limit 1;

  if found then
    return jsonb_build_object(
      'required',true,'approval_id',v_existing.id,'status',v_existing.status,
      'expires_at',v_existing.expires_at,'payload_sha256',v_existing.payload_sha256
    );
  end if;

  insert into public.buyer_procurement_approvals(
    rfq_id,po_draft_id,organization_id,action_type,payload_sha256,status,
    reason,requested_by,expires_at
  ) values(
    p_rfq_id,p_po_draft_id,v_campaign.organization_id,p_action_type,v_hash,'pending',
    nullif(btrim(coalesce(p_reason,'')),''),v_actor,now()+make_interval(hours=>v_expiry_hours)
  )
  returning * into v_approval;

  perform private.rfqh3_log_event(
    p_rfq_id,null,v_campaign.owner_user_id,v_campaign.organization_id,
    'procurement_approval_requested',
    jsonb_build_object(
      'approval_id',v_approval.id,'action_type',p_action_type,
      'po_draft_id',p_po_draft_id,'expires_at',v_approval.expires_at,
      'payload_sha256',v_hash
    ),v_actor
  );
  return jsonb_build_object(
    'required',true,'approval_id',v_approval.id,'status',v_approval.status,
    'expires_at',v_approval.expires_at,'payload_sha256',v_hash
  );
end;
$$;

create or replace function private.rfqh13_decide_approval_impl(
  p_approval_id uuid,
  p_decision text,
  p_note text
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_actor uuid := auth.uid();
  v_approval public.buyer_procurement_approvals%rowtype;
  v_campaign public.buyer_rfq_campaigns%rowtype;
  v_status text;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if p_decision not in ('approved','rejected') then raise exception 'Decision must be approved or rejected'; end if;
  select * into v_approval from public.buyer_procurement_approvals a where a.id=p_approval_id for update;
  if not found then raise exception 'Approval request not found'; end if;
  if not private.rfqh13_can_approve_rfq(v_approval.rfq_id,v_actor) then
    raise exception 'Procurement approver role required' using errcode='42501';
  end if;
  perform private.super_ai1_c2_require_legacy(v_approval.rfq_id);
  if v_approval.requested_by=v_actor then raise exception 'Requester cannot approve or reject own request'; end if;
  if v_approval.status<>'pending' then raise exception 'Approval request is not pending'; end if;
  select * into v_campaign from public.buyer_rfq_campaigns r where r.id=v_approval.rfq_id;
  if v_approval.expires_at<=now() then
    update public.buyer_procurement_approvals set status='expired',updated_at=now() where id=v_approval.id;
    raise exception 'Approval request has expired';
  end if;
  if p_decision='rejected' and char_length(btrim(coalesce(p_note,'')))<3 then
    raise exception 'Rejection note is required';
  end if;
  v_status:=p_decision;
  update public.buyer_procurement_approvals
  set status=v_status,decided_by=v_actor,decided_at=now(),
      decision_note=nullif(btrim(coalesce(p_note,'')),''),updated_at=now()
  where id=v_approval.id;

  perform private.rfqh3_log_event(
    v_approval.rfq_id,null,v_campaign.owner_user_id,v_approval.organization_id,
    'procurement_approval_'||v_status,
    jsonb_build_object(
      'approval_id',v_approval.id,'action_type',v_approval.action_type,
      'po_draft_id',v_approval.po_draft_id,'decision_note',nullif(btrim(coalesce(p_note,'')),'')
    ),v_actor
  );
  return jsonb_build_object('approval_id',v_approval.id,'status',v_status);
end;
$$;

-- Defense in depth for direct service-role writes. No caller grants. A fixed
-- trigger resolves both old and new parent RFQs; cannot relabel a governed row
-- as ordinary. Deletion/retention policies are intentionally not changed.
create function private.super_ai1_c2_order_row_guard()
returns trigger language plpgsql volatile security definer set search_path='' set lock_timeout='1500ms' as $fn$
declare j jsonb; keys uuid[]; parent uuid; rfq uuid;
begin
  if tg_table_schema<>'public' or tg_table_name not in ('buyer_procurement_approvals','buyer_purchase_order_drafts','buyer_purchase_order_lines','buyer_purchase_order_supplier_responses','buyer_purchase_order_version_lines','buyer_purchase_order_versions','buyer_rfq_award_allocations','buyer_rfq_awards')
    or tg_op not in ('INSERT','UPDATE') then raise exception 'C2A4_TRIGGER_SCOPE' using errcode='42501'; end if;
  foreach j in array (case when tg_op='UPDATE' then array[to_jsonb(old),to_jsonb(new)] else array[to_jsonb(new)] end)
  loop
    keys:=array[]::uuid[];
    if j->>'rfq_id' is not null then keys:=array_append(keys,(j->>'rfq_id')::uuid); end if;
    if j->>'award_id' is not null then
      select a.rfq_id into parent from public.buyer_rfq_awards a where a.id=(j->>'award_id')::uuid;
      if not found then raise exception 'C2A4_ORDER_PARENT' using errcode='42501'; end if;
      keys:=array_append(keys,parent);
    end if;
    if j->>'po_draft_id' is not null then
      select a.rfq_id into parent from public.buyer_purchase_order_drafts a where a.id=(j->>'po_draft_id')::uuid;
      if not found then raise exception 'C2A4_ORDER_PARENT' using errcode='42501'; end if;
      keys:=array_append(keys,parent);
    end if;
    if j->>'po_version_id' is not null then
      select a.rfq_id into parent from public.buyer_purchase_order_versions a where a.id=(j->>'po_version_id')::uuid;
      if not found then raise exception 'C2A4_ORDER_PARENT' using errcode='42501'; end if;
      keys:=array_append(keys,parent);
    end if;
    if j->>'award_allocation_id' is not null then
      select a.rfq_id into parent from public.buyer_rfq_award_allocations a where a.id=(j->>'award_allocation_id')::uuid;
      if not found then raise exception 'C2A4_ORDER_PARENT' using errcode='42501'; end if;
      keys:=array_append(keys,parent);
    end if;
    if j->>'source_po_line_id' is not null then
      select a.rfq_id into parent from public.buyer_purchase_order_lines l join public.buyer_purchase_order_drafts a on a.id=l.po_draft_id where l.id=(j->>'source_po_line_id')::uuid;
      if not found then raise exception 'C2A4_ORDER_PARENT' using errcode='42501'; end if;
      keys:=array_append(keys,parent);
    end if;
    if cardinality(keys)=0 then raise exception 'C2A4_ORDER_PARENT' using errcode='42501'; end if;
    rfq:=keys[1];
    if rfq is null or exists(select 1 from unnest(keys) k where k is distinct from rfq)
      then raise exception 'C2A4_ORDER_PARENT' using errcode='42501'; end if;
    perform private.super_ai1_c2_require_legacy(rfq);
  end loop;
  return new;
end;
$fn$;
revoke all on function private.super_ai1_c2_order_row_guard() from public,anon,authenticated,service_role;
create trigger super_ai1_c2_order_row_guard before insert or update on public.buyer_procurement_approvals
for each row execute function private.super_ai1_c2_order_row_guard();
create trigger super_ai1_c2_order_row_guard before insert or update on public.buyer_purchase_order_drafts
for each row execute function private.super_ai1_c2_order_row_guard();
create trigger super_ai1_c2_order_row_guard before insert or update on public.buyer_purchase_order_lines
for each row execute function private.super_ai1_c2_order_row_guard();
create trigger super_ai1_c2_order_row_guard before insert or update on public.buyer_purchase_order_supplier_responses
for each row execute function private.super_ai1_c2_order_row_guard();
create trigger super_ai1_c2_order_row_guard before insert or update on public.buyer_purchase_order_version_lines
for each row execute function private.super_ai1_c2_order_row_guard();
create trigger super_ai1_c2_order_row_guard before insert or update on public.buyer_purchase_order_versions
for each row execute function private.super_ai1_c2_order_row_guard();
create trigger super_ai1_c2_order_row_guard before insert or update on public.buyer_rfq_award_allocations
for each row execute function private.super_ai1_c2_order_row_guard();
create trigger super_ai1_c2_order_row_guard before insert or update on public.buyer_rfq_awards
for each row execute function private.super_ai1_c2_order_row_guard();

-- Exact ordinary PO egress authorization. Does not issue or approve an order.
create function private.super_ai1_c2_po_preflight(p_version uuid,p_token_hash text,p_recipient text,p_key text)
returns boolean language plpgsql volatile security definer set search_path='' set lock_timeout='1500ms' as $fn$
declare v public.buyer_purchase_order_versions%rowtype;
begin
  perform private.super_ai1_e1b2_session();
  if p_version is null or p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
    or p_recipient is null or p_recipient<>lower(btrim(p_recipient)) or char_length(p_recipient)>254
    or p_key is null then return false; end if;
  select * into v from public.buyer_purchase_order_versions where id=p_version and owner_user_id=auth.uid();
  if not found then return false; end if;
  perform private.super_ai1_c2_require_legacy(v.rfq_id);
  return exists(select 1 from public.buyer_purchase_order_versions x
    join public.buyer_purchase_order_drafts p on p.id=x.po_draft_id and p.rfq_id=x.rfq_id
      and p.owner_user_id=x.owner_user_id and p.organization_id=x.organization_id and p.supplier_id=x.supplier_id
    join public.buyer_rfq_campaigns r on r.id=x.rfq_id and r.owner_user_id=x.owner_user_id and r.organization_id=x.organization_id
    where x.id=p_version and x.owner_user_id=auth.uid() and x.status='issued' and p.status='issued'
      and x.delivery_status='pending' and x.provider_message_id is null and x.token_hash=p_token_hash
      and (x.confirmation_due_at is null or x.confirmation_due_at>clock_timestamp())
      and x.idempotency_key=p_key and p_key='rfqh9-'||x.po_draft_id::text||'-issue-v'||x.version_no::text
      and lower(btrim(x.supplier_email_snapshot))=p_recipient
      and lower(btrim(p.supplier_email_snapshot))=p_recipient
      and exists(select 1 from public.organization_memberships m where m.organization_id=x.organization_id
        and m.user_id=auth.uid() and m.status='active' and m.role in ('admin','member'))
      and not private.office_write_denied(x.organization_id,'purchasing')
      and (public.lr5_account_lifecycle_state()->>'access_suspended')='false'
      and (public.lr5_current_legal_acceptance_state()->>'accepted')='true'
      and not exists(select 1 from public.buyer_rfq_email_suppressions s where s.email_normalized=p_recipient));
exception when insufficient_privilege or lock_not_available or serialization_failure then return false;
end;
$fn$;
revoke all on function private.super_ai1_c2_po_preflight(uuid,text,text,text) from public,anon,authenticated,service_role;
grant execute on function private.super_ai1_c2_po_preflight(uuid,text,text,text) to authenticated;
create function public.rfqh9_delivery_preflight(p_po_version_id uuid,p_token_hash text,p_recipient_email text,p_idempotency_key text)
returns boolean language sql volatile security invoker set search_path=''
as $$ select private.super_ai1_c2_po_preflight(p_po_version_id,p_token_hash,p_recipient_email,p_idempotency_key); $$;
revoke all on function public.rfqh9_delivery_preflight(uuid,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.rfqh9_delivery_preflight(uuid,text,text,text) to authenticated;
notify pgrst,'reload schema';


-- SOURCE super_ai1_c2a44_scoped_readers_candidate.sql GIT BLOB 6734026d5acd4f8b3223e994c30b05f4b2d8ebc7
-- A4.4 review only: restore the previously qualified scoped read decision and
-- adaptive optimization on the exact current canonical reader bodies.
-- No replacement of the 25 installed core routines, no new caller grants.
DO $reader_gate$ BEGIN
  if current_database()<>'postgres' or current_user<>'postgres' or session_user<>'postgres' or to_regclass('private.super_ai1_c1_admissions') is null or to_regprocedure('private.super_ai1_c2_scoped_candidates_core(uuid,text,integer)') is not null then raise exception 'A44_READER_TARGET' using errcode='55000'; end if;
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('private.distinta2_supplier_picker_impl(uuid)') and md5(p.prosrc)='73f696892854e7c27ef5ddd24f3ba4b3' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=true and p.provolatile::text='s' and p.proconfig=array['search_path=""'] and has_function_privilege('authenticated',p.oid,'execute')=true and not has_function_privilege('anon',p.oid,'execute') and not has_function_privilege('service_role',p.oid,'execute') and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) e where e.grantee<>p.proowner and (e.grantee<> (select oid from pg_roles where rolname='authenticated') or not true or e.is_grantable))) then raise exception 'A44_READER_SOURCE_ACL_DRIFT: private.distinta2_supplier_picker_impl(uuid)' using errcode='55000'; end if;
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('private.rfqh2_supplier_candidates_impl(uuid,text,integer)') and md5(p.prosrc)='fe645f627065b4d3acef12a0f3ee76e5' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=true and p.provolatile::text='s' and p.proconfig=array['search_path=""'] and has_function_privilege('authenticated',p.oid,'execute')=true and not has_function_privilege('anon',p.oid,'execute') and not has_function_privilege('service_role',p.oid,'execute') and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) e where e.grantee<>p.proowner and (e.grantee<> (select oid from pg_roles where rolname='authenticated') or not true or e.is_grantable))) then raise exception 'A44_READER_SOURCE_ACL_DRIFT: private.rfqh2_supplier_candidates_impl(uuid,text,integer)' using errcode='55000'; end if;
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('private.netpro1b_allowed_for(uuid,text,text)') and md5(p.prosrc)='6cb56d82f27e3164fffc4e23a96dc6b9' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=true and p.provolatile::text='s' and p.proconfig=array['search_path=""'] and has_function_privilege('authenticated',p.oid,'execute')=true and not has_function_privilege('anon',p.oid,'execute') and not has_function_privilege('service_role',p.oid,'execute') and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) e where e.grantee<>p.proowner and (e.grantee<> (select oid from pg_roles where rolname='authenticated') or not true or e.is_grantable))) then raise exception 'A44_READER_SOURCE_ACL_DRIFT: private.netpro1b_allowed_for(uuid,text,text)' using errcode='55000'; end if;
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('private.netpro1b_europe_country(text)') and md5(p.prosrc)='50683aba38557125f6b3d8dd92f60608' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=false and p.provolatile::text='i' and p.proconfig=array['search_path=""'] and has_function_privilege('authenticated',p.oid,'execute')=true and not has_function_privilege('anon',p.oid,'execute') and not has_function_privilege('service_role',p.oid,'execute') and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) e where e.grantee<>p.proowner and (e.grantee<> (select oid from pg_roles where rolname='authenticated') or not true or e.is_grantable))) then raise exception 'A44_READER_SOURCE_ACL_DRIFT: private.netpro1b_europe_country(text)' using errcode='55000'; end if;
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('private.netpro1b_module_role(text)') and md5(p.prosrc)='38885f6a2f29f379f9aca6467b23733c' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=false and p.provolatile::text='i' and p.proconfig=array['search_path=""'] and has_function_privilege('authenticated',p.oid,'execute')=true and not has_function_privilege('anon',p.oid,'execute') and not has_function_privilege('service_role',p.oid,'execute') and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) e where e.grantee<>p.proowner and (e.grantee<> (select oid from pg_roles where rolname='authenticated') or not true or e.is_grantable))) then raise exception 'A44_READER_SOURCE_ACL_DRIFT: private.netpro1b_module_role(text)' using errcode='55000'; end if;
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('private.rfqh2_best_network_contact(uuid)') and md5(p.prosrc)='d1f644a79c396f4899cd9b81cd371a32' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=true and p.provolatile::text='s' and p.proconfig=array['search_path=""'] and has_function_privilege('authenticated',p.oid,'execute')=false and not has_function_privilege('anon',p.oid,'execute') and not has_function_privilege('service_role',p.oid,'execute') and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) e where e.grantee<>p.proowner and (e.grantee<> (select oid from pg_roles where rolname='authenticated') or not false or e.is_grantable))) then raise exception 'A44_READER_SOURCE_ACL_DRIFT: private.rfqh2_best_network_contact(uuid)' using errcode='55000'; end if;
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('private.super_ai1_e1b2_owner_scope(uuid)') and md5(p.prosrc)='de8f09419b1148ac346470cbff2e40ab' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=false and p.provolatile::text='s' and p.proconfig=array['search_path=""'] and has_function_privilege('authenticated',p.oid,'execute')=false and not has_function_privilege('anon',p.oid,'execute') and not has_function_privilege('service_role',p.oid,'execute') and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) e where e.grantee<>p.proowner and (e.grantee<> (select oid from pg_roles where rolname='authenticated') or not false or e.is_grantable))) then raise exception 'A44_READER_SOURCE_ACL_DRIFT: private.super_ai1_e1b2_owner_scope(uuid)' using errcode='55000'; end if;
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('private.super_ai1_e1b2_owner_scope_at(uuid,boolean)') and md5(p.prosrc)='5d2184cf8990e8eae0a717c16017182e' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=false and p.provolatile::text='s' and p.proconfig=array['search_path=""'] and has_function_privilege('authenticated',p.oid,'execute')=false and not has_function_privilege('anon',p.oid,'execute') and not has_function_privilege('service_role',p.oid,'execute') and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) e where e.grantee<>p.proowner and (e.grantee<> (select oid from pg_roles where rolname='authenticated') or not false or e.is_grantable))) then raise exception 'A44_READER_SOURCE_ACL_DRIFT: private.super_ai1_e1b2_owner_scope_at(uuid,boolean)' using errcode='55000'; end if;
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('private.super_ai1_e1b2_producer_eligible(uuid,uuid,uuid,text)') and md5(p.prosrc)='5f28bbefe857a61f17445f77a8644b74' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=false and p.provolatile::text='s' and p.proconfig=array['search_path=""'] and has_function_privilege('authenticated',p.oid,'execute')=false and not has_function_privilege('anon',p.oid,'execute') and not has_function_privilege('service_role',p.oid,'execute') and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) e where e.grantee<>p.proowner and (e.grantee<> (select oid from pg_roles where rolname='authenticated') or not false or e.is_grantable))) then raise exception 'A44_READER_SOURCE_ACL_DRIFT: private.super_ai1_e1b2_producer_eligible(uuid,uuid,uuid,text)' using errcode='55000'; end if;
  if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('private.super_ai1_e1b2_producer_eligible_at(uuid,uuid,uuid,text,boolean)') and md5(p.prosrc)='bde8ea6266d03cd4dae86279924731a9' and pg_get_userbyid(p.proowner)='postgres' and p.prosecdef=false and p.provolatile::text='s' and p.proconfig=array['search_path=""'] and has_function_privilege('authenticated',p.oid,'execute')=false and not has_function_privilege('anon',p.oid,'execute') and not has_function_privilege('service_role',p.oid,'execute') and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) e where e.grantee<>p.proowner and (e.grantee<> (select oid from pg_roles where rolname='authenticated') or not false or e.is_grantable))) then raise exception 'A44_READER_SOURCE_ACL_DRIFT: private.super_ai1_e1b2_producer_eligible_at(uuid,uuid,uuid,text,boolean)' using errcode='55000'; end if;
END $reader_gate$;

create function private.super_ai1_c2_scoped_candidates_core(
  p_rfq_id uuid,
  p_query text default null,
  p_limit integer default 30
)
returns jsonb
language plpgsql
stable
security invoker
set search_path=''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_rfq public.buyer_rfq_campaigns%rowtype;
  v_query text := nullif(btrim(coalesce(p_query,'')),'');
  v_limit integer := greatest(1,least(coalesce(p_limit,30),60));
  v_network_allowed boolean := false;
  v_scoped_allowed boolean := false;
  v_result jsonb;
begin
  if v_user_id is null then
    raise exception 'Authenticated user required' using errcode='42501';
  end if;

  select *
  into v_rfq
  from public.buyer_rfq_campaigns r
  where r.id=p_rfq_id
    and r.owner_user_id=v_user_id;

  if not found then
    raise exception 'RFQ not found or not owned by caller' using errcode='42501';
  end if;

  v_network_allowed :=
    private.pa1_3_network_access_allowed_for(v_rfq.organization_id);
  v_scoped_allowed := not coalesce(v_network_allowed,false)
    and private.super_ai1_e1b2_owner_scope(p_rfq_id) is not null
    and private.netpro1b_allowed_for(v_rfq.organization_id,'producers','IT');

  with recent as (
    select
      s.identity_key,
      'recent'::text as source,
      s.supplier_name as company_name,
      null::text as contact_name,
      s.supplier_email_normalized as email,
      null::text as country_code,
      s.delivery_channel,
      s.supplier_company_id,
      s.supplier_contact_id,
      s.supplier_network_company_id,
      s.supplier_network_contact_id,
      s.supplier_organization_id,
      10 as priority,
      max(s.created_at) as last_used_at
    from public.buyer_rfq_suppliers s
    join public.buyer_rfq_campaigns r on r.id=s.rfq_id
    where r.organization_id=v_rfq.organization_id
      and r.owner_user_id=v_user_id
      and s.rfq_id<>p_rfq_id
      and (v_network_allowed or not (s.supplier_network_company_id is not null or s.supplier_network_contact_id is not null or s.identity_source in ('network_company','network_contact') or s.identity_key like 'network_company:%')
        or (v_scoped_allowed and s.supplier_network_company_id is not null and s.supplier_network_contact_id is not null and s.supplier_email_normalized is not null and s.supplier_organization_id is null and s.supplier_company_id is null and s.supplier_contact_id is null and s.delivery_channel='email' and s.identity_source='network_contact' and s.identity_key='network_company:'||s.supplier_network_company_id::text and private.super_ai1_e1b2_producer_eligible(p_rfq_id,s.supplier_network_company_id,s.supplier_network_contact_id,s.supplier_email_normalized)))
      and (
        v_query is null
        or coalesce(s.supplier_name,'') ilike '%'||v_query||'%'
        or coalesce(s.supplier_email_normalized,'') ilike '%'||lower(v_query)||'%'
      )
    group by
      s.identity_key,s.supplier_name,s.supplier_email_normalized,
      s.delivery_channel,s.supplier_company_id,s.supplier_contact_id,
      s.supplier_network_company_id,s.supplier_network_contact_id,
      s.supplier_organization_id
  ),
  private_contacts as (
    select
      case
        when linked.organization_id is not null
          then 'organization:'||linked.organization_id::text
        when matched.network_company_id is not null
          then 'network_company:'||matched.network_company_id::text
        when c.id is not null
          then 'private_company:'||c.id::text
        else 'email:'||coalesce(ct.email_normalized,lower(btrim(ct.email)))
      end as identity_key,
      'private_contact'::text as source,
      coalesce(c.name,ct.full_name) as company_name,
      ct.full_name as contact_name,
      coalesce(ct.email_normalized,lower(btrim(ct.email))) as email,
      c.country as country_code,
      case when linked.organization_id is not null then 'both' else 'email' end as delivery_channel,
      c.id as supplier_company_id,
      ct.id as supplier_contact_id,
      matched.network_company_id as supplier_network_company_id,
      null::uuid as supplier_network_contact_id,
      linked.organization_id as supplier_organization_id,
      20 as priority,
      ct.created_at as last_used_at
    from public.contacts ct
    left join public.companies c
      on c.id=ct.company_id
     and c.organization_id=ct.organization_id
    left join lateral (
      select case
        when c.id is null then null::uuid
        else private.rfqh2_verified_network_match_for_private_company(
          v_rfq.organization_id,c.id
        )
      end as network_company_id
    ) matched on true
    left join lateral (
      select case
        when matched.network_company_id is null then null::uuid
        else private.rfqh2_linked_supplier_organization(
          matched.network_company_id,v_rfq.organization_id
        )
      end as organization_id
    ) linked on true
    where ct.organization_id=v_rfq.organization_id
      and nullif(coalesce(ct.email_normalized,lower(btrim(ct.email))), '') is not null
      and (
        v_query is null
        or ct.full_name ilike '%'||v_query||'%'
        or coalesce(c.name,'') ilike '%'||v_query||'%'
        or coalesce(ct.email_normalized,lower(btrim(ct.email))) ilike '%'||lower(v_query)||'%'
      )
  ),
  network as (
    select
      case
        when linked.organization_id is not null
          then 'organization:'||linked.organization_id::text
        else 'network_company:'||nc.id::text
      end as identity_key,
      case when best.network_contact_id is not null
        then 'network_contact' else 'network_company' end as source,
      coalesce(nullif(btrim(nc.trading_name),''),nc.legal_name) as company_name,
      best.display_name as contact_name,
      best.email,
      nc.country_code,
      case
        when linked.organization_id is not null and best.email is not null then 'both'
        when linked.organization_id is not null then 'platform'
        else 'email'
      end as delivery_channel,
      null::uuid as supplier_company_id,
      null::uuid as supplier_contact_id,
      nc.id as supplier_network_company_id,
      best.network_contact_id as supplier_network_contact_id,
      linked.organization_id as supplier_organization_id,
      30 as priority,
      nc.updated_at as last_used_at
    from public.network_companies nc
    left join lateral (
      select *
      from private.rfqh2_best_network_contact(nc.id)
    ) best on true
    left join lateral (
      select private.rfqh2_linked_supplier_organization(
        nc.id,v_rfq.organization_id
      ) as organization_id
    ) linked on true
    where (v_network_allowed or (v_scoped_allowed and best.network_contact_id is not null and best.email is not null
      and private.super_ai1_e1b2_producer_eligible(p_rfq_id,nc.id,best.network_contact_id,best.email)))
      and nc.publication_status='published'
      and nc.archived_at is null
      and (
        best.email is not null
        or linked.organization_id is not null
      )
      and (
        v_query is null
        or nc.id::text=lower(v_query)
        or nc.legal_name ilike '%'||v_query||'%'
        or coalesce(nc.trading_name,'') ilike '%'||v_query||'%'
        or coalesce(nc.vat_id,'') ilike '%'||v_query||'%'
        or coalesce(nc.website_domain,'') ilike '%'||lower(v_query)||'%'
        or coalesce(best.display_name,'') ilike '%'||v_query||'%'
        or coalesce(best.email,'') ilike '%'||lower(v_query)||'%'
      )
  ),
  all_candidates as (
    select * from recent
    union all
    select * from private_contacts
    union all
    select * from network
  ),
  ranked as (
    select
      a.*,
      row_number() over(
        partition by a.identity_key
        order by a.priority,a.last_used_at desc nulls last,a.company_name
      ) as rn
    from all_candidates a
    where not exists (
      select 1
      from public.buyer_rfq_suppliers current
      where current.rfq_id=p_rfq_id
        and (
          current.identity_key=a.identity_key
          or (
            a.supplier_organization_id is not null
            and current.supplier_organization_id=a.supplier_organization_id
          )
          or (
            a.supplier_network_company_id is not null
            and current.supplier_network_company_id=a.supplier_network_company_id
          )
          or (
            a.supplier_company_id is not null
            and current.supplier_company_id=a.supplier_company_id
          )
          or (
            a.email is not null
            and current.supplier_email_normalized=a.email
          )
        )
    )
  ),
  limited as (
    select *
    from ranked
    where rn=1
    order by priority,last_used_at desc nulls last,company_name
    limit v_limit
  )
  select jsonb_build_object(
    'contract','RFQH2-supplier-candidates-v1',
    'rfq_id',v_rfq.id,
    'network_enabled',(v_network_allowed or v_scoped_allowed),
    'legacy_full_network',v_network_allowed,
    'network_scoped',v_scoped_allowed,
    'candidates',
    coalesce(jsonb_agg(jsonb_build_object(
      'identity_key',identity_key,
      'source',source,
      'company_name',company_name,
      'contact_name',contact_name,
      'email',email,
      'country_code',country_code,
      'delivery_channel',delivery_channel,
      'supplier_company_id',supplier_company_id,
      'supplier_contact_id',supplier_contact_id,
      'supplier_network_company_id',supplier_network_company_id,
      'supplier_network_contact_id',supplier_network_contact_id,
      'supplier_organization_id',supplier_organization_id,
      'last_used_at',last_used_at
    ) order by priority,last_used_at desc nulls last,company_name),'[]'::jsonb)
  )
  into v_result
  from limited;

  return coalesce(v_result,jsonb_build_object(
    'contract','RFQH2-supplier-candidates-v1',
    'rfq_id',v_rfq.id,
    'network_enabled',(v_network_allowed or v_scoped_allowed),
    'legacy_full_network',v_network_allowed,
    'network_scoped',v_scoped_allowed,
    'candidates','[]'::jsonb
  ));
end;
$$;
revoke all on function private.super_ai1_c2_scoped_candidates_core(uuid,text,integer) from public,anon,authenticated,service_role;
create or replace function private.distinta2_supplier_picker_impl(p_rfq_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_rfq public.buyer_rfq_campaigns%rowtype;
  v_network_allowed boolean := false;
  v_scoped_allowed boolean := false;
  v_scoped_countries text[] := '{}'::text[];
  v_families text[] := '{}'::text[];
  v_buyer_country text;
  v_result jsonb;
begin
  if v_user_id is null then
    raise exception 'Authenticated user required' using errcode='42501';
  end if;

  select * into v_rfq
  from public.buyer_rfq_campaigns r
  where r.id=p_rfq_id
    and r.owner_user_id=v_user_id;
  if not found then
    raise exception 'RFQ not found or not owned by caller' using errcode='42501';
  end if;

  v_network_allowed := private.pa1_3_network_access_allowed_for(v_rfq.organization_id);
  v_scoped_allowed := not coalesce(v_network_allowed,false)
    and private.super_ai1_e1b2_owner_scope(p_rfq_id) is not null
    and private.netpro1b_allowed_for(v_rfq.organization_id,'producers','IT');
  if v_scoped_allowed then
    select coalesce(array_agg(c.country_code::text),'{}'::text[]) into v_scoped_countries
    from (select distinct country_code from public.network_companies
      where publication_status='published' and archived_at is null and country_code is not null) c
    where private.netpro1b_europe_country(c.country_code)
      and coalesce(private.netpro1b_allowed_for(v_rfq.organization_id,'producers',c.country_code),false);
  end if;
  if v_rfq.source_distinta_id is not null then
    v_families := private.distinta2_line_family_keys(v_rfq.source_distinta_id);
  end if;
  select o.country_code into v_buyer_country
  from public.organizations o where o.id=v_rfq.organization_id;

  with family_ids as (
    select f.id, coalesce(parent.canonical_key,f.canonical_key) as root_key, f.display_name
    from public.network_product_families f
    left join public.network_product_families parent on parent.id=f.parent_id
    where f.canonical_key=any(v_families)
       or parent.canonical_key=any(v_families)
  ),
  network_base as (
    select
      nc.id as network_company_id,
      coalesce(nullif(btrim(nc.trading_name),''),nc.legal_name) as company_name,
      nc.country_code,
      nc.verification_status,
      best.network_contact_id,
      best.display_name as contact_name,
      best.email,
      linked.organization_id
    from public.network_companies nc
    left join lateral (select * from private.rfqh2_best_network_contact(nc.id)) best on true
    left join lateral (
      select private.rfqh2_linked_supplier_organization(nc.id,v_rfq.organization_id) as organization_id
    ) linked on true
    where (v_network_allowed or (
      v_scoped_allowed and nc.country_code::text=any(v_scoped_countries)
      and best.network_contact_id is not null and best.email is not null
      and exists (select 1 from public.network_company_role_assignments a
        join public.network_company_roles r on r.id=a.role_id
        where a.company_id=nc.id and r.status='active'
          and r.canonical_key=private.netpro1b_module_role('producers'))
      and not exists (select 1 from public.organization_network_company_links l
        where l.network_company_id=nc.id and l.link_status='active')
      and exists (select 1 from public.network_contacts c
        where c.id=best.network_contact_id and c.company_id=nc.id
          and c.privacy_classification='company_channel'
          and c.verification_status='verified'
          and c.privacy_reviewed_at is not null and c.privacy_reviewed_by is not null)
      and best.email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
      and not exists (select 1 from public.buyer_rfq_email_suppressions s where s.email_normalized=best.email)
    ))
      and nc.publication_status='published'
      and nc.archived_at is null
      and (exists(select 1 from public.network_saved_companies ns
        where ns.network_company_id=nc.id and ns.organization_id=v_rfq.organization_id and ns.user_id=v_user_id)
        or exists(select 1 from public.network_company_products np
          join family_ids fi on fi.id=np.product_family_id where np.company_id=nc.id))
  ),
  saved as (
    select
      case when nb.organization_id is not null then 'organization:'||nb.organization_id::text
           else 'network_company:'||nb.network_company_id::text end as identity_key,
      'saved'::text as grp,
      1 as grp_rank,
      case when nb.network_contact_id is not null then 'network_contact' else 'network_company' end as source,
      nb.company_name, nb.contact_name, nb.email, nb.country_code,
      case when nb.organization_id is not null and nb.email is not null then 'both'
           when nb.organization_id is not null then 'platform' else 'email' end as delivery_channel,
      null::uuid as supplier_company_id, null::uuid as supplier_contact_id,
      nb.network_company_id as supplier_network_company_id,
      nb.network_contact_id as supplier_network_contact_id,
      nb.organization_id as supplier_organization_id,
      (nb.email is not null or nb.organization_id is not null) as reachable,
      'Salvata nel Network'::text as reason,
      case when nb.email is not null or nb.organization_id is not null then 0 else 1 end as sort_rank,
      s.created_at as sort_at
    from public.network_saved_companies s
    join network_base nb on nb.network_company_id=s.network_company_id
    where s.organization_id=v_rfq.organization_id
      and s.user_id=v_user_id
  ),
  recent as (
    select
      s.identity_key,
      'recent'::text as grp, 2 as grp_rank,
      'recent'::text as source,
      s.supplier_name as company_name, null::text as contact_name,
      s.supplier_email_normalized as email, null::text as country_code,
      s.delivery_channel,
      s.supplier_company_id, s.supplier_contact_id,
      s.supplier_network_company_id, s.supplier_network_contact_id,
      s.supplier_organization_id,
      (s.supplier_email_normalized is not null or s.supplier_organization_id is not null) as reachable,
      ('Usato in '||count(distinct s.rfq_id)::text||case when count(distinct s.rfq_id)=1 then ' richiesta' else ' richieste' end) as reason,
      0 as sort_rank,
      max(s.created_at) as sort_at
    from public.buyer_rfq_suppliers s
    join public.buyer_rfq_campaigns r on r.id=s.rfq_id
    where r.organization_id=v_rfq.organization_id
      and r.owner_user_id=v_user_id
      and s.rfq_id<>p_rfq_id
      and (v_network_allowed or not (s.supplier_network_company_id is not null or s.supplier_network_contact_id is not null or s.identity_source in ('network_company','network_contact') or s.identity_key like 'network_company:%')
        or (v_scoped_allowed and s.supplier_network_company_id is not null and s.supplier_network_contact_id is not null and s.supplier_email_normalized is not null and s.supplier_organization_id is null and s.supplier_company_id is null and s.supplier_contact_id is null and s.delivery_channel='email' and s.identity_source='network_contact' and s.identity_key='network_company:'||s.supplier_network_company_id::text and private.super_ai1_e1b2_producer_eligible(p_rfq_id,s.supplier_network_company_id,s.supplier_network_contact_id,s.supplier_email_normalized)))
    group by s.identity_key,s.supplier_name,s.supplier_email_normalized,s.delivery_channel,
      s.supplier_company_id,s.supplier_contact_id,s.supplier_network_company_id,
      s.supplier_network_contact_id,s.supplier_organization_id
  ),
  contacts as (
    select
      case when c.id is not null then 'private_company:'||c.id::text
           else 'email:'||coalesce(ct.email_normalized,lower(btrim(ct.email))) end as identity_key,
      'contacts'::text as grp, 3 as grp_rank,
      'private_contact'::text as source,
      coalesce(c.name,ct.full_name) as company_name, ct.full_name as contact_name,
      coalesce(ct.email_normalized,lower(btrim(ct.email))) as email, c.country as country_code,
      'email'::text as delivery_channel,
      c.id as supplier_company_id, ct.id as supplier_contact_id,
      null::uuid as supplier_network_company_id, null::uuid as supplier_network_contact_id,
      null::uuid as supplier_organization_id,
      true as reachable,
      'Nei tuoi contatti'::text as reason,
      0 as sort_rank,
      ct.created_at as sort_at
    from public.contacts ct
    left join public.companies c on c.id=ct.company_id and c.organization_id=ct.organization_id
    where ct.organization_id=v_rfq.organization_id
      and nullif(coalesce(ct.email_normalized,lower(btrim(ct.email))),'') is not null
  ),
  recommended as (
    select
      case when nb.organization_id is not null then 'organization:'||nb.organization_id::text
           else 'network_company:'||nb.network_company_id::text end as identity_key,
      'recommended'::text as grp, 4 as grp_rank,
      case when nb.network_contact_id is not null then 'network_contact' else 'network_company' end as source,
      nb.company_name, nb.contact_name, nb.email, nb.country_code,
      case when nb.organization_id is not null and nb.email is not null then 'both'
           when nb.organization_id is not null then 'platform' else 'email' end as delivery_channel,
      null::uuid, null::uuid,
      nb.network_company_id, nb.network_contact_id, nb.organization_id,
      true as reachable,
      concat_ws(' · ',
        string_agg(distinct case fi.root_key
          when 'tubes_pipes' then 'Tubi'
          when 'flat_products' then 'Prodotti piani'
          when 'long_products' then 'Prodotti lunghi'
          else fi.display_name end, ', '),
        case min(case role.canonical_key when 'producer' then 0 when 'trader_distributor' then 1
                      when 'processor_service_provider' then 2 else 3 end)
          when 0 then 'Produttore' when 1 then 'Distributore' when 2 then 'Lavorazioni' else null end
      ) as reason,
      (min(case role.canonical_key when 'producer' then 0 when 'trader_distributor' then 1
                when 'processor_service_provider' then 2 else 3 end) * 10
        + case when nb.verification_status='verified' then 0 else 1 end * 4
        + case when v_buyer_country is not null and nb.country_code=v_buyer_country then 0 else 2 end) as sort_rank,
      null::timestamptz as sort_at
    from network_base nb
    join public.network_company_products p on p.company_id=nb.network_company_id
    join family_ids fi on fi.id=p.product_family_id
    left join public.network_company_role_assignments ra on ra.company_id=nb.network_company_id
    left join public.network_company_roles role on role.id=ra.role_id
    where (nb.email is not null or nb.organization_id is not null)
    group by nb.network_company_id,nb.company_name,nb.contact_name,nb.email,nb.country_code,
      nb.verification_status,nb.network_contact_id,nb.organization_id
  ),
  all_candidates as (
    select * from saved
    union all select * from recent
    union all select * from contacts
    union all select * from recommended
  ),
  not_in_rfq as (
    select a.*
    from all_candidates a
    where not exists (
      select 1 from public.buyer_rfq_suppliers current
      where current.rfq_id=p_rfq_id
        and (
          current.identity_key=a.identity_key
          or (a.supplier_organization_id is not null and current.supplier_organization_id=a.supplier_organization_id)
          or (a.supplier_network_company_id is not null and current.supplier_network_company_id=a.supplier_network_company_id)
          or (a.supplier_company_id is not null and current.supplier_company_id=a.supplier_company_id)
          or (a.email is not null and current.supplier_email_normalized=a.email)
        )
    )
  ),
  deduped as (
    -- The first group wins: a saved company that is also recommended shows once, as saved.
    select *, row_number() over (
      partition by coalesce(supplier_organization_id::text, supplier_network_company_id::text, email, identity_key)
      order by grp_rank, sort_rank, sort_at desc nulls last, company_name
    ) as rn
    from not_in_rfq
  ),
  limited as (
    select *, row_number() over (
      partition by grp order by sort_rank, sort_at desc nulls last, company_name
    ) as grp_pos
    from deduped
    where rn=1
  )
  select jsonb_build_object(
    'contract','DISTINTA2-supplier-picker-v1',
    'rfq_id',v_rfq.id,
    'network_enabled',(v_network_allowed or v_scoped_allowed),
    'legacy_full_network',v_network_allowed,
    'network_scoped',v_scoped_allowed,
    'families',to_jsonb(v_families),
    'candidates',coalesce(jsonb_agg(jsonb_build_object(
      'group',grp,
      'reachable',reachable,
      'reason',reason,
      'identity_key',identity_key,
      'source',source,
      'company_name',company_name,
      'contact_name',contact_name,
      'email',email,
      'country_code',country_code,
      'delivery_channel',delivery_channel,
      'supplier_company_id',supplier_company_id,
      'supplier_contact_id',supplier_contact_id,
      'supplier_network_company_id',supplier_network_company_id,
      'supplier_network_contact_id',supplier_network_contact_id,
      'supplier_organization_id',supplier_organization_id,
      'last_used_at',sort_at
    ) order by grp_rank, grp_pos),'[]'::jsonb)
  )
  into v_result
  from limited
  where grp_pos <= case grp when 'recommended' then 24 else 30 end;

  return v_result;
end;
$$;
create or replace function private.rfqh2_supplier_candidates_impl(
  p_rfq_id uuid,
  p_query text default null,
  p_limit integer default 30
)
returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_rfq public.buyer_rfq_campaigns%rowtype;
  v_query text := nullif(btrim(coalesce(p_query,'')),'');
  v_limit integer := greatest(1,least(coalesce(p_limit,30),60));
  v_network_allowed boolean := false;
  v_scoped_allowed boolean := false;
  v_scoped_countries text[] := '{}'::text[];
  v_result jsonb;
begin
  if v_user_id is null then
    raise exception 'Authenticated user required' using errcode='42501';
  end if;

  select *
  into v_rfq
  from public.buyer_rfq_campaigns r
  where r.id=p_rfq_id
    and r.owner_user_id=v_user_id;

  if not found then
    raise exception 'RFQ not found or not owned by caller' using errcode='42501';
  end if;

  v_network_allowed :=
    private.pa1_3_network_access_allowed_for(v_rfq.organization_id);
  v_scoped_allowed := not coalesce(v_network_allowed,false)
    and private.super_ai1_e1b2_owner_scope(p_rfq_id) is not null
    and private.netpro1b_allowed_for(v_rfq.organization_id,'producers','IT');
  if v_scoped_allowed and v_query is not null and (select count(*) from (
    select 1 from public.network_companies n where n.publication_status='published' and n.archived_at is null
      and (n.legal_name ilike '%'||v_query||'%' or coalesce(n.trading_name,'') ilike '%'||v_query||'%'
        or coalesce(n.vat_id,'') ilike '%'||v_query||'%' or coalesce(n.website_domain,'') ilike '%'||lower(v_query)||'%')
    limit 65) hints)<=64 then
    return private.super_ai1_c2_scoped_candidates_core(p_rfq_id,p_query,p_limit);
  end if;
  if v_scoped_allowed then
    select coalesce(array_agg(c.country_code::text),'{}'::text[]) into v_scoped_countries
    from (select distinct country_code from public.network_companies
      where publication_status='published' and archived_at is null and country_code is not null) c
    where private.netpro1b_europe_country(c.country_code)
      and coalesce(private.netpro1b_allowed_for(v_rfq.organization_id,'producers',c.country_code),false);
  end if;

  with recent as (
    select
      s.identity_key,
      'recent'::text as source,
      s.supplier_name as company_name,
      null::text as contact_name,
      s.supplier_email_normalized as email,
      null::text as country_code,
      s.delivery_channel,
      s.supplier_company_id,
      s.supplier_contact_id,
      s.supplier_network_company_id,
      s.supplier_network_contact_id,
      s.supplier_organization_id,
      10 as priority,
      max(s.created_at) as last_used_at
    from public.buyer_rfq_suppliers s
    join public.buyer_rfq_campaigns r on r.id=s.rfq_id
    where r.organization_id=v_rfq.organization_id
      and r.owner_user_id=v_user_id
      and s.rfq_id<>p_rfq_id
      and (v_network_allowed or not (s.supplier_network_company_id is not null or s.supplier_network_contact_id is not null or s.identity_source in ('network_company','network_contact') or s.identity_key like 'network_company:%')
        or (v_scoped_allowed and s.supplier_network_company_id is not null and s.supplier_network_contact_id is not null and s.supplier_email_normalized is not null and s.supplier_organization_id is null and s.supplier_company_id is null and s.supplier_contact_id is null and s.delivery_channel='email' and s.identity_source='network_contact' and s.identity_key='network_company:'||s.supplier_network_company_id::text and private.super_ai1_e1b2_producer_eligible(p_rfq_id,s.supplier_network_company_id,s.supplier_network_contact_id,s.supplier_email_normalized)))
      and (
        v_query is null
        or coalesce(s.supplier_name,'') ilike '%'||v_query||'%'
        or coalesce(s.supplier_email_normalized,'') ilike '%'||lower(v_query)||'%'
      )
    group by
      s.identity_key,s.supplier_name,s.supplier_email_normalized,
      s.delivery_channel,s.supplier_company_id,s.supplier_contact_id,
      s.supplier_network_company_id,s.supplier_network_contact_id,
      s.supplier_organization_id
  ),
  private_contacts as (
    select
      case
        when linked.organization_id is not null
          then 'organization:'||linked.organization_id::text
        when matched.network_company_id is not null
          then 'network_company:'||matched.network_company_id::text
        when c.id is not null
          then 'private_company:'||c.id::text
        else 'email:'||coalesce(ct.email_normalized,lower(btrim(ct.email)))
      end as identity_key,
      'private_contact'::text as source,
      coalesce(c.name,ct.full_name) as company_name,
      ct.full_name as contact_name,
      coalesce(ct.email_normalized,lower(btrim(ct.email))) as email,
      c.country as country_code,
      case when linked.organization_id is not null then 'both' else 'email' end as delivery_channel,
      c.id as supplier_company_id,
      ct.id as supplier_contact_id,
      matched.network_company_id as supplier_network_company_id,
      null::uuid as supplier_network_contact_id,
      linked.organization_id as supplier_organization_id,
      20 as priority,
      ct.created_at as last_used_at
    from public.contacts ct
    left join public.companies c
      on c.id=ct.company_id
     and c.organization_id=ct.organization_id
    left join lateral (
      select case
        when c.id is null then null::uuid
        else private.rfqh2_verified_network_match_for_private_company(
          v_rfq.organization_id,c.id
        )
      end as network_company_id
    ) matched on true
    left join lateral (
      select case
        when matched.network_company_id is null then null::uuid
        else private.rfqh2_linked_supplier_organization(
          matched.network_company_id,v_rfq.organization_id
        )
      end as organization_id
    ) linked on true
    where ct.organization_id=v_rfq.organization_id
      and nullif(coalesce(ct.email_normalized,lower(btrim(ct.email))), '') is not null
      and (
        v_query is null
        or ct.full_name ilike '%'||v_query||'%'
        or coalesce(c.name,'') ilike '%'||v_query||'%'
        or coalesce(ct.email_normalized,lower(btrim(ct.email))) ilike '%'||lower(v_query)||'%'
      )
  ),
  network as (
    select
      case
        when linked.organization_id is not null
          then 'organization:'||linked.organization_id::text
        else 'network_company:'||nc.id::text
      end as identity_key,
      case when best.network_contact_id is not null
        then 'network_contact' else 'network_company' end as source,
      coalesce(nullif(btrim(nc.trading_name),''),nc.legal_name) as company_name,
      best.display_name as contact_name,
      best.email,
      nc.country_code,
      case
        when linked.organization_id is not null and best.email is not null then 'both'
        when linked.organization_id is not null then 'platform'
        else 'email'
      end as delivery_channel,
      null::uuid as supplier_company_id,
      null::uuid as supplier_contact_id,
      nc.id as supplier_network_company_id,
      best.network_contact_id as supplier_network_contact_id,
      linked.organization_id as supplier_organization_id,
      30 as priority,
      nc.updated_at as last_used_at
    from public.network_companies nc
    left join lateral (
      select *
      from private.rfqh2_best_network_contact(nc.id)
    ) best on true
    left join lateral (
      select private.rfqh2_linked_supplier_organization(
        nc.id,v_rfq.organization_id
      ) as organization_id
    ) linked on true
    where (v_network_allowed or (
      v_scoped_allowed and nc.country_code::text=any(v_scoped_countries)
      and best.network_contact_id is not null and best.email is not null
      and exists (select 1 from public.network_company_role_assignments a
        join public.network_company_roles r on r.id=a.role_id
        where a.company_id=nc.id and r.status='active'
          and r.canonical_key=private.netpro1b_module_role('producers'))
      and not exists (select 1 from public.organization_network_company_links l
        where l.network_company_id=nc.id and l.link_status='active')
      and exists (select 1 from public.network_contacts c
        where c.id=best.network_contact_id and c.company_id=nc.id
          and c.privacy_classification='company_channel'
          and c.verification_status='verified'
          and c.privacy_reviewed_at is not null and c.privacy_reviewed_by is not null)
      and best.email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
      and not exists (select 1 from public.buyer_rfq_email_suppressions s where s.email_normalized=best.email)
    ))
      and nc.publication_status='published'
      and nc.archived_at is null
      and (
        best.email is not null
        or linked.organization_id is not null
      )
      and (
        v_query is null
        or nc.id::text=lower(v_query)
        or nc.legal_name ilike '%'||v_query||'%'
        or coalesce(nc.trading_name,'') ilike '%'||v_query||'%'
        or coalesce(nc.vat_id,'') ilike '%'||v_query||'%'
        or coalesce(nc.website_domain,'') ilike '%'||lower(v_query)||'%'
        or coalesce(best.display_name,'') ilike '%'||v_query||'%'
        or coalesce(best.email,'') ilike '%'||lower(v_query)||'%'
      )
  ),
  all_candidates as (
    select * from recent
    union all
    select * from private_contacts
    union all
    select * from network
  ),
  ranked as (
    select
      a.*,
      row_number() over(
        partition by a.identity_key
        order by a.priority,a.last_used_at desc nulls last,a.company_name
      ) as rn
    from all_candidates a
    where not exists (
      select 1
      from public.buyer_rfq_suppliers current
      where current.rfq_id=p_rfq_id
        and (
          current.identity_key=a.identity_key
          or (
            a.supplier_organization_id is not null
            and current.supplier_organization_id=a.supplier_organization_id
          )
          or (
            a.supplier_network_company_id is not null
            and current.supplier_network_company_id=a.supplier_network_company_id
          )
          or (
            a.supplier_company_id is not null
            and current.supplier_company_id=a.supplier_company_id
          )
          or (
            a.email is not null
            and current.supplier_email_normalized=a.email
          )
        )
    )
  ),
  limited as (
    select *
    from ranked
    where rn=1
    order by priority,last_used_at desc nulls last,company_name
    limit v_limit
  )
  select jsonb_build_object(
    'contract','RFQH2-supplier-candidates-v1',
    'rfq_id',v_rfq.id,
    'network_enabled',(v_network_allowed or v_scoped_allowed),
    'legacy_full_network',v_network_allowed,
    'network_scoped',v_scoped_allowed,
    'candidates',
    coalesce(jsonb_agg(jsonb_build_object(
      'identity_key',identity_key,
      'source',source,
      'company_name',company_name,
      'contact_name',contact_name,
      'email',email,
      'country_code',country_code,
      'delivery_channel',delivery_channel,
      'supplier_company_id',supplier_company_id,
      'supplier_contact_id',supplier_contact_id,
      'supplier_network_company_id',supplier_network_company_id,
      'supplier_network_contact_id',supplier_network_contact_id,
      'supplier_organization_id',supplier_organization_id,
      'last_used_at',last_used_at
    ) order by priority,last_used_at desc nulls last,company_name),'[]'::jsonb)
  )
  into v_result
  from limited;

  return coalesce(v_result,jsonb_build_object(
    'contract','RFQH2-supplier-candidates-v1',
    'rfq_id',v_rfq.id,
    'network_enabled',(v_network_allowed or v_scoped_allowed),
    'legacy_full_network',v_network_allowed,
    'network_scoped',v_scoped_allowed,
    'candidates','[]'::jsonb
  ));
end;
$$;
notify pgrst,'reload schema';


-- SOURCE super_ai1_c2a43_verified_receipt_candidate.sql GIT BLOB c963335c948d3f21aab169336bef2c922cb19552
-- A4.3 review candidate, STAGING-ONLY. No QA secret, generic action, new
-- provider credential or send permission. Uses the existing webhook DB
-- authenticator, durable admitted RFQ and exact immutable receipt evidence.
-- Execute only in the isolated qualification DB until OPS1 exact PLAN/APPLY.
do $source_gate$ begin
  if current_database()<>'postgres' or current_user<>'postgres' or session_user<>'postgres'
    or to_regclass('private.super_ai1_c1_admissions') is null
    or not exists(select 1 from pg_proc p
      where p.oid=to_regprocedure('private.super_ai1_e1b2_reconcile_verified(text,text,uuid,text,text,text,text,timestamptz,text,text)')
      and md5(p.prosrc)='652b30e07763164bf2dc53341301a1fe'
      and pg_get_userbyid(p.proowner)='postgres' and not p.prosecdef
      and not has_function_privilege('anon',p.oid,'execute')
      and not has_function_privilege('authenticated',p.oid,'execute')
      and not has_function_privilege('service_role',p.oid,'execute'))
    or not has_schema_privilege('anon','rfqh_secure','USAGE')
    or to_regprocedure('public.super_ai1_e1b2_ingest_verified_receipt(text,text,text,uuid,text,text,text,text,timestamptz,text,text)') is not null
    or to_regprocedure('rfqh_secure.super_ai1_e1b2_ingest_verified_receipt_impl(text,text,text,uuid,text,text,text,text,timestamptz,text,text)') is not null
  then raise exception 'A43_RECEIPT_SOURCE_DRIFT' using errcode='55000'; end if;
end $source_gate$;

create function rfqh_secure.super_ai1_e1b2_ingest_verified_receipt_impl(
  p_db_secret text,p_event text,p_event_hash text,p_provider uuid,
  p_correlation text,p_sender_hash text,p_recipient_hash text,p_subject_hash text,
  p_occurred timestamptz,p_kind text,p_recipient text
) returns text language plpgsql volatile security definer
set search_path='' set timezone='UTC' set lock_timeout='1500ms' as $fn$
declare expected text;
begin
  -- Same pre-existing server-to-DB secret configuration as RFQH3; never
  -- store a second secret, return its hash, or log request evidence.
  select c.webhook_db_secret_sha256 into expected
    from private.rfqh3_config c where c.singleton=true;
  if auth.uid() is not null or expected is null or expected !~ '^[0-9a-f]{64}$'
    or p_db_secret is null or char_length(p_db_secret) not between 1 and 512
    or private.super_ai1_e1b2_hash(p_db_secret) is distinct from expected
  then raise exception 'A43_RECEIPT_AUTH' using errcode='42501'; end if;

  if p_event is null or char_length(p_event) not between 1 and 200
    or p_event ~ '[[:cntrl:]]' or p_event_hash is null or p_event_hash !~ '^[0-9a-f]{64}$'
    or p_provider is null or p_correlation is null or p_correlation !~ '^[0-9a-f]{64}$'
    or p_sender_hash is null or p_sender_hash !~ '^[0-9a-f]{64}$'
    or p_recipient_hash is null or p_recipient_hash !~ '^[0-9a-f]{64}$'
    or p_subject_hash is null or p_subject_hash !~ '^[0-9a-f]{64}$'
    or p_recipient is null or char_length(p_recipient) not between 3 and 254
    or p_recipient <> lower(btrim(p_recipient))
    or p_recipient !~ '^[^@[:space:]]+@[^@[:space:]]+[.]example[.]test$'
    or private.super_ai1_e1b2_hash(p_recipient) is distinct from p_recipient_hash
    or p_occurred is null or p_kind is null
    or p_kind not in ('accepted','delayed','delivered','bounced','complained','failed','suppressed')
  then raise exception 'A43_RECEIPT_SHAPE' using errcode='22023'; end if;

  -- The permanent pin must match the immutable intent's RFQ, tenant and
  -- actor. A signed observation can arrive after expiry/revocation/logout;
  -- it can never grant another attempt. The canonical writer independently
  -- locks and matches the confirmed, already-post-authorized attempt.
  if not exists (
    select 1 from private.super_ai1_e1b2_verified_intents i
    join private.super_ai1_e1b2_confirmations r on r.operation_id=i.operation_id
    join private.super_ai1_c1_admissions a on a.rfq_id=r.rfq_id
      and a.organization_id=r.organization_id and a.actor_id=r.actor_id
    where i.correlation=p_correlation and i.sender_sha256=p_sender_hash
      and i.recipient_sha256=p_recipient_hash and i.subject_sha256=p_subject_hash
  ) then return 'unmatched'; end if;
  return private.super_ai1_e1b2_reconcile_verified(
    p_event,p_event_hash,p_provider,p_correlation,p_sender_hash,
    p_recipient_hash,p_subject_hash,p_occurred,p_kind,p_recipient);
end;
$fn$;
revoke all on function rfqh_secure.super_ai1_e1b2_ingest_verified_receipt_impl(text,text,text,uuid,text,text,text,text,timestamptz,text,text) from public,anon,authenticated,service_role;
grant execute on function rfqh_secure.super_ai1_e1b2_ingest_verified_receipt_impl(text,text,text,uuid,text,text,text,text,timestamptz,text,text) to anon;

create function public.super_ai1_e1b2_ingest_verified_receipt(
  p_db_secret text,p_event text,p_event_hash text,p_provider uuid,
  p_correlation text,p_sender_hash text,p_recipient_hash text,p_subject_hash text,
  p_occurred timestamptz,p_kind text,p_recipient text
) returns text language sql volatile security invoker set search_path=''
as $fn$ select rfqh_secure.super_ai1_e1b2_ingest_verified_receipt_impl(
  p_db_secret,p_event,p_event_hash,p_provider,p_correlation,p_sender_hash,
  p_recipient_hash,p_subject_hash,p_occurred,p_kind,p_recipient); $fn$;
revoke all on function public.super_ai1_e1b2_ingest_verified_receipt(text,text,text,uuid,text,text,text,text,timestamptz,text,text) from public,anon,authenticated,service_role;
grant execute on function public.super_ai1_e1b2_ingest_verified_receipt(text,text,text,uuid,text,text,text,text,timestamptz,text,text) to anon;

do $acl_gate$ declare s text; begin
  foreach s in array array[
    'rfqh_secure.super_ai1_e1b2_ingest_verified_receipt_impl(text,text,text,uuid,text,text,text,text,timestamptz,text,text)',
    'public.super_ai1_e1b2_ingest_verified_receipt(text,text,text,uuid,text,text,text,text,timestamptz,text,text)'
  ] loop
    if not exists(select 1 from pg_proc p where p.oid=to_regprocedure(s)
      and pg_get_userbyid(p.proowner)='postgres'
      and p.prosecdef=(split_part(s,'.',1)='rfqh_secure')
      and has_function_privilege('anon',p.oid,'execute')
      and not has_function_privilege('authenticated',p.oid,'execute')
      and not has_function_privilege('service_role',p.oid,'execute')
      and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) e
        where e.grantee not in (p.proowner,(select oid from pg_roles where rolname='anon')) or e.is_grantable and e.grantee<>p.proowner))
    then raise exception 'A43_RECEIPT_ACL' using errcode='55000'; end if;
  end loop;
end $acl_gate$;
notify pgrst,'reload schema';
