-- C.5.D2.A: LOCAL CI EXPERIMENT ONLY, NOT A MIGRATION OR PUBLIC RPC.
-- Loaded only by the disposable FLOW1 runner after its no-write acceptance.
-- No service handoff, API exposure, delivery worker or provider call.
begin;
do $guard$
begin
  if current_database() <> 'postgres'
     or not exists(select 1 from public.buyer_rfq_campaigns
       where title='FLOW1 E2E LOCAL 1440' and organization_id='00000000-0000-0000-0000-000000023301'::uuid)
     or not exists(select 1 from pg_constraint where conrelid='public.buyer_rfq_dispatches'::regclass
       and contype='u' and pg_get_constraintdef(oid)='UNIQUE (supplier_id)')
     or not exists(select 1 from pg_trigger where tgrelid='public.buyer_rfq_negotiation_messages'::regclass
       and tgname='rfqh6_queue_notification_ledger' and tgenabled in ('O','A'))
  then raise exception 'C5D2_LOCAL_PREFLIGHT'; end if;
end
$guard$;
create schema c5d2_ci;
revoke all on schema c5d2_ci from public, anon, authenticated, service_role;
-- Test-only SQL role grant. Schema is not exposed through PostgREST.
grant usage on schema c5d2_ci to authenticated;
create table c5d2_ci.confirmations(
  actor_id uuid not null,
  organization_id uuid not null,
  operation_id uuid not null,
  request_hash text not null,
  canonical_request jsonb not null,
  message_id uuid not null unique references public.buyer_rfq_negotiation_messages(id) on delete cascade,
  receipt jsonb not null,
  created_at timestamptz not null default now(),
  primary key(actor_id,organization_id,operation_id)
);
alter table c5d2_ci.confirmations enable row level security;
revoke all on c5d2_ci.confirmations from public,anon,authenticated,service_role;

-- Server-side evidence only. Never return the underlying contact/token,
-- source budget or other private fields. Exact source and recipient changes
-- conservatively invalidate a new confirmation.
create function c5d2_ci.evidence(p_rfq uuid,p_supplier uuid,p_dispatch uuid,p_quote uuid)
returns text language sql stable set search_path='' set timezone='UTC' as $$
  select pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(
    jsonb_build_array(to_jsonb(c),to_jsonb(s),to_jsonb(d),to_jsonb(q),to_jsonb(b),
      (select jsonb_agg(to_jsonb(l) order by l.id) from public.buyer_distinta_lines l where l.distinta_id=b.id),
      (select jsonb_agg(to_jsonb(ql) order by ql.id) from public.buyer_rfq_quote_lines ql where ql.quote_id=q.id)
    )::text,'UTF8')),'hex')
  from public.buyer_rfq_campaigns c
  join public.buyer_distintas b on b.id=c.source_distinta_id
  join public.buyer_rfq_suppliers s on s.rfq_id=c.id and s.id=p_supplier
  join public.buyer_rfq_dispatches d on d.rfq_id=c.id and d.supplier_id=s.id and d.id=p_dispatch
  join public.buyer_rfq_quotes q on q.dispatch_id=d.id and q.rfq_id=c.id and q.supplier_id=s.id and q.id=p_quote
  where c.id=p_rfq
$$;
revoke all on function c5d2_ci.evidence(uuid,uuid,uuid,uuid) from public,anon,authenticated,service_role;

