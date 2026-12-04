-- D4 production contract candidate. Generated migration must pass the
-- disposable CLI acceptance before review. No admissions or secrets seeded.
-- Do not apply this source directly to a hosted database.
begin;
do $guard$
begin
  if not exists(select 1 from pg_constraint where conrelid='public.buyer_rfq_dispatches'::regclass
    and contype='u' and pg_get_constraintdef(oid)='UNIQUE (supplier_id)')
    or not exists(select 1 from pg_trigger where tgrelid='public.buyer_rfq_negotiation_messages'::regclass
       and tgname='rfqh6_queue_notification_ledger' and tgenabled in ('O','A'))
  then raise exception 'ASSISTED_D4_DEPENDENCY'; end if;
end
$guard$;
create schema rfqh_assisted_private;
revoke all on schema rfqh_assisted_private from public,anon,authenticated,service_role;
create table rfqh_assisted_private.settings(
  singleton boolean primary key default true check(singleton),
  transport_secret_sha256 text check(transport_secret_sha256 ~ '^[a-f0-9]{64}$')
);
insert into rfqh_assisted_private.settings(singleton) values(true);
create table rfqh_assisted_private.admissions(
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  expires_at timestamptz not null
);
alter table rfqh_assisted_private.settings enable row level security;
alter table rfqh_assisted_private.admissions enable row level security;
revoke all on rfqh_assisted_private.settings,rfqh_assisted_private.admissions from public,anon,authenticated,service_role;
create function rfqh_assisted_private.current_session()
returns uuid language plpgsql security definer set search_path='' set lock_timeout='1500ms' as $$
declare sid uuid; actor uuid:=auth.uid(); raw text:=auth.jwt()->>'session_id';
begin
  if actor is null or coalesce(auth.jwt()->>'is_anonymous','false')='true' or raw is null or raw !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
  then raise exception 'C5D2B_SESSION' using errcode='42501'; end if;
  sid:=raw::uuid;
  perform 1 from auth.sessions s where s.id=sid and s.user_id=actor
    and (s.not_after is null or s.not_after>clock_timestamp()) for share nowait;
  if not found then raise exception 'C5D2B_SESSION' using errcode='42501'; end if;
  return sid;
end
$$;
revoke all on function rfqh_assisted_private.current_session() from public,anon,authenticated,service_role;


create function rfqh_assisted_private.require_access(p_org uuid)
returns uuid language plpgsql security definer set search_path='' set lock_timeout='1500ms' as $fn$
declare sid uuid:=rfqh_assisted_private.current_session();
begin
  perform 1 from rfqh_assisted_private.admissions a where a.organization_id=p_org and a.expires_at>clock_timestamp() for share nowait;
  if not found then raise exception 'ASSISTED_ADMISSION_REQUIRED' using errcode='42501'; end if;
  perform 1 from public.organization_memberships m join public.organizations o on o.id=m.organization_id
    where m.organization_id=p_org and m.user_id=auth.uid() and m.status='active'
      and m.role in ('admin','member') and o.onboarding_status is distinct from 'suspended' for share of m,o nowait;
  if not found or private.office_write_denied(p_org,'purchasing')
    or coalesce((public.lr5_account_lifecycle_state()->>'access_suspended')::boolean,false)
  then raise exception 'ASSISTED_SCOPE' using errcode='42501'; end if;
  return sid;
end
$fn$;
revoke all on function rfqh_assisted_private.require_access(uuid) from public,anon,authenticated,service_role;
create function rfqh_assisted_private.require_secret(p_secret text)
returns void language plpgsql security definer set search_path='' as $fn$
declare expected text;
begin
  select transport_secret_sha256 into expected from rfqh_assisted_private.settings where singleton;
  if expected is null or length(coalesce(p_secret,'')) not between 32 and 512
    or pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p_secret,'UTF8')),'hex')<>expected
  then raise exception 'ASSISTED_SERVER_ONLY' using errcode='42501'; end if;
end
$fn$;
revoke all on function rfqh_assisted_private.require_secret(text) from public,anon,authenticated,service_role;

create table rfqh_assisted_private.confirmations(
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
alter table rfqh_assisted_private.confirmations enable row level security;
revoke all on rfqh_assisted_private.confirmations from public,anon,authenticated,service_role;

-- Server-side evidence only. Never return the underlying contact/token,
-- source budget or other private fields. Exact source and recipient changes
-- conservatively invalidate a new confirmation.
create function rfqh_assisted_private.evidence(p_rfq uuid,p_supplier uuid,p_dispatch uuid,p_quote uuid)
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
revoke all on function rfqh_assisted_private.evidence(uuid,uuid,uuid,uuid) from public,anon,authenticated,service_role;

-- The internal legacy writer needs to be called with the authenticated actor
-- while the exact private records are locked. This definer is intentionally in
-- a test-only unexposed schema, with explicit membership/ownership checks.
create function rfqh_assisted_private.material_operation(p_request jsonb,p_preview boolean)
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
  previous rfqh_assisted_private.confirmations%rowtype;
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
  org:=(p_request->>'organizationId')::uuid;
  perform rfqh_assisted_private.require_access(org);
  op:=(p_request->>'operationId')::uuid;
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

  select * into previous from rfqh_assisted_private.confirmations x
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
  if rfqh_assisted_private.evidence(rfq,supplier,dispatch,quote) is distinct from p_request->>'evidence'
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
      'dispatchId',dispatch,'quoteId',quote,'snapshotId',snapshot,'revisionNo',rev,'originalCents',old_cents,
      'proposedCents',new_cents,'body',shared_body,'targets',(select jsonb_agg(value order by value->>'lineId') from jsonb_array_elements(p_request->'targets')),'notificationAllowed',false);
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
  insert into rfqh_assisted_private.confirmations(actor_id,organization_id,operation_id,request_hash,canonical_request,message_id,receipt)
    values(actor,org,op,fingerprint,canonical,message,receipt);
  return receipt;
