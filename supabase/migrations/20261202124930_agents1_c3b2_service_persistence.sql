-- AGENTS1.C3.B2 pre-release migration: private pilot closed by default.
-- No admissions are seeded; no external delivery. Hosted apply requires review.
-- Tables are in a non-exposed schema. All writes are guarded transactional RPCs.
create schema industrial_service_private;
revoke all on schema industrial_service_private from public,anon,authenticated;
grant usage on schema industrial_service_private to authenticated;

-- Owner-managed, time-limited, explicit office admission. Empty on every new
-- database, including the interval before the next migration commits.
create table industrial_service_private.pilot_admissions (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  area text not null check(area in ('purchasing','commercial')),
  approval_ref text not null check(char_length(btrim(approval_ref)) between 1 and 200),
  approved_at timestamptz not null default statement_timestamp(),
  expires_at timestamptz not null,
  primary key(organization_id,area),
  check(expires_at>approved_at and expires_at<=approved_at+interval '24 hours')
);

create table industrial_service_private.requests (
  id uuid primary key,
  buyer_org_id uuid not null references public.organizations(id) on delete restrict,
  buyer_user_id uuid not null references auth.users(id) on delete restrict,
  source_snapshot_id uuid not null references public.buyer_distintas(id) on delete restrict,
  material_ownership text not null default 'customer_supplied' check(material_ownership='customer_supplied'),
  status text not null default 'draft' check(status in ('draft','released')),
  created_at timestamptz not null default now(),
  released_at timestamptz,
  check((status='draft')=(released_at is null))
);
create table industrial_service_private.request_lines (
  id uuid primary key,
  request_id uuid not null references industrial_service_private.requests(id) on delete restrict,
  position integer not null check(position between 1 and 200),
  kind text not null check(kind in ('operation','setup')),
  capability_key text not null,
  description text not null check(char_length(btrim(description)) between 1 and 1000),
  unit text not null check(unit in ('piece','lot','hour','meter')),
  quantity numeric not null check(quantity>0 and quantity<1000000000 and quantity=round(quantity,3)),
  check(kind<>'setup' or unit='lot'),
  check(unit not in ('piece','lot') or quantity=trunc(quantity)),
  unique(request_id,position),
  unique(request_id,id)
);
create table industrial_service_private.source_links (
  request_id uuid not null,
  service_line_id uuid not null,
  source_line_id uuid not null references public.buyer_distinta_lines(id) on delete restrict,
  -- Whitelisted technical snapshot, never target prices or private notes.
  material_ref jsonb not null,
  primary key(service_line_id,source_line_id),
  foreign key(request_id,service_line_id) references industrial_service_private.request_lines(request_id,id) on delete restrict
);
create table industrial_service_private.recipients (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references industrial_service_private.requests(id) on delete restrict,
  company_id uuid not null references public.network_companies(id) on delete restrict,
  processor_org_id uuid not null references public.organizations(id) on delete restrict,
  confirmed_by uuid not null references auth.users(id) on delete restrict,
  confirmed_at timestamptz not null default now(),
  revoked_at timestamptz,
  draft_version integer not null default 0 check(draft_version>=0),
  draft_payload jsonb,
  draft_author uuid references auth.users(id) on delete restrict,
  draft_saved_at timestamptz,
  unique(request_id,company_id),
  unique(request_id,processor_org_id)
);
create table industrial_service_private.offer_revisions (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references industrial_service_private.recipients(id) on delete restrict,
  revision_no integer not null check(revision_no>0),
  submitted_by uuid not null references auth.users(id) on delete restrict,
  submitted_at timestamptz not null default now(),
  payload jsonb not null,
  quoted_subtotal_cents bigint not null check(quoted_subtotal_cents between 0 and 9007199254740991),
  full_total_cents bigint check(full_total_cents=quoted_subtotal_cents),
  unique(recipient_id,revision_no)
);
create index ags_request_buyer_idx on industrial_service_private.requests(buyer_org_id,buyer_user_id);
create index ags_request_source_idx on industrial_service_private.requests(source_snapshot_id);
create index ags_source_link_source_idx on industrial_service_private.source_links(source_line_id);
create index ags_recipient_processor_idx on industrial_service_private.recipients(processor_org_id);
create index ags_recipient_company_idx on industrial_service_private.recipients(company_id);
alter table industrial_service_private.pilot_admissions enable row level security;
alter table industrial_service_private.requests enable row level security;
alter table industrial_service_private.request_lines enable row level security;
alter table industrial_service_private.source_links enable row level security;
alter table industrial_service_private.recipients enable row level security;
alter table industrial_service_private.offer_revisions enable row level security;
-- Intentionally no direct policies or grants: fail closed.
revoke all on all tables in schema industrial_service_private from public,anon,authenticated,service_role;

