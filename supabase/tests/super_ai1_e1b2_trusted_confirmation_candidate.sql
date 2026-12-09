-- E.1.B.2.C.2: disposable rehearsal, initial scoped producer invitations only.
-- PRIVATE core. The test harness supplies a disposable-only authenticated
-- bridge with a random QA secret. Do not copy that bridge into a migration.
-- Rendered payload digests must originate from the trusted server renderer.
-- No provider requests, no delivery claims based on browser input, no auto retry.

-- Source/ACL guard also covers the existing message-ledger mark-result
-- implementation (the reminder migration replaces the original function).
do $result_gate$
begin
  if (select md5(prosrc) from pg_catalog.pg_proc where oid=to_regprocedure('private.rfqh3_mark_dispatch_result_impl(uuid,boolean,text,text)'))
    is distinct from 'cfd0bfb98e5b4a29434aed279d57873e'
    or not has_function_privilege('authenticated','private.rfqh3_mark_dispatch_result_impl(uuid,boolean,text,text)','EXECUTE')
    or has_function_privilege('anon','private.rfqh3_mark_dispatch_result_impl(uuid,boolean,text,text)','EXECUTE')
  then raise exception 'E1B2_RESULT_SOURCE_ACL_DRIFT' using errcode='55000'; end if;
end;
$result_gate$;

create table private.super_ai1_e1b2_confirmations (
  operation_id uuid primary key default gen_random_uuid(),
  rfq_id uuid not null,
  organization_id uuid not null,
  actor_id uuid not null,
  session_id uuid not null,
  material_sha256 text not null check(material_sha256 ~ '^[0-9a-f]{64}$'),
  review_sha256 text not null check(review_sha256 ~ '^[0-9a-f]{64}$'),
  due_at timestamptz,
  buyer_message text,
  plan jsonb not null check(jsonb_typeof(plan)='array'),
  created_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null,
  confirmed_at timestamptz
);
alter table private.super_ai1_e1b2_confirmations enable row level security;
revoke all on private.super_ai1_e1b2_confirmations from public,anon,authenticated,service_role;

alter table private.super_ai1_e1b2_delivery_claims
  add column confirmation_id uuid references private.super_ai1_e1b2_confirmations(operation_id),
  add column execution_state text not null default 'reserved'
    check(execution_state in ('reserved','post_authorized','uncertain','accepted','conflict')),
  add column provider_id uuid;
create unique index super_ai1_e1b2_provider_identity
  on private.super_ai1_e1b2_delivery_claims(provider_id) where provider_id is not null;

create table private.super_ai1_e1b2_result_receipts (
  event_id uuid primary key,
  attempt_key text not null references private.super_ai1_e1b2_delivery_claims(idempotency_key),
  payload_sha256 text not null,
  outcome text not null check(outcome in ('uncertain','accepted')),
  provider_id uuid,
  received_at timestamptz not null default clock_timestamp(),
  check((outcome='accepted')=(provider_id is not null))
);
alter table private.super_ai1_e1b2_result_receipts enable row level security;
revoke all on private.super_ai1_e1b2_result_receipts from public,anon,authenticated,service_role;

create function private.super_ai1_e1b2_hash(p_value text)
returns text language sql immutable strict security invoker set search_path=''
as $$ select pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p_value,'UTF8')),'hex'); $$;

-- JWT possession alone is insufficient: require its actual active session.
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

-- Conservative revision fingerprint, excluding launch/status bookkeeping.
-- Lock canonical material and recipients; hash private economics but never
-- return the rows or expose them to the supplier. Full row changes to the
-- Distinta are intentionally invalidating, even when only metadata changes.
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

-- Plan supplied only by trusted server: pre-rendered payload hashes and
-- dispatch/token hashes, never raw invitation capability or email bodies.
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

-- Explicit second action: queue in the SAME transaction as confirmation.
-- Do not infer consent from prepare, search, agent output, or a retry.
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
  perform private.rfqh3_launch_campaign_impl(r.rfq_id,r.due_at,r.buyer_message,queued);
  update private.super_ai1_e1b2_confirmations set confirmed_at=clock_timestamp() where operation_id=p_operation;
  return 'confirmed_queued';
end;
$$;

-- A confirmation is necessary but not sufficient: recheck the material,
-- exact attempt, current eligibility, address, deadline and suppression.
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

-- Single-use authorization to start a POST. Once issued, loss of a response
-- MUST NOT reset this state. External provider and DB are not atomic.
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

-- Private trusted result boundary. The caller must have verified the
-- provider receipt against the original immutable envelope/attempt.
-- This slice handles only same-session synchronous acknowledgement or
-- reconciliation of an ambiguous response; no public webhook authority.
-- API acceptance is NOT proof of delivery. All holds remain conservative.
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
    perform private.rfqh3_mark_dispatch_result_impl(p_dispatch,true,p_provider::text,null);
    update private.super_ai1_e1b2_delivery_claims set execution_state='accepted',provider_id=p_provider where idempotency_key=p_key;
  elsif p_outcome='uncertain' and c.execution_state='post_authorized' then
    update private.super_ai1_e1b2_delivery_claims set execution_state='uncertain' where idempotency_key=p_key;
  end if;
  insert into private.super_ai1_e1b2_result_receipts(event_id,attempt_key,payload_sha256,outcome,provider_id)
    values(p_event,p_key,p_payload,p_outcome,p_provider);
  return (select execution_state from private.super_ai1_e1b2_delivery_claims where idempotency_key=p_key);
end;
$$;

revoke all on function private.super_ai1_e1b2_hash(text),
  private.super_ai1_e1b2_session(),
  private.super_ai1_e1b2_material(uuid,boolean),
  private.super_ai1_e1b2_prepare_confirmation(uuid,timestamptz,text,jsonb),
  private.super_ai1_e1b2_confirm(uuid,text),
  private.super_ai1_e1b2_confirmed_attempt(uuid,uuid,text,text,text),
  private.super_ai1_e1b2_reserve_confirmed(uuid,uuid,text,text,text),
  private.super_ai1_e1b2_authorize_post(uuid,uuid,text,text,text),
  private.super_ai1_e1b2_record_result(uuid,uuid,text,text,uuid,text,uuid)
from public,anon,authenticated,service_role;
