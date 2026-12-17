-- C.5.D2.B.2 LOCAL CI ONLY. NO HOSTED MIGRATION, WORKER OR SEND.
-- Simulate reservation/recovery of the exact assisted notification. A queued
-- legacy record is not a permission to deliver. This experiment permanently
-- fences those particular records from legacy notification mutations.
begin;
do $guard$
begin
  if current_database()<>'postgres'
    or not exists(select 1 from public.buyer_rfq_campaigns
       where title='FLOW1 E2E LOCAL 390' and organization_id='00000000-0000-0000-0000-000000023301'::uuid)
    or to_regclass('c5d2_ci.review_grants') is null
  then raise exception 'C5D2B2_LOCAL_PREFLIGHT'; end if;
end
$guard$;
create table c5d2_ci.delivery_reservations(
  operation_id uuid primary key references c5d2_ci.review_grants(operation_id),
  message_id uuid not null unique references public.buyer_rfq_negotiation_messages(id),
  ledger_id uuid not null unique references public.buyer_rfq_dispatch_messages(id),
  projection jsonb not null,
  source_digest text not null check(source_digest ~ '^[0-9a-f]{64}$'),
  status text not null default 'held' check(status in ('held','reserved_local','uncertain')),
  lease_id uuid unique,
  lease_until timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  check((status='held' and lease_id is null and lease_until is null)
      or (status<>'held' and lease_id is not null and lease_until is not null))
);
alter table c5d2_ci.delivery_reservations enable row level security;
revoke all on c5d2_ci.delivery_reservations from public,anon,authenticated,service_role;

-- Private allow-list only. Do not copy the whole RFQ, raw capability token,
-- competing offers, buyer economics, source budget, or provider credentials.
create function c5d2_ci.delivery_projection(p_operation uuid,p_message uuid)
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
  from c5d2_ci.review_grants g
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
    and m.sender_role='buyer' and m.message_type='counter_target' and m.body=g.preview->>'body'
    and m.request_due_at is null and m.notification_status='pending'
    and m.notification_provider_message_id is null and dm.status='queued' and dm.provider_message_id is null
    and (select count(*) from public.buyer_rfq_negotiation_targets t
         join public.buyer_distinta_lines l on l.id=t.rfq_line_id and l.distinta_id=c.source_distinta_id
         where t.message_id=m.id and t.thread_id=nt.id)=jsonb_array_length(g.request->'targets')
$$;
revoke all on function c5d2_ci.delivery_projection(uuid,uuid) from public,anon,authenticated,service_role;

-- After the core writes/validates message, targets and ledger, bind exact
-- delivery data in the SAME transaction. A's earlier SQL-only receipt is
-- intentionally not enrolled. No client can create or mutate this record.
create function c5d2_ci.capture_delivery()
returns trigger language plpgsql security definer set search_path='' as $$
declare p jsonb; digest text;
begin
  if not exists(select 1 from c5d2_ci.review_grants g where g.operation_id=new.operation_id
      and g.actor_id=new.actor_id and g.organization_id=new.organization_id)
  then raise exception 'C5D2B2_GRANT_REQUIRED' using errcode='42501'; end if;
  p:=c5d2_ci.delivery_projection(new.operation_id,new.message_id);
  if p is null or jsonb_typeof(p->'targets') is distinct from 'array' or jsonb_array_length(p->'targets')=0
  then raise exception 'C5D2B2_SCOPE' using errcode='40001'; end if;
  digest:=c5d2_ci.evidence((p->>'rfqId')::uuid,(p->>'supplierId')::uuid,(p->>'dispatchId')::uuid,(p->>'quoteId')::uuid);
  if digest is null then raise exception 'C5D2B2_SCOPE' using errcode='40001'; end if;
  insert into c5d2_ci.delivery_reservations(operation_id,message_id,ledger_id,projection,source_digest)
  values(new.operation_id,new.message_id,(p->>'ledgerId')::uuid,p,digest);
  return new;
end
$$;
revoke all on function c5d2_ci.capture_delivery() from public,anon,authenticated,service_role;
create trigger c5d2b2_capture after insert on c5d2_ci.confirmations
for each row execute function c5d2_ci.capture_delivery();

-- Local fence: no legacy mark/update/delete may turn a held assisted message
-- into a delivered notification or erase its ledger. Not a releaseable
-- lifecycle policy (retention/cascades and webhook reconciliation need design).
create function c5d2_ci.fence_legacy_delivery()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if (tg_table_name='buyer_rfq_negotiation_messages'
       and exists(select 1 from c5d2_ci.delivery_reservations r where r.message_id=old.id))
     or (tg_table_name='buyer_rfq_dispatch_messages'
       and exists(select 1 from c5d2_ci.delivery_reservations r where r.ledger_id=old.id))
  then raise exception 'C5D2B2_LEGACY_FENCED' using errcode='42501'; end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end
$$;
revoke all on function c5d2_ci.fence_legacy_delivery() from public,anon,authenticated,service_role;
create trigger c5d2b2_fence_message before update or delete on public.buyer_rfq_negotiation_messages
for each row execute function c5d2_ci.fence_legacy_delivery();
create trigger c5d2b2_fence_ledger before update or delete on public.buyer_rfq_dispatch_messages
for each row execute function c5d2_ci.fence_legacy_delivery();

-- CI postgres-only reservation experiment: no wrapper, role grant, secret,
-- worker, email address or payload returned. A second reservation never
-- obtains a new lease. Expired reservation becomes uncertain, NEVER requeued.
create function c5d2_ci.reserve_delivery(p_operation uuid)
returns jsonb language plpgsql set search_path='' set timezone='UTC' set lock_timeout='1500ms' as $$
declare r c5d2_ci.delivery_reservations%rowtype; g c5d2_ci.review_grants%rowtype;
  p jsonb; lease uuid;
begin
  select * into r from c5d2_ci.delivery_reservations x where x.operation_id=p_operation for update nowait;
  if not found then raise exception 'C5D2B2_NOT_FOUND' using errcode='42501'; end if;
  if r.status='reserved_local' and r.lease_until<=clock_timestamp() then
    update c5d2_ci.delivery_reservations set status='uncertain' where operation_id=p_operation;
    r.status:='uncertain';
  end if;
  if r.status<>'held' then
    return jsonb_build_object('status',r.status,'newReservation',false,'notificationAllowed',false);
  end if;
  select * into g from c5d2_ci.review_grants x where x.operation_id=p_operation for share nowait;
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
  p:=c5d2_ci.delivery_projection(p_operation,r.message_id);
  if p is distinct from r.projection or c5d2_ci.evidence((g.request->>'rfqId')::uuid,(g.request->>'supplierId')::uuid,
    (g.request->>'dispatchId')::uuid,(g.request->>'quoteId')::uuid) is distinct from r.source_digest
  then raise exception 'C5D2B2_STALE' using errcode='40001'; end if;
  lease:=pg_catalog.gen_random_uuid();
  update c5d2_ci.delivery_reservations set status='reserved_local',lease_id=lease,
    lease_until=clock_timestamp()+interval '60 seconds' where operation_id=p_operation;
  return jsonb_build_object('status','reserved_local','newReservation',true,'leaseId',lease,'notificationAllowed',false);
end
$$;
revoke all on function c5d2_ci.reserve_delivery(uuid) from public,anon,authenticated,service_role;
commit;
