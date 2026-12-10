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