-- Internal predicate only: not executable by API roles.
create function industrial_service_private.admitted(p_org uuid,p_area text)
returns boolean language sql stable security definer set search_path='' as $fn$
  select exists(
    select 1 from industrial_service_private.pilot_admissions a
    where a.organization_id=p_org and a.area=p_area
      and a.approved_at<=statement_timestamp() and a.expires_at>statement_timestamp()
  )
$fn$;

create function industrial_service_private.actor(p_org uuid,p_write boolean,p_area text)
returns uuid language plpgsql stable security definer set search_path='' as $fn$
declare u uuid := auth.uid();
begin
  if u is null or coalesce(auth.jwt()->>'is_anonymous','false')='true'
    or not industrial_service_private.admitted(p_org,p_area) or not exists(
    select 1 from public.organization_memberships m
    where m.organization_id=p_org and m.user_id=u and m.status='active'
      and (not p_write or m.role::text in ('owner','admin','member'))
  ) or (p_write and private.office_write_denied(p_org,p_area)) then
    raise exception 'Service workspace access denied' using errcode='42501';
  end if;
  return u;
end;
$fn$;

create function industrial_service_private.decimal_value(p_value jsonb,p_digits integer)
returns numeric language plpgsql immutable security invoker set search_path='' as $fn$
declare s text; v numeric;
begin
  if jsonb_typeof(p_value) is distinct from 'string' then
    raise exception 'Explicit decimal string required' using errcode='22023';
  end if;
  s := p_value #>> '{}';
  if s !~ '^[0-9]{1,9}([.,][0-9]{1,4})?$' or
     length(split_part(replace(s,',','.'),'.',2))>p_digits then
    raise exception 'Invalid decimal precision' using errcode='22023';
  end if;
  v := replace(s,',','.')::numeric;
  return v;
end;
$fn$;

create function industrial_service_private.buyer_access(p_request uuid,p_write boolean)
returns industrial_service_private.requests language plpgsql stable security definer set search_path='' as $fn$
declare r industrial_service_private.requests;
begin
  select * into r from industrial_service_private.requests where id=p_request;
  if not found or r.buyer_user_id is distinct from auth.uid() then
    raise exception 'Service request unavailable' using errcode='42501';
  end if;
  perform industrial_service_private.actor(r.buyer_org_id,p_write,'purchasing');
  return r;
end;
$fn$;

create function industrial_service_private.processor_access(p_recipient uuid,p_write boolean)
returns industrial_service_private.recipients language plpgsql stable security definer set search_path='' as $fn$
declare a industrial_service_private.recipients;
begin
  select * into a from industrial_service_private.recipients where id=p_recipient;
  if not found or a.revoked_at is not null or not exists(
    select 1 from industrial_service_private.requests r where r.id=a.request_id and r.status='released'
      and industrial_service_private.admitted(r.buyer_org_id,'purchasing')
  ) or not exists (
    select 1 from public.organization_network_company_links l
    join public.network_companies c on c.id=l.network_company_id
    where l.organization_id=a.processor_org_id and l.network_company_id=a.company_id
      and l.link_status='active' and c.publication_status='published' and c.archived_at is null
  ) then raise exception 'Service invitation unavailable' using errcode='42501'; end if;
  perform industrial_service_private.actor(a.processor_org_id,p_write,'commercial');
  return a;
end;
$fn$;

create function industrial_service_private.create_request(p_id uuid,p_snapshot uuid,p_lines jsonb)
returns uuid language plpgsql volatile security definer set search_path='' as $fn$
declare d public.buyer_distintas; v_user uuid; j jsonb; ref jsonb; l public.buyer_distinta_lines;
  line_id uuid; pos integer:=0; q numeric; u text; k text; cap text; refs jsonb;