end
$$;
revoke all on function rfqh_assisted_private.material_operation(jsonb,boolean) from public,anon,authenticated,service_role;

create table rfqh_assisted_private.review_grants(
  operation_id uuid primary key,
  actor_id uuid not null references auth.users(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  rfq_id uuid not null references public.buyer_rfq_campaigns(id) on delete cascade,
  dedupe_key text not null check(dedupe_key ~ '^[0-9a-f]{64}$'),
  consumed_at timestamptz,
  session_id uuid not null,
  review_key uuid not null,
  input jsonb not null,
  request jsonb not null,
  preview jsonb not null,
  expires_at timestamptz not null,
  unique(actor_id,session_id,review_key)
);
create unique index rfqh_assisted_consumed_request on rfqh_assisted_private.review_grants(organization_id,dedupe_key) where consumed_at is not null;
alter table rfqh_assisted_private.review_grants enable row level security;
revoke all on rfqh_assisted_private.review_grants from public,anon,authenticated,service_role;

-- The real JWT is verified by local PostgREST. Correlate its session_id
-- with the current Auth session and hold the row against concurrent removal.
-- not_after is checked; configurable inactivity/timebox policy still needs
-- release-specific validation. A session row alone is not a full Auth policy.
create function rfqh_assisted_private.prepare_review(p_review jsonb)
returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' set lock_timeout='1500ms' as $$
declare actor uuid:=auth.uid(); sid uuid; key_id uuid; op uuid;
  rfq uuid; supplier uuid; quote uuid; org uuid; dispatch uuid; attempt integer;
  prior rfqh_assisted_private.review_grants%rowtype;
  req jsonb; preview_data jsonb; expiry timestamptz;
begin
  sid:=rfqh_assisted_private.current_session();
  if jsonb_typeof(p_review) is distinct from 'object' then raise exception 'C5D2B_INPUT' using errcode='22023'; end if;
  if not (p_review ?& array['reviewKey','rfqId','snapshotId','supplierId','quoteId','revisionNo','originalCents','proposedCents','targets'])
    or (select count(*) from jsonb_object_keys(p_review))<>9
    or exists(select 1 from unnest(array['reviewKey','rfqId','snapshotId','supplierId','quoteId']) k
      where jsonb_typeof(p_review->k) is distinct from 'string' or (p_review->>k) !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$')
  then raise exception 'C5D2B_INPUT' using errcode='22023'; end if;
  key_id:=(p_review->>'reviewKey')::uuid; rfq:=(p_review->>'rfqId')::uuid;
  supplier:=(p_review->>'supplierId')::uuid; quote:=(p_review->>'quoteId')::uuid;
  -- Only obtain private dispatch/evidence from the buyer's campaign.
  select c.organization_id,d.id,d.attempt_count into org,dispatch,attempt
    from public.buyer_rfq_campaigns c
    join public.buyer_rfq_dispatches d on d.rfq_id=c.id and d.supplier_id=supplier
      and d.owner_user_id=actor and d.organization_id=c.organization_id
    where c.id=rfq and c.owner_user_id=actor;
  if not found then raise exception 'C5D2B_SCOPE' using errcode='42501'; end if;
  perform 1 from public.organization_memberships m where m.organization_id=org and m.user_id=actor
    and m.status='active' and m.role in ('admin','member')
    and (m.role='admin' or m.business_role is distinct from 'salesperson') for share nowait;
  if not found then raise exception 'C5D2B_SCOPE' using errcode='42501'; end if;
  if not pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended('c5d2b:'||actor::text||':'||sid::text||':'||key_id::text,0))
  then raise exception 'C5D2B_BUSY' using errcode='55P03'; end if;
  select * into prior from rfqh_assisted_private.review_grants g where g.actor_id=actor and g.session_id=sid and g.review_key=key_id;
  if found then
    if prior.input<>p_review or prior.organization_id<>org then raise exception 'C5D2B_REVIEW_MISMATCH' using errcode='22023'; end if;
    if prior.expires_at<=clock_timestamp() then raise exception 'C5D2B_EXPIRED' using errcode='40001'; end if;
    return prior.preview;
  end if;
  -- Client supplies what was displayed, not the authorization or operation.
  -- Core validator recomputes totals under locks and rechecks the fresh hash.
  op:=pg_catalog.gen_random_uuid();
  req:=(p_review-'reviewKey')||jsonb_build_object('operationId',op,'organizationId',org,
    'dispatchId',dispatch,'attemptCount',attempt,'evidence',rfqh_assisted_private.evidence(rfq,supplier,dispatch,quote));
  preview_data:=rfqh_assisted_private.material_operation(req,true);
  expiry:=clock_timestamp()+interval '5 minutes';
  preview_data:=preview_data||jsonb_build_object('expiresAt',expiry,'reviewKey',key_id);
  insert into rfqh_assisted_private.review_grants(operation_id,actor_id,organization_id,rfq_id,session_id,review_key,input,request,preview,expires_at,dedupe_key)
  values(op,actor,org,rfq,sid,key_id,p_review,req,preview_data,expiry,
    pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(jsonb_build_array(rfq,supplier,quote,p_review->'revisionNo',
      (select jsonb_agg(jsonb_build_object('lineId',value->>'lineId','basis',value->>'basis','value',(value->>'value')::numeric) order by value->>'lineId') from jsonb_array_elements(p_review->'targets')))::text,'UTF8')),'hex'));
  return preview_data;
