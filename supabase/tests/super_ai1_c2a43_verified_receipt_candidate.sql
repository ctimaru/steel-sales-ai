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