begin
  select * into d from public.buyer_distintas where id=p_snapshot;
  if not found or d.owner_user_id is distinct from auth.uid() or d.organization_id is null then
    raise exception 'Source snapshot unavailable' using errcode='42501';
  end if;
  v_user:=industrial_service_private.actor(d.organization_id,true,'purchasing');
  if p_id is null or jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) not between 1 and 200 then
    raise exception 'Invalid service request' using errcode='22023';
  end if;
  insert into industrial_service_private.requests(id,buyer_org_id,buyer_user_id,source_snapshot_id)
    values(p_id,d.organization_id,v_user,d.id);
  for j in select value from jsonb_array_elements(p_lines) loop
    pos:=pos+1;
    if jsonb_typeof(j) is distinct from 'object' then raise exception 'Invalid service line' using errcode='22023'; end if;
    line_id:=(j->>'id')::uuid; u:=j->>'unit'; k:=j->>'kind'; cap:=j->>'capabilityKey'; refs:=j->'sourceLineIds';
    q:=industrial_service_private.decimal_value(j->'quantity',3);
    if not coalesce(u in ('piece','lot','hour','meter') and k in ('operation','setup'),false)
      or q<=0 or (u in ('piece','lot') and q<>trunc(q)) or (k='setup' and u<>'lot')
      or not exists(select 1 from public.network_capabilities c where c.canonical_key=cap and c.status='active')
      or jsonb_typeof(j->'description') is distinct from 'string'
      or jsonb_typeof(refs) is distinct from 'array' or jsonb_array_length(refs) not between 1 and 500 then
      raise exception 'Invalid operation or source scope' using errcode='22023';
    end if;
    insert into industrial_service_private.request_lines(id,request_id,position,kind,capability_key,description,unit,quantity)
      values(line_id,p_id,pos,k,cap,btrim(j->>'description'),u,q);
    for ref in select value from jsonb_array_elements(refs) loop
      select * into l from public.buyer_distinta_lines where id=(ref#>>'{}')::uuid and distinta_id=d.id;
      if not found then raise exception 'Source line unavailable' using errcode='42501'; end if;
      insert into industrial_service_private.source_links(request_id,service_line_id,source_line_id,material_ref)
      values(p_id,line_id,l.id,jsonb_build_object('position',l.line_position,'description',l.description,
        'standard',l.standard_code,'grade',l.grade_code,'finish',l.finish_code,
        'quantityMode',l.quantity_mode,'quantity',l.quantity,'barLengthM',l.bar_length_m));
    end loop;
  end loop;
  return p_id;
end;
$fn$;

create function industrial_service_private.release_request(p_id uuid,p_company_ids uuid[],p_confirmed boolean)
returns integer language plpgsql volatile security definer set search_path='' as $fn$
declare r industrial_service_private.requests; c_id uuid; supplier_org uuid; n integer;
begin
  r:=industrial_service_private.buyer_access(p_id,true);
  select * into r from industrial_service_private.requests where id=p_id for update;
  if r.status<>'draft' or p_confirmed is distinct from true or coalesce(cardinality(p_company_ids),0) not between 1 and 10
    or exists(select 1 from unnest(p_company_ids) as x(id) where id is null)
    or (select count(distinct id) from unnest(p_company_ids) as x(id))<>cardinality(p_company_ids) then
    raise exception 'Explicit unique recipient confirmation required' using errcode='22023';
  end if;
  perform private.pa1_3_require_network_access(r.buyer_org_id);
  foreach c_id in array p_company_ids loop
    if not exists(
      select 1 from public.network_companies c join public.network_company_role_assignments ra on ra.company_id=c.id
      join public.network_company_roles ro on ro.id=ra.role_id
      where c.id=c_id and c.publication_status='published' and c.archived_at is null
        and ro.canonical_key='processor_service_provider' and ro.status='active'
    ) or exists(
      select 1 from industrial_service_private.request_lines s where s.request_id=p_id
      and not exists(
        select 1 from public.network_facilities f join public.network_facility_capabilities fc on fc.facility_id=f.id
        join public.network_capabilities cap on cap.id=fc.capability_id
        where f.company_id=c_id and f.publication_status='published' and f.archived_at is null
          and cap.canonical_key=s.capability_key and cap.status='active'
          and fc.verification_status not in ('rejected','revoked','expired')
      )
    ) then raise exception 'Processor lacks published declared capability' using errcode='42501'; end if;
    select count(distinct l.organization_id), (array_agg(distinct l.organization_id))[1]
      into n,supplier_org from public.organization_network_company_links l
      where l.network_company_id=c_id and l.link_status='active';
    if n<>1 or supplier_org=r.buyer_org_id
      or not industrial_service_private.admitted(supplier_org,'commercial') or not exists(
      select 1 from public.organization_memberships m where m.organization_id=supplier_org and m.status='active'
    ) then raise exception 'Processor organization unavailable or ambiguous' using errcode='42501'; end if;
    if not exists(select 1 from public.network_saved_companies sc
      where sc.organization_id=r.buyer_org_id and sc.user_id=auth.uid() and sc.network_company_id=c_id)
      then raise exception 'Processor not in private shortlist' using errcode='42501'; end if;
    insert into industrial_service_private.recipients(request_id,company_id,processor_org_id,confirmed_by)
      values(p_id,c_id,supplier_org,auth.uid());
  end loop;
  update industrial_service_private.requests set status='released',released_at=now() where id=p_id;
  return cardinality(p_company_ids);
end;
$fn$;

create function industrial_service_private.scope_json(p_id uuid,p_buyer boolean)
returns jsonb language sql stable security definer set search_path='' as $fn$
 select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'position',s.position,'kind',s.kind,
   'capabilityKey',s.capability_key,'description',s.description,'unit',s.unit,'quantity',s.quantity,
   'materials',coalesce((select jsonb_agg(l.material_ref ||
     case when p_buyer then jsonb_build_object('sourceLineId',l.source_line_id) else '{}'::jsonb end
     order by l.source_line_id) from industrial_service_private.source_links l where l.service_line_id=s.id),'[]'::jsonb))
   order by s.position),'[]'::jsonb)
 from industrial_service_private.request_lines s where s.request_id=p_id