end
$$;
revoke all on function rfqh_assisted_private.prepare_review(jsonb) from public,anon,authenticated,service_role;

create function rfqh_assisted_private.consume_review(p_operation_id uuid)
returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' set lock_timeout='1500ms' as $$
declare actor uuid:=auth.uid(); sid uuid; g rfqh_assisted_private.review_grants%rowtype;
begin
  sid:=rfqh_assisted_private.current_session();
  select * into g from rfqh_assisted_private.review_grants x where x.operation_id=p_operation_id and x.actor_id=actor and x.session_id=sid for update nowait;
  if not found then raise exception 'C5D2B_SCOPE' using errcode='42501'; end if;
  -- Expiry prevents a NEW confirmation; a lost response may recover its
  -- original receipt if still authorized. The core rechecks membership/scope.
  if g.expires_at<=clock_timestamp() and not exists(select 1 from rfqh_assisted_private.confirmations c
    where c.actor_id=actor and c.organization_id=g.organization_id and c.operation_id=g.operation_id)
  then raise exception 'C5D2B_EXPIRED' using errcode='40001'; end if;
  return rfqh_assisted_private.material_operation(g.request,false);
end
$$;
revoke all on function rfqh_assisted_private.consume_review(uuid) from public,anon,authenticated,service_role;


create table rfqh_assisted_private.delivery_reservations(
  operation_id uuid primary key references rfqh_assisted_private.review_grants(operation_id) on delete cascade,
  message_id uuid not null unique references public.buyer_rfq_negotiation_messages(id) on delete cascade,
  ledger_id uuid not null unique references public.buyer_rfq_dispatch_messages(id) on delete cascade,
  projection jsonb not null,
  source_digest text not null check(source_digest ~ '^[0-9a-f]{64}$'),
  status text not null default 'held' check(status in ('held','reserved','uncertain')),
  lease_id uuid unique,
  lease_until timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  check((status='held' and lease_id is null and lease_until is null)
      or (status<>'held' and lease_id is not null and lease_until is not null))
);
alter table rfqh_assisted_private.delivery_reservations enable row level security;
revoke all on rfqh_assisted_private.delivery_reservations from public,anon,authenticated,service_role;

-- Private allow-list only. Do not copy the whole RFQ, raw capability token,
-- competing offers, buyer economics, source budget, or provider credentials.
create function rfqh_assisted_private.delivery_projection(p_operation uuid,p_message uuid)
returns jsonb language sql stable set search_path='' set timezone='UTC' as $$
  select jsonb_build_object(
    'operationId',g.operation_id,'messageId',m.id,'ledgerId',dm.id,
    'idempotencyKey',dm.idempotency_key,'dispatchId',d.id,'attempt',d.attempt_count,
    'rfqId',c.id,'snapshotId',c.source_distinta_id,'supplierId',s.id,
    'quoteId',q.id,'revisionNo',q.revision_no,'threadId',nt.id,
    'recipient',s.supplier_email_normalized,'supplierName',s.supplier_name,
    'buyerOrganizationName',o.name,'rfqTitle',c.title,'provider',d.provider,
    'capabilityFingerprint',pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(d.token_hash,'UTF8')),'hex'),
    'body',m.body,'kind',m.message_type,'dueAt',m.request_due_at,'targets',(
      select jsonb_agg(jsonb_build_object('lineId',t.rfq_line_id,'position',l.line_position,
        'description',l.description,'basis',t.target_basis,'value',t.target_value::text,
        'eurT',t.normalized_eur_t::text,'eurM',t.normalized_eur_m::text) order by t.rfq_line_id)
      from public.buyer_rfq_negotiation_targets t
      join public.buyer_distinta_lines l on l.id=t.rfq_line_id and l.distinta_id=c.source_distinta_id
      where t.message_id=m.id and t.thread_id=nt.id
    ))
  from rfqh_assisted_private.review_grants g
  join public.buyer_rfq_campaigns c on c.id=(g.request->>'rfqId')::uuid and c.owner_user_id=g.actor_id
      and c.organization_id=g.organization_id and c.source_distinta_id=(g.request->>'snapshotId')::uuid
  join public.organizations o on o.id=g.organization_id
  join public.buyer_rfq_suppliers s on s.id=(g.request->>'supplierId')::uuid and s.rfq_id=c.id and s.owner_user_id=g.actor_id
  join public.buyer_rfq_dispatches d on d.id=(g.request->>'dispatchId')::uuid and d.rfq_id=c.id and d.supplier_id=s.id
      and d.owner_user_id=g.actor_id and d.organization_id=g.organization_id and d.attempt_count=(g.request->>'attemptCount')::integer
  join public.buyer_rfq_quotes q on q.id=(g.request->>'quoteId')::uuid and q.rfq_id=c.id and q.supplier_id=s.id
      and q.dispatch_id=d.id and q.owner_user_id=g.actor_id and q.organization_id=g.organization_id
      and q.revision_no=(g.request->>'revisionNo')::integer
  join public.buyer_rfq_negotiation_messages m on m.id=p_message and m.rfq_id=c.id and m.supplier_id=s.id
      and m.owner_user_id=g.actor_id and m.organization_id=g.organization_id and m.actor_user_id=g.actor_id
  join public.buyer_rfq_negotiation_threads nt on nt.id=m.thread_id and nt.dispatch_id=d.id
  join public.buyer_rfq_dispatch_messages dm on dm.idempotency_key='rfqh6-'||m.id::text and dm.dispatch_id=d.id
      and dm.rfq_id=c.id and dm.supplier_id=s.id and dm.owner_user_id=g.actor_id and dm.message_kind='negotiation'
  where g.operation_id=p_operation and c.status in ('launched','collecting')
    and (c.due_at is null or c.due_at>clock_timestamp()) and s.status='responded' and d.status='responded'
    and d.attempt_count>0 and d.provider='resend'
    and q.status='submitted' and q.validity_until>=(clock_timestamp() at time zone 'UTC')::date
    and not exists(select 1 from public.buyer_rfq_quotes newer where newer.dispatch_id=d.id and newer.revision_no>q.revision_no)
    and s.delivery_channel in ('email','both')
    and s.supplier_email_normalized is not null and btrim(s.supplier_email_normalized)<>''
    and not exists(select 1 from public.buyer_rfq_email_suppressions x where x.email_normalized=s.supplier_email_normalized)
    and nt.status='awaiting_supplier' and nt.active_request_type='counter_target' and nt.round_no=m.round_no
    and m.sender_role='buyer' and m.message_type='counter_target' and m.body=g.preview->>'body'
    and m.request_due_at is null and m.notification_status='pending'
    and m.notification_provider_message_id is null and dm.status='queued' and dm.provider_message_id is null
    and (select count(*) from public.buyer_rfq_negotiation_targets t
         join public.buyer_distinta_lines l on l.id=t.rfq_line_id and l.distinta_id=c.source_distinta_id
         where t.message_id=m.id and t.thread_id=nt.id)=jsonb_array_length(g.request->'targets')