-- The internal legacy writer needs to be called with the authenticated actor
-- while the exact private records are locked. This definer is intentionally in
-- a test-only unexposed schema, with explicit membership/ownership checks.
create function c5d2_ci.material_operation(p_request jsonb,p_preview boolean)
returns jsonb language plpgsql security definer
set search_path='' set timezone='UTC' set lock_timeout='1500ms'
as $$
declare
  actor uuid:=auth.uid();
  org uuid; op uuid; rfq uuid; supplier uuid; dispatch uuid; quote uuid; snapshot uuid;
  rev integer; attempt integer;
  member_row public.organization_memberships%rowtype;
  c public.buyer_rfq_campaigns%rowtype;
  s public.buyer_rfq_suppliers%rowtype;
  d public.buyer_rfq_dispatches%rowtype;
  q public.buyer_rfq_quotes%rowtype;
  b public.buyer_distintas%rowtype;
  l public.buyer_distinta_lines%rowtype;
  ql public.buyer_rfq_quote_lines%rowtype;
  previous c5d2_ci.confirmations%rowtype;
  t jsonb; target_rows jsonb; canonical jsonb; fingerprint text; posted jsonb; receipt jsonb;
  message uuid; thread uuid;
  expected_targets jsonb:='[]'::jsonb; actual_targets jsonb;
  source_count integer:=0; applied integer:=0;
  mass numeric:=0; offered numeric; new_t numeric; new_m numeric; val numeric;
  old_cents numeric:=0; new_cents numeric:=0;
  max_rate constant numeric:=999999999999.999999;
  max_cents constant numeric:=9007199254740991;
  shared_body constant text:='Ti chiediamo una revisione dell''offerta secondo i target indicati per le righe selezionate.';