$fn$;

create function industrial_service_private.buyer_read(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare r industrial_service_private.requests;
begin
  r:=industrial_service_private.buyer_access(p_id,false);
  return jsonb_build_object('id',r.id,'sourceSnapshotId',r.source_snapshot_id,'status',r.status,
    'materialOwnership',r.material_ownership,'lines',industrial_service_private.scope_json(r.id,true),
    'recipients',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'companyId',a.company_id,
      'revoked',a.revoked_at is not null,'revisions',coalesce((select jsonb_agg(jsonb_build_object(
        'id',v.id,'revisionNo',v.revision_no,'submittedAt',v.submitted_at,'offer',v.payload)
        order by v.revision_no) from industrial_service_private.offer_revisions v where v.recipient_id=a.id),'[]'::jsonb))
      order by a.id) from industrial_service_private.recipients a where a.request_id=r.id),'[]'::jsonb));
end;
$fn$;

create function industrial_service_private.processor_read(p_recipient uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare a industrial_service_private.recipients;
begin
  a:=industrial_service_private.processor_access(p_recipient,false);
  return jsonb_build_object('recipientId',a.id,'requestId',a.request_id,'materialOwnership','customer_supplied',
    'lines',industrial_service_private.scope_json(a.request_id,false),'draftVersion',a.draft_version,'draft',a.draft_payload,
    'revisions',coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'revisionNo',v.revision_no,
      'submittedAt',v.submitted_at,'offer',v.payload) order by v.revision_no)
      from industrial_service_private.offer_revisions v where v.recipient_id=a.id),'[]'::jsonb));
end;
$fn$;

create function industrial_service_private.price_offer(p_request uuid,p_offer jsonb)
returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare s industrial_service_private.request_lines; j jsonb; responses jsonb; q numeric; rate numeric;
  amount numeric; subtotal numeric:=0; full_count integer:=0; total_count integer; found_count integer;
  result_lines jsonb:='[]'::jsonb; coverage text;
