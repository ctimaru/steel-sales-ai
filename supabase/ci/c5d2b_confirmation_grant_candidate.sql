-- C.5.D2.B LOCAL CI ONLY. Never apply to a hosted database.
-- A is exercised first; B then removes its direct authenticated entry point.
begin;
do $guard$
begin
  if current_database()<>'postgres'
     or not exists(select 1 from public.buyer_rfq_campaigns
       where title='FLOW1 E2E LOCAL 1440' and organization_id='00000000-0000-0000-0000-000000023301'::uuid)
     or not exists(select 1 from c5d2_ci.confirmations)
  then raise exception 'C5D2B_LOCAL_PREFLIGHT'; end if;
end
$guard$;
revoke all on function c5d2_ci.confirm_material(jsonb) from public,anon,authenticated,service_role;
create table c5d2_ci.review_grants(
  operation_id uuid primary key,
  actor_id uuid not null,
  organization_id uuid not null,
  session_id uuid not null,
  review_key uuid not null,
  input jsonb not null,
  request jsonb not null,
  preview jsonb not null,
  expires_at timestamptz not null,
  unique(actor_id,session_id,review_key)
);
alter table c5d2_ci.review_grants enable row level security;
revoke all on c5d2_ci.review_grants from public,anon,authenticated,service_role;

-- The real JWT is verified by local PostgREST. Correlate its session_id
-- with the current Auth session and hold the row against concurrent removal.
-- not_after is checked; configurable inactivity/timebox policy still needs
-- release-specific validation. A session row alone is not a full Auth policy.
create function c5d2_ci.current_session()
returns uuid language plpgsql security definer set search_path='' set lock_timeout='1500ms' as $$
declare sid uuid; actor uuid:=auth.uid(); raw text:=auth.jwt()->>'session_id';
begin
  if actor is null or raw is null or raw !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
  then raise exception 'C5D2B_SESSION' using errcode='42501'; end if;
  sid:=raw::uuid;
  perform 1 from auth.sessions s where s.id=sid and s.user_id=actor
    and (s.not_after is null or s.not_after>clock_timestamp()) for share nowait;
  if not found then raise exception 'C5D2B_SESSION' using errcode='42501'; end if;
  return sid;
end
$$;
revoke all on function c5d2_ci.current_session() from public,anon,authenticated,service_role;

create function c5d2_ci.prepare_review(p_review jsonb)
returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' set lock_timeout='1500ms' as $$
declare actor uuid:=auth.uid(); sid uuid; key_id uuid; op uuid;
  rfq uuid; supplier uuid; quote uuid; org uuid; dispatch uuid; attempt integer;
  prior c5d2_ci.review_grants%rowtype;
  req jsonb; preview_data jsonb; expiry timestamptz;
begin
  sid:=c5d2_ci.current_session();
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
  select * into prior from c5d2_ci.review_grants g where g.actor_id=actor and g.session_id=sid and g.review_key=key_id;
  if found then
    if prior.input<>p_review or prior.organization_id<>org then raise exception 'C5D2B_REVIEW_MISMATCH' using errcode='22023'; end if;
    if prior.expires_at<=clock_timestamp() then raise exception 'C5D2B_EXPIRED' using errcode='40001'; end if;
    return prior.preview;
  end if;
  -- Client supplies what was displayed, not the authorization or operation.
  -- Core validator recomputes totals under locks and rechecks the fresh hash.
  op:=pg_catalog.gen_random_uuid();
  req:=(p_review-'reviewKey')||jsonb_build_object('operationId',op,'organizationId',org,
    'dispatchId',dispatch,'attemptCount',attempt,'evidence',c5d2_ci.evidence(rfq,supplier,dispatch,quote));
  preview_data:=c5d2_ci.material_operation(req,true);
  expiry:=clock_timestamp()+interval '5 minutes';
  preview_data:=preview_data||jsonb_build_object('expiresAt',expiry,'reviewKey',key_id);
  insert into c5d2_ci.review_grants(operation_id,actor_id,organization_id,session_id,review_key,input,request,preview,expires_at)
  values(op,actor,org,sid,key_id,p_review,req,preview_data,expiry);
  return preview_data;
end
$$;
revoke all on function c5d2_ci.prepare_review(jsonb) from public,anon,authenticated,service_role;
grant execute on function c5d2_ci.prepare_review(jsonb) to authenticated;

create function c5d2_ci.consume_review(p_operation_id uuid)
returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' set lock_timeout='1500ms' as $$
declare actor uuid:=auth.uid(); sid uuid; g c5d2_ci.review_grants%rowtype;
begin
  sid:=c5d2_ci.current_session();
  select * into g from c5d2_ci.review_grants x where x.operation_id=p_operation_id and x.actor_id=actor and x.session_id=sid for update nowait;
  if not found then raise exception 'C5D2B_SCOPE' using errcode='42501'; end if;
  -- Expiry prevents a NEW confirmation; a lost response may recover its
  -- original receipt if still authorized. The core rechecks membership/scope.
  if g.expires_at<=clock_timestamp() and not exists(select 1 from c5d2_ci.confirmations c
    where c.actor_id=actor and c.organization_id=g.organization_id and c.operation_id=g.operation_id)
  then raise exception 'C5D2B_EXPIRED' using errcode='40001'; end if;
  return c5d2_ci.material_operation(g.request,false);
end
$$;
revoke all on function c5d2_ci.consume_review(uuid) from public,anon,authenticated,service_role;
grant execute on function c5d2_ci.consume_review(uuid) to authenticated;

-- HTTP admission experiment only; invoker wrappers, restricted execute.
-- No service_role bypass, browser key, migration or application caller.
create function public.c5d2_ci_prepare_material(p_review jsonb)
returns jsonb language sql security invoker set search_path='' as $$
  select c5d2_ci.prepare_review(p_review)
$$;
create function public.c5d2_ci_confirm_material(p_operation_id uuid)
returns jsonb language sql security invoker set search_path='' as $$
  select c5d2_ci.consume_review(p_operation_id)
$$;
revoke all on function public.c5d2_ci_prepare_material(jsonb) from public,anon,authenticated,service_role;
revoke all on function public.c5d2_ci_confirm_material(uuid) from public,anon,authenticated,service_role;
grant execute on function public.c5d2_ci_prepare_material(jsonb),public.c5d2_ci_confirm_material(uuid) to authenticated;
notify pgrst,'reload schema';
commit;
