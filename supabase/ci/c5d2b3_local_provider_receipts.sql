-- C.5.D2.B.3 LOCAL CI ONLY: durable intent/receipt proof, not a migration
-- or a provider integration. No public RPC, worker, grant, or real send.
begin;
do $guard$
begin
  if current_database()<>'postgres'
    or to_regclass('c5d2_ci.delivery_reservations') is null
    or not exists(select 1 from public.buyer_rfq_campaigns
      where title='FLOW1 E2E LOCAL 390' and organization_id='00000000-0000-0000-0000-000000023301'::uuid)
  then raise exception 'C5D2B3_LOCAL_PREFLIGHT'; end if;
end
$guard$;
create table c5d2_ci.transport_intents(
  operation_id uuid primary key references c5d2_ci.delivery_reservations(operation_id),
  lease_id uuid not null unique,
  intent jsonb not null,
  correlation text not null unique check(correlation ~ '^[0-9a-f]{64}$'),
  payload_hash text not null check(payload_hash ~ '^[0-9a-f]{64}$'),
  prepared_at_ms bigint not null check(prepared_at_ms>0),
  acknowledged_provider_id uuid unique,
  created_at timestamptz not null default clock_timestamp()
);
create table c5d2_ci.transport_event_receipts(
  event_id text primary key check(length(event_id) between 1 and 200),
  operation_id uuid not null references c5d2_ci.transport_intents(operation_id),
  provider_id uuid not null,
  event_kind text not null check(event_kind in ('accepted','delayed','delivered','bounced','complained','failed','suppressed')),
  occurred_at_ms bigint not null,
  event_hash text not null check(event_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default clock_timestamp()
);
create index c5d2b3_receipts_operation_idx on c5d2_ci.transport_event_receipts(operation_id);
alter table c5d2_ci.transport_intents enable row level security;
alter table c5d2_ci.transport_event_receipts enable row level security;
revoke all on c5d2_ci.transport_intents,c5d2_ci.transport_event_receipts from public,anon,authenticated,service_role;

-- Trusted CI adapter only. Bind the exact pre-rendered byte digest and opaque
-- correlation in the SAME transaction as the first reservation. Store no
-- rendered email, secret, token, or provider request body in this table.
create function c5d2_ci.reserve_with_intent(p_operation uuid,p_intent jsonb)
returns jsonb language plpgsql set search_path='' set timezone='UTC' set lock_timeout='1500ms' as $fn$
declare r c5d2_ci.delivery_reservations%rowtype; i c5d2_ci.transport_intents%rowtype;
  expected jsonb; reservation jsonb; t bigint; now_ms bigint;
begin
  select * into r from c5d2_ci.delivery_reservations x where x.operation_id=p_operation for update nowait;
  if not found then raise exception 'C5D2B3_SCOPE' using errcode='42501'; end if;
  select * into i from c5d2_ci.transport_intents x where x.operation_id=p_operation;
  if found then
    if i.intent is distinct from p_intent then raise exception 'C5D2B3_INTENT_MISMATCH' using errcode='22023'; end if;
    reservation:=c5d2_ci.reserve_delivery(p_operation);
    return reservation||jsonb_build_object('intentRecorded',false);
  end if;
  expected:=jsonb_build_object('operationId',r.projection->'operationId','messageId',r.projection->'messageId',
    'ledgerId',r.projection->'ledgerId','dispatchId',r.projection->'dispatchId','supplierId',r.projection->'supplierId',
    'rfqId',r.projection->'rfqId','quoteId',r.projection->'quoteId','revisionNo',r.projection->'revisionNo',
    'attempt',r.projection->'attempt','recipient',r.projection->'recipient','idempotencyKey',r.projection->'idempotencyKey');
  if jsonb_typeof(p_intent) is distinct from 'object' then raise exception 'C5D2B3_INTENT' using errcode='22023'; end if;
  if not (p_intent ?& array['identity','from','subject','payloadHash','correlation','preparedAt'])
    or (select count(*) from jsonb_object_keys(p_intent))<>6
    or p_intent->'identity' is distinct from expected
    or jsonb_typeof(p_intent->'payloadHash') is distinct from 'string' or (p_intent->>'payloadHash') !~ '^[0-9a-f]{64}$'
    or jsonb_typeof(p_intent->'correlation') is distinct from 'string' or (p_intent->>'correlation') !~ '^[0-9a-f]{64}$'
    or jsonb_typeof(p_intent->'preparedAt') is distinct from 'number' or (p_intent->>'preparedAt') !~ '^[0-9]{1,15}$'
    or jsonb_typeof(p_intent->'from') is distinct from 'string' or length(p_intent->>'from') not between 1 and 320
    or jsonb_typeof(p_intent->'subject') is distinct from 'string' or length(p_intent->>'subject') not between 1 and 512
  then raise exception 'C5D2B3_INTENT' using errcode='22023'; end if;
  t:=(p_intent->>'preparedAt')::bigint; now_ms:=floor(extract(epoch from clock_timestamp())*1000)::bigint;
  if t<now_ms-60000 or t>now_ms+1000 then raise exception 'C5D2B3_STALE_INTENT' using errcode='40001'; end if;
  reservation:=c5d2_ci.reserve_delivery(p_operation);
  if reservation->>'newReservation' is distinct from 'true'
  then raise exception 'C5D2B3_ALREADY_RESERVED' using errcode='40001'; end if;
  insert into c5d2_ci.transport_intents(operation_id,lease_id,intent,correlation,payload_hash,prepared_at_ms)
  values(p_operation,(reservation->>'leaseId')::uuid,p_intent,p_intent->>'correlation',p_intent->>'payloadHash',t);
  return reservation||jsonb_build_object('intentRecorded',true);
end
$fn$;
revoke all on function c5d2_ci.reserve_with_intent(uuid,jsonb) from public,anon,authenticated,service_role;

-- Adapter must already have verified the raw signed callback. This is NOT a
-- signature verifier; it rechecks the exact stored correlation and records
-- only a projected, deduplicated historical observation. Late evidence may
-- resolve uncertainty but cannot create or authorize another reservation.
create function c5d2_ci.record_local_observation(p_operation uuid,p_event_id text,p_event jsonb)
returns jsonb language plpgsql set search_path='' set timezone='UTC' set lock_timeout='1500ms' as $fn$
declare i c5d2_ci.transport_intents%rowtype; prior c5d2_ci.transport_event_receipts%rowtype;
  kind text; provider_id uuid; occurred bigint; digest text; inserted integer;
begin
  select * into i from c5d2_ci.transport_intents x where x.operation_id=p_operation for update nowait;
  if not found then raise exception 'C5D2B3_SCOPE' using errcode='42501'; end if;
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
  insert into c5d2_ci.transport_event_receipts(event_id,operation_id,provider_id,event_kind,occurred_at_ms,event_hash)
  values(p_event_id,p_operation,provider_id,kind,occurred,digest) on conflict(event_id) do nothing;
  get diagnostics inserted=row_count;
  if inserted=0 then
    select * into prior from c5d2_ci.transport_event_receipts x where x.event_id=p_event_id;
    if not found or prior.operation_id<>p_operation or prior.event_hash<>digest
    then raise exception 'C5D2B3_EVENT_REPLAY_MISMATCH' using errcode='22023'; end if;
  end if;
  return jsonb_build_object('duplicate',inserted=0,'notificationAllowed',false);
end
$fn$;
revoke all on function c5d2_ci.record_local_observation(uuid,text,jsonb) from public,anon,authenticated,service_role;

-- Bind an acknowledged provider id to the exact committed local attempt.
-- Only a trusted adapter with the original lease/digest can call this;
-- duplicate acknowledgements are immutable. Never mark delivered here.
create function c5d2_ci.record_local_ack(p_operation uuid,p_lease uuid,p_hash text,p_provider uuid)
returns jsonb language plpgsql set search_path='' set lock_timeout='1500ms' as $fn$
declare i c5d2_ci.transport_intents%rowtype;
begin
  select * into i from c5d2_ci.transport_intents x where x.operation_id=p_operation for update nowait;
  if not found or i.lease_id is distinct from p_lease or i.payload_hash is distinct from p_hash or p_provider is null
  then raise exception 'C5D2B3_ACK_SCOPE' using errcode='22023'; end if;
  if i.acknowledged_provider_id is not null and i.acknowledged_provider_id<>p_provider
  then raise exception 'C5D2B3_ACK_MISMATCH' using errcode='22023'; end if;
  if i.acknowledged_provider_id is null then
    update c5d2_ci.transport_intents set acknowledged_provider_id=p_provider where operation_id=p_operation;
  end if;
  return jsonb_build_object('duplicate',i.acknowledged_provider_id is not null,'notificationAllowed',false);
end
$fn$;
revoke all on function c5d2_ci.record_local_ack(uuid,uuid,text,uuid) from public,anon,authenticated,service_role;

-- D4 local adapter for the ACTUAL signed application webhook route. A future
-- reviewed migration must install the same public contract over the hosted
-- private store, not install this disposable schema. Existing webhook secret
-- check, no browser token or unverified caller can record a receipt.
create function c5d2_ci.ingest_assisted_event(p_db_secret text,p_event_id text,p_event jsonb)
returns jsonb language plpgsql security definer set search_path='' set lock_timeout='1500ms' as $fn$
declare expected text; op uuid; tag text;
begin
  select c.webhook_db_secret_sha256 into expected from private.rfqh3_config c where c.singleton=true;
  if expected is null or pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(coalesce(p_db_secret,''),'UTF8')),'hex')<>expected
  then raise exception 'ASSISTED_WEBHOOK_AUTH' using errcode='42501'; end if;
  tag:=p_event#>>'{data,tags,sss_negotiation_v1}';
  if tag is null or tag !~ '^[a-f0-9]{64}$' then raise exception 'ASSISTED_WEBHOOK_TAG' using errcode='22023'; end if;
  select i.operation_id into op from c5d2_ci.transport_intents i where i.correlation=tag;
  if not found then raise exception 'ASSISTED_WEBHOOK_UNKNOWN' using errcode='P0002'; end if;
  return c5d2_ci.record_local_observation(op,p_event_id,p_event);
end
$fn$;
revoke all on function c5d2_ci.ingest_assisted_event(text,text,jsonb) from public,anon,authenticated,service_role;
grant usage on schema c5d2_ci to anon;
grant execute on function c5d2_ci.ingest_assisted_event(text,text,jsonb) to anon;
create function public.rfqh6_assisted_ingest_resend_event(p_db_secret text,p_event_id text,p_event jsonb)
returns jsonb language sql security invoker set search_path='' as $fn$
  select c5d2_ci.ingest_assisted_event(p_db_secret,p_event_id,p_event)
$fn$;
revoke all on function public.rfqh6_assisted_ingest_resend_event(text,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.rfqh6_assisted_ingest_resend_event(text,text,jsonb) to anon;
notify pgrst,'reload schema';
commit;