begin
  responses:=p_offer->'responses';
  select count(*) into total_count from industrial_service_private.request_lines where request_id=p_request;
  if p_offer->>'currency' is distinct from 'EUR' or jsonb_typeof(responses) is distinct from 'array'
    or jsonb_array_length(responses)<>total_count or total_count=0 then
    raise exception 'Explicit response per service line required' using errcode='22023';
  end if;
  for s in select * from industrial_service_private.request_lines where request_id=p_request order by position loop
    select count(*) into found_count from jsonb_array_elements(responses) x where x->>'lineId'=s.id::text;
    if found_count<>1 then raise exception 'Missing or duplicate response' using errcode='22023'; end if;
    select x into j from jsonb_array_elements(responses) x where x->>'lineId'=s.id::text;
    if j->>'status'='not_available' then
      if j ?| array['rateEur','quantity','unit'] then raise exception 'Unavailable response cannot carry price' using errcode='22023'; end if;
      result_lines:=result_lines||jsonb_build_array(jsonb_build_object('lineId',s.id,'status','not_available','coverage','none','amountCents',null));
    else
      if j->>'status' is distinct from 'quoted' or j->>'unit' is distinct from s.unit then
        raise exception 'Invalid response status or unit' using errcode='22023';
      end if;
      q:=industrial_service_private.decimal_value(j->'quantity',3);
      rate:=industrial_service_private.decimal_value(j->'rateEur',4);
      if q<=0 or q>s.quantity or (s.unit in ('piece','lot') and q<>trunc(q)) then
        raise exception 'Invalid offered quantity' using errcode='22023';
      end if;
      amount:=round(q*rate*100,0);
      subtotal:=subtotal+amount;
      if subtotal>9007199254740991 then raise exception 'Amount exceeds safe cents' using errcode='22023'; end if;
      coverage:=case when q=s.quantity then 'full' else 'partial' end;
      if coverage='full' then full_count:=full_count+1; end if;
      result_lines:=result_lines||jsonb_build_array(jsonb_build_object('lineId',s.id,'status','quoted',
        'unit',s.unit,'quantity',q,'rateEur',rate,'coverage',coverage,'amountCents',amount::bigint));
    end if;
  end loop;
  return jsonb_build_object('currency','EUR','responses',result_lines,'coveredLines',full_count,'requestedLines',total_count,
    'quotedSubtotalCents',subtotal::bigint,'fullServiceTotalCents',case when full_count=total_count then subtotal::bigint else null end);
end;
$fn$;

create function industrial_service_private.save_offer(p_recipient uuid,p_expected_version integer,p_offer jsonb)
returns jsonb language plpgsql volatile security definer set search_path='' as $fn$
declare a industrial_service_private.recipients; priced jsonb;
begin
  a:=industrial_service_private.processor_access(p_recipient,true);
  perform 1 from industrial_service_private.requests where id=a.request_id for update;
  a:=industrial_service_private.processor_access(p_recipient,true);
  if p_expected_version is distinct from a.draft_version then raise exception 'Stale service draft' using errcode='40001'; end if;
  priced:=industrial_service_private.price_offer(a.request_id,p_offer);
  update industrial_service_private.recipients set draft_payload=priced,draft_version=draft_version+1,
    draft_author=auth.uid(),draft_saved_at=now() where id=a.id;
  return jsonb_build_object('draftVersion',a.draft_version+1,'offer',priced);
end;
$fn$;

create function industrial_service_private.submit_offer(p_recipient uuid,p_expected_version integer,p_confirmed boolean)
returns jsonb language plpgsql volatile security definer set search_path='' as $fn$
declare a industrial_service_private.recipients; rev integer; new_id uuid;
begin
  a:=industrial_service_private.processor_access(p_recipient,true);
  perform 1 from industrial_service_private.requests where id=a.request_id for update;
  a:=industrial_service_private.processor_access(p_recipient,true);
  if p_confirmed is distinct from true then raise exception 'Explicit submission required' using errcode='22023'; end if;
  if p_expected_version is distinct from a.draft_version or a.draft_payload is null then raise exception 'Stale or missing draft' using errcode='40001'; end if;
  select coalesce(max(revision_no),0)+1 into rev from industrial_service_private.offer_revisions where recipient_id=a.id;
  insert into industrial_service_private.offer_revisions(recipient_id,revision_no,submitted_by,payload,quoted_subtotal_cents,full_total_cents)
  values(a.id,rev,auth.uid(),a.draft_payload,(a.draft_payload->>'quotedSubtotalCents')::bigint,
    (a.draft_payload->>'fullServiceTotalCents')::bigint) returning id into new_id;
  update industrial_service_private.recipients set draft_payload=null,draft_author=null,draft_saved_at=null,
    draft_version=draft_version+1 where id=a.id;
  return jsonb_build_object('id',new_id,'revisionNo',rev,'draftVersion',a.draft_version+1);