$$;
revoke all on function rfqh_assisted_private.delivery_projection(uuid,uuid) from public,anon,authenticated,service_role;

-- After the core writes/validates message, targets and ledger, bind exact
-- delivery data in the SAME transaction. A's earlier SQL-only receipt is
-- intentionally not enrolled. No client can create or mutate this record.
create function rfqh_assisted_private.capture_delivery()
returns trigger language plpgsql security definer set search_path='' as $$
declare p jsonb; digest text;
begin
  if not exists(select 1 from rfqh_assisted_private.review_grants g where g.operation_id=new.operation_id
      and g.actor_id=new.actor_id and g.organization_id=new.organization_id)
  then raise exception 'C5D2B2_GRANT_REQUIRED' using errcode='42501'; end if;
  p:=rfqh_assisted_private.delivery_projection(new.operation_id,new.message_id);
  if p is null or jsonb_typeof(p->'targets') is distinct from 'array' or jsonb_array_length(p->'targets')=0
  then raise exception 'C5D2B2_SCOPE' using errcode='40001'; end if;
  digest:=rfqh_assisted_private.evidence((p->>'rfqId')::uuid,(p->>'supplierId')::uuid,(p->>'dispatchId')::uuid,(p->>'quoteId')::uuid);
  if digest is null then raise exception 'C5D2B2_SCOPE' using errcode='40001'; end if;
  insert into rfqh_assisted_private.delivery_reservations(operation_id,message_id,ledger_id,projection,source_digest)
  values(new.operation_id,new.message_id,(p->>'ledgerId')::uuid,p,digest);
  return new;
end
$$;
revoke all on function rfqh_assisted_private.capture_delivery() from public,anon,authenticated,service_role;
create trigger c5d2b2_capture after insert on rfqh_assisted_private.confirmations
for each row execute function rfqh_assisted_private.capture_delivery();


create function rfqh_assisted_private.validate_delivery(p_operation uuid)
returns void language plpgsql set search_path='' set timezone='UTC' set lock_timeout='1500ms' as $fn$
declare r rfqh_assisted_private.delivery_reservations%rowtype; g rfqh_assisted_private.review_grants%rowtype; p jsonb;
begin
  select * into r from rfqh_assisted_private.delivery_reservations where operation_id=p_operation for update nowait;
  if not found then raise exception 'ASSISTED_DELIVERY_SCOPE' using errcode='42501'; end if;
  select * into g from rfqh_assisted_private.review_grants x where x.operation_id=p_operation for share nowait;
  if not found then raise exception 'C5D2B2_SCOPE' using errcode='40001'; end if;
  perform 1 from auth.sessions s where s.id=g.session_id and s.user_id=g.actor_id
    and (s.not_after is null or s.not_after>clock_timestamp()) for share nowait;
  if not found then raise exception 'C5D2B2_AUTH' using errcode='42501'; end if;
  perform 1 from public.organization_memberships m where m.organization_id=g.organization_id and m.user_id=g.actor_id
    and m.status='active' and m.role in ('admin','member')
    and (m.role='admin' or m.business_role is distinct from 'salesperson') for share nowait;
  if not found then raise exception 'C5D2B2_AUTH' using errcode='42501'; end if;
  perform 1 from public.buyer_rfq_dispatches x where x.id=(g.request->>'dispatchId')::uuid for update nowait;
  perform 1 from public.buyer_rfq_campaigns x where x.id=(g.request->>'rfqId')::uuid for share nowait;
  perform 1 from public.buyer_rfq_suppliers x where x.id=(g.request->>'supplierId')::uuid for share nowait;
  perform 1 from public.buyer_distintas x where x.id=(g.request->>'snapshotId')::uuid for update nowait;
  perform 1 from public.buyer_rfq_quotes x where x.id=(g.request->>'quoteId')::uuid for update nowait;
  perform 1 from public.buyer_rfq_quote_lines x where x.quote_id=(g.request->>'quoteId')::uuid order by x.id for share nowait;
  perform 1 from public.organizations x where x.id=g.organization_id for share nowait;
  perform 1 from public.buyer_rfq_negotiation_threads x where x.id=(r.projection->>'threadId')::uuid for share nowait;
  perform 1 from public.buyer_rfq_negotiation_messages x where x.id=r.message_id for share nowait;
  perform 1 from public.buyer_rfq_dispatch_messages x where x.id=r.ledger_id for share nowait;
  perform 1 from public.buyer_rfq_negotiation_targets x where x.message_id=r.message_id order by x.id for share nowait;
  perform 1 from public.buyer_distinta_lines x where x.distinta_id=(g.request->>'snapshotId')::uuid order by x.id for share nowait;
  -- Suppression can be inserted after this local transaction; absence is
  -- NOT a lock on an absent row or authorization of an external call.
  perform 1 from public.buyer_rfq_email_suppressions x where x.email_normalized=r.projection->>'recipient' for share nowait;
  p:=rfqh_assisted_private.delivery_projection(p_operation,r.message_id);
  if p is distinct from r.projection or rfqh_assisted_private.evidence((g.request->>'rfqId')::uuid,(g.request->>'supplierId')::uuid,
    (g.request->>'dispatchId')::uuid,(g.request->>'quoteId')::uuid) is distinct from r.source_digest
  then raise exception 'C5D2B2_STALE' using errcode='40001'; end if;
  perform rfqh_assisted_private.require_access(g.organization_id);
  if g.expires_at<=clock_timestamp() or g.consumed_at is null then raise exception 'ASSISTED_DELIVERY_EXPIRED' using errcode='40001'; end if;
