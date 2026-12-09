-- C.4 disposable rehearsal only. No operational migration or endpoint.
-- All private functions are invoked only by a trusted server/QA boundary.
create table private.super_ai1_e1b2_verified_intents (
  operation_id uuid not null references private.super_ai1_e1b2_confirmations(operation_id),
  dispatch_id uuid primary key,
  correlation text not null unique check(correlation ~ '^[0-9a-f]{64}$'),
  payload_sha256 text not null check(payload_sha256 ~ '^[0-9a-f]{64}$'),
  recipient_sha256 text not null check(recipient_sha256 ~ '^[0-9a-f]{64}$'),
  sender_sha256 text not null check(sender_sha256 ~ '^[0-9a-f]{64}$'),
  subject_sha256 text not null check(subject_sha256 ~ '^[0-9a-f]{64}$'),
  prepared_at timestamptz not null default clock_timestamp()
);
alter table private.super_ai1_e1b2_verified_intents enable row level security;
revoke all on private.super_ai1_e1b2_verified_intents from public,anon,authenticated,service_role;

create table private.super_ai1_e1b2_verified_events (
  event_id text primary key check(char_length(event_id) between 1 and 200),
  dispatch_id uuid not null references private.super_ai1_e1b2_verified_intents(dispatch_id),
  provider_id uuid not null,
  event_sha256 text not null check(event_sha256 ~ '^[0-9a-f]{64}$'),
  occurred_at timestamptz not null,
  result text not null check(result in ('accepted','conflict')),
  received_at timestamptz not null default clock_timestamp()
);
alter table private.super_ai1_e1b2_verified_events enable row level security;
revoke all on private.super_ai1_e1b2_verified_events from public,anon,authenticated,service_role;

alter table private.super_ai1_e1b2_delivery_claims add column post_authorized_at timestamptz;
create function private.super_ai1_e1b2_stamp_post() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if old.execution_state='reserved' and new.execution_state='post_authorized' then
    new.post_authorized_at:=clock_timestamp();
  elsif new.post_authorized_at is distinct from old.post_authorized_at then
    raise exception 'E1B2_POST_TIMESTAMP_IMMUTABLE' using errcode='55000';
  end if;
  return new;
end;
$$;
revoke all on function private.super_ai1_e1b2_stamp_post() from public,anon,authenticated,service_role;
create trigger super_ai1_e1b2_stamp_post before update on private.super_ai1_e1b2_delivery_claims
for each row execute function private.super_ai1_e1b2_stamp_post();

-- The same transaction locks and hashes the entire canonical material, then
-- returns only the fields needed by the existing renderer. No target prices,
-- private competitor data, capability, or other tenants' rows in projection.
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

-- Bind exactly the material snapshot rendered by trusted server. Every
-- intent maps one-to-one to an immutable prepared plan and all recipients.
-- No client-provided fingerprint is itself permission to confirm.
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

-- This private entrypoint is NOT a webhook. Caller must have independently
-- verified the raw signed provider event and exact field shape. It has no
-- authority to prepare, authorize, retry or transmit an invitation.
-- It reconciles evidence of a prior authorized attempt even after logout.
create function private.super_ai1_e1b2_reconcile_verified(
 p_event text,p_event_hash text,p_provider uuid,p_correlation text,p_sender_hash text,
 p_recipient_hash text,p_subject_hash text,p_occurred timestamptz
) returns text language plpgsql volatile security invoker set search_path=''
set timezone='UTC' set lock_timeout='1500ms' as $$
declare i private.super_ai1_e1b2_verified_intents%rowtype;
 r private.super_ai1_e1b2_confirmations%rowtype; c private.super_ai1_e1b2_delivery_claims%rowtype;
 old private.super_ai1_e1b2_verified_events%rowtype; d public.buyer_rfq_dispatches%rowtype;
 result text;
begin
  if p_event is null or char_length(p_event) not between 1 and 200 or p_event ~ '[[:cntrl:]]'
    or p_event_hash is null or p_event_hash !~ '^[0-9a-f]{64}$' or p_provider is null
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
      and idempotency_key=d.idempotency_key for update nowait;
  if not found or c.execution_state='reserved' or c.post_authorized_at is null
    or p_occurred<c.post_authorized_at then return 'not_authorized'; end if;
  select * into old from private.super_ai1_e1b2_verified_events where event_id=p_event;
  if found then
    if old.event_sha256=p_event_hash and old.dispatch_id=i.dispatch_id and old.provider_id=p_provider
    then return 'duplicate'; end if;
    raise exception 'E1B2_EVENT_ID_CONFLICT' using errcode='22023';
  end if;
  -- Serialize distinct verified events claiming the same provider identity.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('e1b2-provider:'||p_provider::text,0));
  result:='accepted';
  if c.execution_state='conflict'
    or (c.provider_id is not null and c.provider_id<>p_provider)
    or exists(select 1 from private.super_ai1_e1b2_delivery_claims x where x.provider_id=p_provider and x.dispatch_id<>i.dispatch_id)
    or exists(select 1 from public.buyer_rfq_dispatches x where x.provider_message_id=p_provider::text and x.id<>i.dispatch_id)
    or exists(select 1 from public.buyer_rfq_dispatch_messages x where x.provider_message_id=p_provider::text
      and (x.dispatch_id<>i.dispatch_id or x.idempotency_key<>c.idempotency_key))
  then result:='conflict';
  elsif c.execution_state in ('post_authorized','uncertain') then
    if d.status<>'queued' or d.attempt_count<>0 or d.provider_message_id is not null then result:='conflict';
    else
      -- Canonical success writer with explicit stored owner and SYSTEM actor.
      -- Never assert buyer is still logged in; never fabricate auth.uid().
      perform private.super_ai1_e1b2_mark_verified_core(d.id,r.actor_id,p_provider::text);
      update private.super_ai1_e1b2_delivery_claims set execution_state='accepted',provider_id=p_provider
        where idempotency_key=c.idempotency_key;
    end if;
  elsif c.execution_state<>'accepted' or c.provider_id is distinct from p_provider then result:='conflict';
  end if;
  if result='conflict' then
    update private.super_ai1_e1b2_delivery_claims set execution_state='conflict' where idempotency_key=c.idempotency_key;
  end if;
  insert into private.super_ai1_e1b2_verified_events(event_id,dispatch_id,provider_id,event_sha256,occurred_at,result)
    values(p_event,i.dispatch_id,p_provider,p_event_hash,p_occurred,result);
  return result;
end;
$$;
revoke all on function private.super_ai1_e1b2_review_projection(uuid),
 private.super_ai1_e1b2_prepare_bound(uuid,text,timestamptz,text,jsonb,jsonb),
 private.super_ai1_e1b2_reconcile_verified(text,text,uuid,text,text,text,text,timestamptz)
from public,anon,authenticated,service_role;