begin
  if actor is null then raise exception 'C5D2_AUTH' using errcode='42501'; end if;
  if jsonb_typeof(p_request) is distinct from 'object'
    or not (p_request ?& array['operationId','organizationId','rfqId','snapshotId','supplierId','dispatchId','attemptCount','quoteId','revisionNo','evidence','originalCents','proposedCents','targets'])
    or (select count(*) from jsonb_object_keys(p_request))<>13
  then raise exception 'C5D2_INPUT' using errcode='22023'; end if;
  if exists(select 1 from unnest(array['operationId','organizationId','rfqId','snapshotId','supplierId','dispatchId','quoteId']) k
       where jsonb_typeof(p_request->k) is distinct from 'string' or (p_request->>k) !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$')
    or exists(select 1 from unnest(array['attemptCount','revisionNo','originalCents','proposedCents']) k
       where jsonb_typeof(p_request->k) is distinct from 'number' or (p_request->>k) !~ '^[0-9]{1,16}$')
    or jsonb_typeof(p_request->'evidence') is distinct from 'string'
    or (p_request->>'evidence') !~ '^[0-9a-f]{64}$'
    or jsonb_typeof(p_request->'targets') is distinct from 'array'
  then raise exception 'C5D2_INPUT' using errcode='22023'; end if;
  if jsonb_array_length(p_request->'targets') not between 1 and 200
    or (p_request->>'attemptCount')::numeric>2147483647 or (p_request->>'revisionNo')::numeric not between 1 and 2147483647
    or (p_request->>'originalCents')::numeric>max_cents or (p_request->>'proposedCents')::numeric>max_cents
  then raise exception 'C5D2_INPUT' using errcode='22023'; end if;
  org:=(p_request->>'organizationId')::uuid; op:=(p_request->>'operationId')::uuid;
  rfq:=(p_request->>'rfqId')::uuid; snapshot:=(p_request->>'snapshotId')::uuid;
  supplier:=(p_request->>'supplierId')::uuid; dispatch:=(p_request->>'dispatchId')::uuid;
  quote:=(p_request->>'quoteId')::uuid; rev:=(p_request->>'revisionNo')::integer; attempt:=(p_request->>'attemptCount')::integer;
  for t in select value from jsonb_array_elements(p_request->'targets') loop
    if jsonb_typeof(t) is distinct from 'object' then raise exception 'C5D2_TARGET' using errcode='22023'; end if;
    if not (t ?& array['lineId','basis','value']) or (select count(*) from jsonb_object_keys(t))<>3
      or jsonb_typeof(t->'lineId') is distinct from 'string' or (t->>'lineId') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
      or jsonb_typeof(t->'basis') is distinct from 'string' or (t->>'basis') not in ('eur_t','eur_m')
      or jsonb_typeof(t->'value') is distinct from 'string' or (t->>'value') !~ '^[0-9]{1,12}\.[0-9]{6}$'
    then raise exception 'C5D2_TARGET' using errcode='22023'; end if;
    if (t->>'value')::numeric<=0 then raise exception 'C5D2_TARGET' using errcode='22023'; end if;
  end loop;
  if (select count(distinct value->>'lineId') from jsonb_array_elements(p_request->'targets'))<>jsonb_array_length(p_request->'targets')
  then raise exception 'C5D2_TARGET' using errcode='22023'; end if;
  select jsonb_agg(jsonb_build_object('line_id',value->>'lineId','basis',value->>'basis','value',(value->>'value')::numeric) order by value->>'lineId')
  into target_rows from jsonb_array_elements(p_request->'targets');
  canonical:=(p_request-'targets')||jsonb_build_object('targets',target_rows);
  fingerprint:=pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(canonical::text,'UTF8')),'hex');

  -- A revoked/demoted member cannot even retrieve a previous receipt.
  select * into member_row from public.organization_memberships m
    where m.organization_id=org and m.user_id=actor for share nowait;
  if not found or member_row.status<>'active' or member_row.role not in ('admin','member')
    or (member_row.role='member' and member_row.business_role='salesperson')
  then raise exception 'C5D2_AUTH' using errcode='42501'; end if;
  if not pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended(actor::text||':'||org::text||':'||op::text,0))
  then raise exception 'C5D2_BUSY' using errcode='55P03'; end if;

  -- Existing RFQH4 writers lock dispatch then campaign. Manual RFQH6 and
  -- Marketplace writers can lock campaign first (and the ledger trigger
  -- subsequently locks dispatch). NOWAIT on every explicit conflicting lock
  -- plus bounded implicit waits makes this candidate fail closed on contention;
  -- it does not claim to repair existing legacy-to-legacy lock inversions.
  select * into d from public.buyer_rfq_dispatches x
    where x.id=dispatch and x.rfq_id=rfq and x.supplier_id=supplier and x.owner_user_id=actor and x.organization_id=org
    for update nowait;
  if not found then raise exception 'C5D2_SCOPE' using errcode='42501'; end if;
  select * into c from public.buyer_rfq_campaigns x
    where x.id=rfq and x.owner_user_id=actor and x.organization_id=org for update nowait;
  if not found then raise exception 'C5D2_SCOPE' using errcode='42501'; end if;
  select * into s from public.buyer_rfq_suppliers x
    where x.id=supplier and x.rfq_id=rfq and x.owner_user_id=actor for update nowait;
  if not found then raise exception 'C5D2_SCOPE' using errcode='42501'; end if;

  select * into previous from c5d2_ci.confirmations x
    where x.actor_id=actor and x.organization_id=org and x.operation_id=op;
  if found then
    if previous.request_hash<>fingerprint or previous.canonical_request<>canonical
    then raise exception 'C5D2_REPLAY_MISMATCH' using errcode='22023'; end if;
    return previous.receipt; -- No new message, ledger row or provider claim.
  end if;
  if c.source_distinta_id<>snapshot or c.status not in ('launched','collecting')
    or (c.due_at is not null and c.due_at<=clock_timestamp())
    or d.status<>'responded' or d.attempt_count<>attempt or s.status<>'responded'
  then raise exception 'C5D2_STALE' using errcode='40001'; end if;
  select * into b from public.buyer_distintas x
    where x.id=snapshot and x.owner_user_id=actor and x.organization_id=org for update nowait;
  if not found then raise exception 'C5D2_SCOPE' using errcode='42501'; end if;
  select * into q from public.buyer_rfq_quotes x
    where x.rfq_id=rfq and x.supplier_id=supplier
    order by x.revision_no desc,x.id limit 1 for update nowait;
  if not found or q.id<>quote or q.dispatch_id<>dispatch or q.owner_user_id<>actor
    or q.organization_id<>org or q.revision_no<>rev or q.status<>'submitted'
    or q.submitted_at is null or q.currency_code<>'EUR' or q.validity_until is null
    or q.validity_until<(clock_timestamp() at time zone 'UTC')::date
  then raise exception 'C5D2_STALE' using errcode='40001'; end if;
  -- Lock parent rows above and existing child rows, including the thread.
  -- FK checks prevent concurrent child insertion while parent FOR UPDATE held.
  perform 1 from public.buyer_distinta_lines x where x.distinta_id=snapshot order by x.id for share nowait;
  perform 1 from public.buyer_rfq_quote_lines x where x.quote_id=quote order by x.id for share nowait;
  perform 1 from public.buyer_rfq_negotiation_threads x where x.dispatch_id=dispatch for update nowait;
  if c5d2_ci.evidence(rfq,supplier,dispatch,quote) is distinct from p_request->>'evidence'
  then raise exception 'C5D2_STALE' using errcode='40001'; end if;

  for l in select * from public.buyer_distinta_lines x where x.distinta_id=snapshot order by x.id loop
    source_count:=source_count+1;
    select * into ql from public.buyer_rfq_quote_lines x where x.quote_id=quote and x.rfq_line_id=l.id;
    if not found or ql.response_status<>'quoted' or l.line_tonnes<=0 or l.weight_kg_m<=0
      or ql.price_basis is null or ql.unit_price is null or ql.normalized_eur_t is null or ql.normalized_eur_m is null
      or ql.unit_price<=0 or ql.normalized_eur_t<=0 or ql.normalized_eur_m<=0
    then raise exception 'C5D2_COVERAGE' using errcode='22023'; end if;
    offered:=case when ql.offered_quantity is null then l.line_tonnes
      when ql.offered_quantity_mode='tonnes' then ql.offered_quantity
      when ql.offered_quantity_mode='meters' then ql.offered_quantity*l.weight_kg_m/1000
      when ql.offered_quantity_mode='bars' then ql.offered_quantity*l.bar_length_m*l.weight_kg_m/1000
      else null end;
    if offered is null or offered<l.line_tonnes or (ql.moq_tonnes is not null and ql.moq_tonnes>l.line_tonnes)
    then raise exception 'C5D2_COVERAGE' using errcode='22023'; end if;
    if (ql.price_basis='eur_t' and (ql.unit_price<>ql.normalized_eur_t or round(ql.normalized_eur_t*l.weight_kg_m/1000,6)<>ql.normalized_eur_m))
      or (ql.price_basis='eur_m' and (ql.unit_price<>ql.normalized_eur_m or round(ql.normalized_eur_m*1000/l.weight_kg_m,6)<>ql.normalized_eur_t))
      or ql.price_basis not in ('eur_t','eur_m')
    then raise exception 'C5D2_PRICE' using errcode='22023'; end if;
    mass:=mass+l.line_tonnes;
    old_cents:=old_cents+round(ql.normalized_eur_t*l.line_tonnes,2)*100;
    select value into t from jsonb_array_elements(target_rows) where value->>'line_id'=l.id::text;
    if found then
      applied:=applied+1; val:=(t->>'value')::numeric;
      new_t:=case when t->>'basis'='eur_t' then val else round(val*1000/l.weight_kg_m,6) end;
      new_m:=case when t->>'basis'='eur_m' then val else round(val*l.weight_kg_m/1000,6) end;
      if new_t<=0 or new_t>max_rate or new_m<=0 or new_m>max_rate
      then raise exception 'C5D2_PRICE' using errcode='22023'; end if;
      expected_targets:=expected_targets||jsonb_build_array(jsonb_build_object('line_id',l.id,'basis',t->>'basis','value',val,'eur_t',new_t,'eur_m',new_m));
    else new_t:=ql.normalized_eur_t; end if;
    new_cents:=new_cents+round(new_t*l.line_tonnes,2)*100;
  end loop;
  if source_count=0 or source_count<>b.line_count
    or source_count<>(select count(*) from public.buyer_rfq_quote_lines x where x.quote_id=quote)
    or (q.moq_tonnes is not null and q.moq_tonnes>mass)
  then raise exception 'C5D2_COVERAGE' using errcode='22023'; end if;
  if applied<>jsonb_array_length(target_rows) then raise exception 'C5D2_TARGET' using errcode='22023'; end if;
  if old_cents>max_cents or new_cents>max_cents or old_cents<>(p_request->>'originalCents')::numeric
    or new_cents<>(p_request->>'proposedCents')::numeric
  then raise exception 'C5D2_PRICE' using errcode='22023'; end if;

  -- The D2.B grant is issued from this same validator, not from a weaker
  -- client total or a read-before-write replica. No legacy write in preview.
  if p_preview then
    return jsonb_build_object('operationId',op,'rfqId',rfq,'supplierId',supplier,
      'dispatchId',dispatch,'quoteId',quote,'revisionNo',rev,'originalCents',old_cents,
      'proposedCents',new_cents,'body',shared_body,'targets',target_rows,'notificationAllowed',false);
  end if;
  -- Do not duplicate RFQH6 persistence. Its existing quota/thread policy and
  -- delivery-ledger trigger are still in force. No user text or deadline in
  -- this first prototype. A failed postcondition aborts the whole operation.
  posted:=public.rfqh6_buyer_post(rfq,supplier,'counter_target',shared_body,null,target_rows);
  message:=(posted->>'message_id')::uuid; thread:=(posted->>'thread_id')::uuid;
  if not exists(select 1 from public.buyer_rfq_negotiation_messages m
      join public.buyer_rfq_negotiation_threads nt on nt.id=m.thread_id
      where m.id=message and nt.id=thread and nt.dispatch_id=dispatch and m.rfq_id=rfq
        and m.supplier_id=supplier and m.owner_user_id=actor and m.organization_id=org
        and m.actor_user_id=actor and m.sender_role='buyer' and m.message_type='counter_target'
        and m.body=shared_body and m.notification_status='pending')
    or 1<>(select count(*) from public.buyer_rfq_dispatch_messages x where x.idempotency_key='rfqh6-'||message::text
      and x.dispatch_id=dispatch and x.rfq_id=rfq and x.supplier_id=supplier and x.owner_user_id=actor
      and x.message_kind='negotiation' and x.status='queued' and x.provider_message_id is null)
  then raise exception 'C5D2_PERSISTENCE'; end if;
  select jsonb_agg(jsonb_build_object('line_id',x.rfq_line_id,'basis',x.target_basis,'value',x.target_value,
      'eur_t',x.normalized_eur_t,'eur_m',x.normalized_eur_m) order by x.rfq_line_id)
    into actual_targets from public.buyer_rfq_negotiation_targets x where x.message_id=message and x.thread_id=thread;
  if actual_targets is distinct from expected_targets then raise exception 'C5D2_PERSISTENCE'; end if;
  receipt:=jsonb_build_object('operationId',op,'messageId',message,'threadId',thread,'rfqId',rfq,'supplierId',supplier,
    'dispatchId',dispatch,'quoteId',quote,'revisionNo',rev,'originalCents',old_cents,'proposedCents',new_cents,'notificationAllowed',false);
  insert into c5d2_ci.confirmations(actor_id,organization_id,operation_id,request_hash,canonical_request,message_id,receipt)
    values(actor,org,op,fingerprint,canonical,message,receipt);
  return receipt;
end
$$;
revoke all on function c5d2_ci.material_operation(jsonb,boolean) from public,anon,authenticated,service_role;
-- A's original harness exercises this wrapper. B revokes it before HTTP tests.
create function c5d2_ci.confirm_material(p_request jsonb)
returns jsonb language sql security definer set search_path='' as $confirm$
  select c5d2_ci.material_operation(p_request,false)
$confirm$;
revoke all on function c5d2_ci.confirm_material(jsonb) from public,anon,authenticated,service_role;
grant execute on function c5d2_ci.confirm_material(jsonb) to authenticated;
commit;