end
$fn$;
revoke all on function rfqh_assisted_private.validate_delivery(uuid) from public,anon,authenticated,service_role;

create function rfqh_assisted_private.reserve_delivery(p_operation uuid)
returns jsonb language plpgsql set search_path='' set timezone='UTC' set lock_timeout='1500ms' as $$
declare r rfqh_assisted_private.delivery_reservations%rowtype; g rfqh_assisted_private.review_grants%rowtype;
  p jsonb; lease uuid;
begin
  select * into r from rfqh_assisted_private.delivery_reservations x where x.operation_id=p_operation for update nowait;
  if not found then raise exception 'C5D2B2_NOT_FOUND' using errcode='42501'; end if;
  if r.status='reserved' and r.lease_until<=clock_timestamp() then
    update rfqh_assisted_private.delivery_reservations set status='uncertain' where operation_id=p_operation;
    r.status:='uncertain';
  end if;
  if r.status<>'held' then
    return jsonb_build_object('status',r.status,'newReservation',false,'notificationAllowed',false);
  end if;
  perform rfqh_assisted_private.validate_delivery(p_operation);
  lease:=pg_catalog.gen_random_uuid();
  update rfqh_assisted_private.delivery_reservations set status='reserved',lease_id=lease,
    lease_until=clock_timestamp()+interval '60 seconds' where operation_id=p_operation;
  return jsonb_build_object('status','reserved','newReservation',true,'leaseId',lease,'notificationAllowed',true);
end
$$;
revoke all on function rfqh_assisted_private.reserve_delivery(uuid) from public,anon,authenticated,service_role;

