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
  prepared_at timestamptz not null default clock_timestamp(),
  delivery_outcome text not null default 'unobserved' check(delivery_outcome in ('unobserved','accepted','delayed','delivered','bounced','complained','failed','suppressed','conflict'))
);
alter table private.super_ai1_e1b2_verified_intents enable row level security;
revoke all on private.super_ai1_e1b2_verified_intents from public,anon,authenticated,service_role;

create table private.super_ai1_e1b2_verified_events (
  event_id text primary key check(char_length(event_id) between 1 and 200),
  dispatch_id uuid not null references private.super_ai1_e1b2_verified_intents(dispatch_id),
  provider_id uuid not null,
  event_sha256 text not null check(event_sha256 ~ '^[0-9a-f]{64}$'),
  occurred_at timestamptz not null,
  event_kind text not null check(event_kind in ('accepted','delayed','delivered','bounced','complained','failed','suppressed')),
  result text not null check(result in ('accepted','conflict')),
  received_at timestamptz not null default clock_timestamp()
);
alter table private.super_ai1_e1b2_verified_events enable row level security;
revoke all on private.super_ai1_e1b2_verified_events from public,anon,authenticated,service_role;

alter table private.super_ai1_e1b2_delivery_claims
  drop constraint super_ai1_e1b2_delivery_claims_execution_state_check,
  add constraint super_ai1_e1b2_delivery_claims_execution_state_check
    check(execution_state in ('reserved','post_authorized','uncertain','accepted','rejected','conflict')),
  add column post_authorized_at timestamptz;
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

-- C.5: deterministic outcome from the SET of verified observations,
-- not arrival order. A complaint may follow delivery; incompatible terminal
-- failures or delivery plus a terminal failure remain held for review.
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

-- Only the independently signature-verified server may call this private
-- writer. An observed provider failure is NOT a successful transmission.
-- Terminal or ambiguous outcomes never reopen a claim or authorize a retry.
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
revoke all on function private.super_ai1_e1b2_review_projection(uuid),
 private.super_ai1_e1b2_prepare_bound(uuid,text,timestamptz,text,jsonb,jsonb),
 private.super_ai1_e1b2_reduce_outcome(text[],boolean),
 private.super_ai1_e1b2_reconcile_verified(text,text,uuid,text,text,text,text,timestamptz,text,text)
from public,anon,authenticated,service_role;