end;
$fn$;

create function industrial_service_private.revoke_recipient(p_request uuid,p_recipient uuid)
returns boolean language plpgsql volatile security definer set search_path='' as $fn$
declare r industrial_service_private.requests;
begin
  r:=industrial_service_private.buyer_access(p_request,true);
  perform 1 from industrial_service_private.requests where id=r.id for update;
  update industrial_service_private.recipients set revoked_at=now(),draft_payload=null,draft_author=null,draft_saved_at=null,
    draft_version=draft_version+1 where id=p_recipient and request_id=r.id and revoked_at is null;
  if not found then raise exception 'Invitation unavailable' using errcode='42501'; end if;
  return true;
end;
$fn$;

-- No direct execution of helper functions. Exact public invoker facades only.
revoke all on all functions in schema industrial_service_private from public,anon,authenticated,service_role;

grant execute on function industrial_service_private.create_request(uuid,uuid,jsonb) to authenticated;
create function public.ags_service_create(p_id uuid,p_snapshot uuid,p_lines jsonb) returns uuid language sql volatile security invoker set search_path='' as $fn$
 select industrial_service_private.create_request(p_id,p_snapshot,p_lines)
$fn$;
revoke all on function public.ags_service_create(uuid,uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.ags_service_create(uuid,uuid,jsonb) to authenticated;

grant execute on function industrial_service_private.release_request(uuid,uuid[],boolean) to authenticated;
create function public.ags_service_release(p_id uuid,p_company_ids uuid[],p_confirmed boolean) returns integer language sql volatile security invoker set search_path='' as $fn$
 select industrial_service_private.release_request(p_id,p_company_ids,p_confirmed)
$fn$;
revoke all on function public.ags_service_release(uuid,uuid[],boolean) from public,anon,authenticated,service_role;
grant execute on function public.ags_service_release(uuid,uuid[],boolean) to authenticated;

grant execute on function industrial_service_private.buyer_read(uuid) to authenticated;
create function public.ags_service_buyer_read(p_id uuid) returns jsonb language sql stable security invoker set search_path='' as $fn$
 select industrial_service_private.buyer_read(p_id)
$fn$;
revoke all on function public.ags_service_buyer_read(uuid) from public,anon,authenticated,service_role;
grant execute on function public.ags_service_buyer_read(uuid) to authenticated;

grant execute on function industrial_service_private.processor_read(uuid) to authenticated;
create function public.ags_service_processor_read(p_recipient uuid) returns jsonb language sql stable security invoker set search_path='' as $fn$
 select industrial_service_private.processor_read(p_recipient)
$fn$;
revoke all on function public.ags_service_processor_read(uuid) from public,anon,authenticated,service_role;
grant execute on function public.ags_service_processor_read(uuid) to authenticated;

grant execute on function industrial_service_private.save_offer(uuid,integer,jsonb) to authenticated;
create function public.ags_service_save(p_recipient uuid,p_expected_version integer,p_offer jsonb) returns jsonb language sql volatile security invoker set search_path='' as $fn$
 select industrial_service_private.save_offer(p_recipient,p_expected_version,p_offer)
$fn$;
revoke all on function public.ags_service_save(uuid,integer,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.ags_service_save(uuid,integer,jsonb) to authenticated;

grant execute on function industrial_service_private.submit_offer(uuid,integer,boolean) to authenticated;
create function public.ags_service_submit(p_recipient uuid,p_expected_version integer,p_confirmed boolean) returns jsonb language sql volatile security invoker set search_path='' as $fn$
 select industrial_service_private.submit_offer(p_recipient,p_expected_version,p_confirmed)
$fn$;
revoke all on function public.ags_service_submit(uuid,integer,boolean) from public,anon,authenticated,service_role;
grant execute on function public.ags_service_submit(uuid,integer,boolean) to authenticated;

grant execute on function industrial_service_private.revoke_recipient(uuid,uuid) to authenticated;
create function public.ags_service_revoke(p_request uuid,p_recipient uuid) returns boolean language sql volatile security invoker set search_path='' as $fn$
 select industrial_service_private.revoke_recipient(p_request,p_recipient)
$fn$;
revoke all on function public.ags_service_revoke(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.ags_service_revoke(uuid,uuid) to authenticated;

notify pgrst,'reload schema';