create table rfqh_assisted_private.transport_intents(
  operation_id uuid primary key references rfqh_assisted_private.delivery_reservations(operation_id) on delete cascade,
  lease_id uuid not null unique,
  intent jsonb not null,
  correlation text not null unique check(correlation ~ '^[0-9a-f]{64}$'),
  payload_hash text not null check(payload_hash ~ '^[0-9a-f]{64}$'),
  prepared_at_ms bigint not null check(prepared_at_ms>0),
  acknowledged_provider_id uuid unique,
  post_authorized_at timestamptz,
  delivery_state text not null default 'uncertain' check(delivery_state in ('uncertain','accepted','delayed','delivered','bounced','complained','failed','suppressed','conflict')),
  created_at timestamptz not null default clock_timestamp()
);
create table rfqh_assisted_private.transport_event_receipts(
  event_id text primary key check(length(event_id) between 1 and 200),
  operation_id uuid not null references rfqh_assisted_private.transport_intents(operation_id) on delete cascade,
  provider_id uuid not null,
  event_kind text not null check(event_kind in ('accepted','delayed','delivered','bounced','complained','failed','suppressed')),
  occurred_at_ms bigint not null,
  event_hash text not null check(event_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default clock_timestamp()
);
create index c5d2b3_receipts_operation_idx on rfqh_assisted_private.transport_event_receipts(operation_id);
alter table rfqh_assisted_private.transport_intents enable row level security;
alter table rfqh_assisted_private.transport_event_receipts enable row level security;
revoke all on rfqh_assisted_private.transport_intents,rfqh_assisted_private.transport_event_receipts from public,anon,authenticated,service_role;

-- Trusted CI adapter only. Bind the exact pre-rendered byte digest and opaque
-- correlation in the SAME transaction as the first reservation. Store no
-- rendered email, secret, token, or provider request body in this table.
create function rfqh_assisted_private.reserve_with_intent(p_operation uuid,p_intent jsonb)
returns jsonb language plpgsql set search_path='' set timezone='UTC' set lock_timeout='1500ms' as $fn$
declare r rfqh_assisted_private.delivery_reservations%rowtype; i rfqh_assisted_private.transport_intents%rowtype;
  expected jsonb; reservation jsonb; t bigint; now_ms bigint;
begin
  select * into r from rfqh_assisted_private.delivery_reservations x where x.operation_id=p_operation for update nowait;
  if not found then raise exception 'C5D2B3_SCOPE' using errcode='42501'; end if;
  select * into i from rfqh_assisted_private.transport_intents x where x.operation_id=p_operation;
  if found then
    if i.intent is distinct from p_intent then raise exception 'C5D2B3_INTENT_MISMATCH' using errcode='22023'; end if;
    reservation:=rfqh_assisted_private.reserve_delivery(p_operation);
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
  reservation:=rfqh_assisted_private.reserve_delivery(p_operation);
  if reservation->>'newReservation' is distinct from 'true'
  then raise exception 'C5D2B3_ALREADY_RESERVED' using errcode='40001'; end if;
  insert into rfqh_assisted_private.transport_intents(operation_id,lease_id,intent,correlation,payload_hash,prepared_at_ms)
  values(p_operation,(reservation->>'leaseId')::uuid,p_intent,p_intent->>'correlation',p_intent->>'payloadHash',t);
  return reservation||jsonb_build_object('intentRecorded',true);
end
$fn$;
revoke all on function rfqh_assisted_private.reserve_with_intent(uuid,jsonb) from public,anon,authenticated,service_role;

-- Adapter must already have verified the raw signed callback. This is NOT a
-- signature verifier; it rechecks the exact stored correlation and records
-- only a projected, deduplicated historical observation. Late evidence may
-- resolve uncertainty but cannot create or authorize another reservation.
create function rfqh_assisted_private.record_observation(p_operation uuid,p_event_id text,p_event jsonb)
returns jsonb language plpgsql set search_path='' set timezone='UTC' set lock_timeout='1500ms' as $fn$
declare i rfqh_assisted_private.transport_intents%rowtype; prior rfqh_assisted_private.transport_event_receipts%rowtype;
  kind text; provider_id uuid; occurred bigint; digest text; inserted integer;
begin
  select * into i from rfqh_assisted_private.transport_intents x where x.operation_id=p_operation for update nowait;
  if not found or i.post_authorized_at is null then raise exception 'C5D2B3_SCOPE' using errcode='42501'; end if;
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
revoke all on function rfqh_assisted_private.record_observation(uuid,text,jsonb) from public,anon,authenticated,service_role;

-- Bind an acknowledged provider id to the exact committed local attempt.
-- Only a trusted adapter with the original lease/digest can call this;
-- duplicate acknowledgements are immutable. Never mark delivered here.
create function rfqh_assisted_private.record_ack(p_operation uuid,p_lease uuid,p_hash text,p_provider uuid)
returns jsonb language plpgsql set search_path='' set lock_timeout='1500ms' as $fn$
declare i rfqh_assisted_private.transport_intents%rowtype;
begin
  select * into i from rfqh_assisted_private.transport_intents x where x.operation_id=p_operation for update nowait;
  if not found or i.post_authorized_at is null or i.lease_id is distinct from p_lease or i.payload_hash is distinct from p_hash or p_provider is null
  then raise exception 'C5D2B3_ACK_SCOPE' using errcode='22023'; end if;
  if i.acknowledged_provider_id is not null and i.acknowledged_provider_id<>p_provider
  then raise exception 'C5D2B3_ACK_MISMATCH' using errcode='22023'; end if;
  if i.acknowledged_provider_id is null then
    update rfqh_assisted_private.transport_intents set acknowledged_provider_id=p_provider where operation_id=p_operation;
  end if;
  return jsonb_build_object('duplicate',i.acknowledged_provider_id is not null,'notificationAllowed',false);
end
$fn$;
revoke all on function rfqh_assisted_private.record_ack(uuid,uuid,text,uuid) from public,anon,authenticated,service_role;



-- One-time confirmation survives ambiguous HTTP responses and cannot be
-- recreated under a different review key for the same quote/targets.
alter table rfqh_assisted_private.confirmations add constraint assisted_confirmation_grant
  foreign key(operation_id) references rfqh_assisted_private.review_grants(operation_id) on delete cascade;

create function rfqh_assisted_private.require_rfq(p_secret text,p_rfq uuid)
returns uuid language plpgsql security definer set search_path='' set lock_timeout='1500ms' as $fn$
declare org uuid;
begin
  perform rfqh_assisted_private.require_secret(p_secret);
  select organization_id into org from public.buyer_rfq_campaigns where id=p_rfq and owner_user_id=auth.uid();
  if not found then raise exception 'ASSISTED_SCOPE' using errcode='42501'; end if;
  perform rfqh_assisted_private.require_access(org);
  return org;
end
$fn$;
revoke all on function rfqh_assisted_private.require_rfq(text,uuid) from public,anon,authenticated,service_role;
create function rfqh_assisted_private.require_operation(p_secret text,p_operation uuid)
returns rfqh_assisted_private.review_grants language plpgsql security definer set search_path='' set lock_timeout='1500ms' as $fn$
declare g rfqh_assisted_private.review_grants%rowtype;
begin
  perform rfqh_assisted_private.require_secret(p_secret);
  select * into g from rfqh_assisted_private.review_grants where operation_id=p_operation and actor_id=auth.uid()
    and session_id=rfqh_assisted_private.current_session() for update nowait;
  if not found or rfqh_assisted_private.require_rfq(p_secret,g.rfq_id) is distinct from g.organization_id
  then raise exception 'ASSISTED_SCOPE' using errcode='42501'; end if;
  return g;
end
$fn$;
revoke all on function rfqh_assisted_private.require_operation(text,uuid) from public,anon,authenticated,service_role;

create function rfqh_assisted_private.ready(p_secret text,p_rfq uuid)
returns boolean language plpgsql security definer set search_path='' as $fn$
begin
  perform rfqh_assisted_private.require_rfq(p_secret,p_rfq);
  return true;
exception when insufficient_privilege or lock_not_available then return false;
end
$fn$;
create function rfqh_assisted_private.prepare(p_secret text,p_review jsonb)
returns jsonb language plpgsql security definer set search_path='' set lock_timeout='1500ms' as $fn$
begin
  perform rfqh_assisted_private.require_rfq(p_secret,(p_review->>'rfqId')::uuid);
  return rfqh_assisted_private.prepare_review(p_review);
end
$fn$;
create function rfqh_assisted_private.confirm(p_secret text,p_operation uuid)
returns jsonb language plpgsql security definer set search_path='' set lock_timeout='1500ms' as $fn$
declare g rfqh_assisted_private.review_grants%rowtype; receipt jsonb; projection jsonb;
begin
  g:=rfqh_assisted_private.require_operation(p_secret,p_operation);
  if g.consumed_at is not null then
    select c.receipt into receipt from rfqh_assisted_private.confirmations c where c.operation_id=p_operation;
    if not found then raise exception 'ASSISTED_RECEIPT_UNAVAILABLE' using errcode='40001'; end if;
    return jsonb_build_object('receipt',receipt,'projection',null,'alreadyConfirmed',true);
  end if;
  if g.expires_at<=clock_timestamp() then raise exception 'ASSISTED_EXPIRED' using errcode='40001'; end if;
  update rfqh_assisted_private.review_grants set consumed_at=clock_timestamp() where operation_id=p_operation;
  receipt:=rfqh_assisted_private.consume_review(p_operation);
  select r.projection into projection from rfqh_assisted_private.delivery_reservations r where r.operation_id=p_operation;
  if projection is null then raise exception 'ASSISTED_PROJECTION_MISSING' using errcode='40001'; end if;
  return jsonb_build_object('receipt',receipt,'projection',projection,'alreadyConfirmed',false);
end
$fn$;
create function rfqh_assisted_private.reserve(p_secret text,p_operation uuid,p_intent jsonb)
returns jsonb language plpgsql security definer set search_path='' set lock_timeout='1500ms' as $fn$
declare g rfqh_assisted_private.review_grants%rowtype;
begin
  g:=rfqh_assisted_private.require_operation(p_secret,p_operation);
  if g.consumed_at is null or g.expires_at<=clock_timestamp() then raise exception 'ASSISTED_EXPIRED' using errcode='40001'; end if;
  return rfqh_assisted_private.reserve_with_intent(p_operation,p_intent);
end
$fn$;
create function rfqh_assisted_private.authorize_post(p_secret text,p_operation uuid,p_lease uuid,p_hash text)
returns boolean language plpgsql security definer set search_path='' set lock_timeout='1500ms' as $fn$
declare g rfqh_assisted_private.review_grants%rowtype;
begin
  g:=rfqh_assisted_private.require_operation(p_secret,p_operation);
  perform rfqh_assisted_private.validate_delivery(p_operation);
  update rfqh_assisted_private.transport_intents i set post_authorized_at=clock_timestamp()
    from rfqh_assisted_private.delivery_reservations r
    where i.operation_id=p_operation and r.operation_id=i.operation_id and i.lease_id=p_lease
      and r.lease_id=p_lease and r.status='reserved' and r.lease_until>clock_timestamp()+interval '8 seconds'
      and i.payload_hash=p_hash and i.post_authorized_at is null and i.acknowledged_provider_id is null;
  return found;
end
$fn$;

-- Reconcile only the authoritative immutable recipient ledger. A conflicting
-- provider identity is quarantined, not rewritten to a different delivery.
create function rfqh_assisted_private.reconcile(p_operation uuid)
returns text language plpgsql security definer set search_path='' set lock_timeout='1500ms' as $fn$
declare i rfqh_assisted_private.transport_intents%rowtype; r rfqh_assisted_private.delivery_reservations%rowtype;
  ids uuid[]; provider uuid; kinds text[]; outcome text; failed_count integer;
begin
  select * into i from rfqh_assisted_private.transport_intents where operation_id=p_operation for update nowait;
  if not found then raise exception 'ASSISTED_RECEIPT_SCOPE' using errcode='42501'; end if;
  select * into r from rfqh_assisted_private.delivery_reservations where operation_id=p_operation for update nowait;
  if not found then raise exception 'ASSISTED_RECEIPT_SCOPE' using errcode='42501'; end if;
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
revoke all on function rfqh_assisted_private.reconcile(uuid) from public,anon,authenticated,service_role;
create function rfqh_assisted_private.ack(p_secret text,p_operation uuid,p_lease uuid,p_hash text,p_provider uuid)
returns boolean language plpgsql security definer set search_path='' set lock_timeout='1500ms' as $fn$
begin
  perform rfqh_assisted_private.require_secret(p_secret);
  if not exists(select 1 from rfqh_assisted_private.review_grants where operation_id=p_operation and actor_id=auth.uid())
  then raise exception 'ASSISTED_SCOPE' using errcode='42501'; end if;
  perform rfqh_assisted_private.record_ack(p_operation,p_lease,p_hash,p_provider);
  return rfqh_assisted_private.reconcile(p_operation) in ('accepted','delayed','delivered');
end
$fn$;

create function rfqh_assisted_private.ingest(p_db_secret text,p_event_id text,p_event jsonb)
returns jsonb language plpgsql security definer set search_path='' set lock_timeout='1500ms' as $fn$
declare expected text; op uuid; tag text; receipt jsonb;
begin
  select webhook_db_secret_sha256 into expected from private.rfqh3_config where singleton;
  if expected is null or pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(coalesce(p_db_secret,''),'UTF8')),'hex')<>expected
  then raise exception 'ASSISTED_WEBHOOK_AUTH' using errcode='42501'; end if;
  tag:=p_event#>>'{data,tags,sss_negotiation_v1}';
  if tag is null or tag !~ '^[a-f0-9]{64}$' then raise exception 'ASSISTED_WEBHOOK_TAG' using errcode='22023'; end if;
  select operation_id into op from rfqh_assisted_private.transport_intents where correlation=tag;
  if not found then raise exception 'ASSISTED_WEBHOOK_UNKNOWN' using errcode='P0002'; end if;
  receipt:=rfqh_assisted_private.record_observation(op,p_event_id,p_event);
  perform rfqh_assisted_private.reconcile(op);
  return receipt;
end
$fn$;
grant usage on schema rfqh_assisted_private to authenticated,anon;

revoke all on function rfqh_assisted_private.ready(text,uuid) from public,anon,authenticated,service_role;
grant execute on function rfqh_assisted_private.ready(text,uuid) to authenticated;
create or replace function public.rfqh6_assisted_ready(p_secret text,p_rfq uuid)
returns boolean language sql security invoker set search_path='' as $fn$
  select rfqh_assisted_private.ready(p_secret,p_rfq)
$fn$;
revoke all on function public.rfqh6_assisted_ready(text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.rfqh6_assisted_ready(text,uuid) to authenticated;
revoke all on function rfqh_assisted_private.prepare(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function rfqh_assisted_private.prepare(text,jsonb) to authenticated;
create or replace function public.rfqh6_assisted_prepare(p_secret text,p_review jsonb)
returns jsonb language sql security invoker set search_path='' as $fn$
  select rfqh_assisted_private.prepare(p_secret,p_review)
$fn$;
revoke all on function public.rfqh6_assisted_prepare(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.rfqh6_assisted_prepare(text,jsonb) to authenticated;
revoke all on function rfqh_assisted_private.confirm(text,uuid) from public,anon,authenticated,service_role;
grant execute on function rfqh_assisted_private.confirm(text,uuid) to authenticated;
create or replace function public.rfqh6_assisted_confirm(p_secret text,p_operation uuid)
returns jsonb language sql security invoker set search_path='' as $fn$
  select rfqh_assisted_private.confirm(p_secret,p_operation)
$fn$;
revoke all on function public.rfqh6_assisted_confirm(text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.rfqh6_assisted_confirm(text,uuid) to authenticated;
revoke all on function rfqh_assisted_private.reserve(text,uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function rfqh_assisted_private.reserve(text,uuid,jsonb) to authenticated;
create or replace function public.rfqh6_assisted_reserve(p_secret text,p_operation uuid,p_intent jsonb)
returns jsonb language sql security invoker set search_path='' as $fn$
  select rfqh_assisted_private.reserve(p_secret,p_operation,p_intent)
$fn$;
revoke all on function public.rfqh6_assisted_reserve(text,uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.rfqh6_assisted_reserve(text,uuid,jsonb) to authenticated;
revoke all on function rfqh_assisted_private.authorize_post(text,uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function rfqh_assisted_private.authorize_post(text,uuid,uuid,text) to authenticated;
create or replace function public.rfqh6_assisted_authorize_post(p_secret text,p_operation uuid,p_lease uuid,p_hash text)
returns boolean language sql security invoker set search_path='' as $fn$
  select rfqh_assisted_private.authorize_post(p_secret,p_operation,p_lease,p_hash)
$fn$;
revoke all on function public.rfqh6_assisted_authorize_post(text,uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.rfqh6_assisted_authorize_post(text,uuid,uuid,text) to authenticated;
revoke all on function rfqh_assisted_private.ack(text,uuid,uuid,text,uuid) from public,anon,authenticated,service_role;
grant execute on function rfqh_assisted_private.ack(text,uuid,uuid,text,uuid) to authenticated;
create or replace function public.rfqh6_assisted_ack(p_secret text,p_operation uuid,p_lease uuid,p_hash text,p_provider uuid)
returns boolean language sql security invoker set search_path='' as $fn$
  select rfqh_assisted_private.ack(p_secret,p_operation,p_lease,p_hash,p_provider)
$fn$;
revoke all on function public.rfqh6_assisted_ack(text,uuid,uuid,text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.rfqh6_assisted_ack(text,uuid,uuid,text,uuid) to authenticated;
revoke all on function rfqh_assisted_private.ingest(text,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function rfqh_assisted_private.ingest(text,text,jsonb) to anon;
create or replace function public.rfqh6_assisted_ingest_resend_event(p_db_secret text,p_event_id text,p_event jsonb)
returns jsonb language sql security invoker set search_path='' as $fn$
  select rfqh_assisted_private.ingest(p_db_secret,p_event_id,p_event)
$fn$;
revoke all on function public.rfqh6_assisted_ingest_resend_event(text,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.rfqh6_assisted_ingest_resend_event(text,text,jsonb) to anon;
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

revoke all on function private.rfqh6_mark_notification_impl(uuid,text,text,text) from public,anon,authenticated;
grant execute on function private.rfqh6_mark_notification_impl(uuid,text,text,text) to authenticated;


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


notify pgrst,'reload schema';
commit;
