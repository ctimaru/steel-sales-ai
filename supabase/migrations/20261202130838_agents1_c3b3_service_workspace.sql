-- C3.B3.B candidate: additive integration endpoints, local-only until reviewed.
-- B2 is preserved verbatim. Tighten account/snapshot boundaries and share the
-- exact same eligibility predicate between the displayed list and release.
create or replace function industrial_service_private.actor(p_org uuid,p_write boolean,p_area text)
returns uuid language plpgsql stable security definer set search_path='' as $fn$
declare u uuid := auth.uid();
begin
  if u is null or coalesce(auth.jwt()->>'is_anonymous','false')='true'
    or not industrial_service_private.admitted(p_org,p_area) or not exists(
    select 1 from public.organization_memberships m
    join public.organizations o on o.id=m.organization_id
    where o.onboarding_status is distinct from 'suspended' and m.organization_id=p_org and m.user_id=u and m.status='active'
      and (not p_write or m.role::text in ('owner','admin','member'))
  ) or coalesce((public.lr5_account_lifecycle_state()->>'access_suspended')::boolean,false)
    or (p_write and private.office_write_denied(p_org,p_area)) then
    raise exception 'Service workspace access denied' using errcode='42501';
  end if;
  return u;
end;
$fn$;

create or replace function industrial_service_private.create_request(p_id uuid,p_snapshot uuid,p_lines jsonb)
returns uuid language plpgsql volatile security definer set search_path='' as $fn$
declare d public.buyer_distintas; v_user uuid; j jsonb; ref jsonb; l public.buyer_distinta_lines;
  line_id uuid; pos integer:=0; q numeric; u text; k text; cap text; refs jsonb;
begin
  select * into d from public.buyer_distintas where id=p_snapshot;
  if not found or d.owner_user_id is distinct from auth.uid() or d.organization_id is null or d.archived_at is not null then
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


create function industrial_service_private.eligible_processor_org(p_request uuid,p_company uuid)
returns uuid language sql stable security definer set search_path='' as $fn$
  select case when count(distinct l.organization_id)=1 then (array_agg(distinct l.organization_id))[1] else null end
  from industrial_service_private.requests r
  join public.organization_network_company_links l on l.network_company_id=p_company and l.link_status='active'
  join public.network_companies c on c.id=l.network_company_id
  join public.organizations o on o.id=l.organization_id
  where r.id=p_request and r.buyer_user_id=auth.uid()
    and c.publication_status='published' and c.archived_at is null
    and l.organization_id<>r.buyer_org_id and o.onboarding_status is distinct from 'suspended'
    and industrial_service_private.admitted(l.organization_id,'commercial')
    -- Ambiguous active company links must fail closed even if one org is inactive.
    and (select count(distinct lk.organization_id) from public.organization_network_company_links lk
      where lk.network_company_id=p_company and lk.link_status='active')=1
    and exists(select 1 from public.organization_memberships m where m.organization_id=l.organization_id and m.status='active')
    and exists(select 1 from public.network_company_role_assignments ra join public.network_company_roles ro on ro.id=ra.role_id
      where ra.company_id=c.id and ro.canonical_key='processor_service_provider' and ro.status='active')
    and not exists(select 1 from industrial_service_private.request_lines s where s.request_id=r.id
      and not exists(select 1 from public.network_facilities f join public.network_facility_capabilities fc on fc.facility_id=f.id
        join public.network_capabilities cap on cap.id=fc.capability_id
        where f.company_id=c.id and f.publication_status='published' and f.archived_at is null
          and cap.canonical_key=s.capability_key and cap.status='active'
          and fc.verification_status not in ('rejected','revoked','expired')));
$fn$;

create or replace function industrial_service_private.release_request(p_id uuid,p_company_ids uuid[],p_confirmed boolean)
returns integer language plpgsql volatile security definer set search_path='' as $fn$
declare r industrial_service_private.requests; c_id uuid; supplier_org uuid;
begin
  r:=industrial_service_private.buyer_access(p_id,true);
  select * into r from industrial_service_private.requests where id=p_id for update;
  if r.status<>'draft' or exists(select 1 from public.buyer_distintas d where d.id=r.source_snapshot_id and d.archived_at is not null) or p_confirmed is distinct from true or coalesce(cardinality(p_company_ids),0) not between 1 and 10
    or exists(select 1 from unnest(p_company_ids) as x(id) where id is null)
    or (select count(distinct id) from unnest(p_company_ids) as x(id))<>cardinality(p_company_ids) then
    raise exception 'Explicit unique recipient confirmation required' using errcode='22023';
  end if;
  perform private.pa1_3_require_network_access(r.buyer_org_id);
  foreach c_id in array p_company_ids loop
    -- Never bypass the private shortlist by directly invoking the public RPC.
    if not exists(select 1 from public.network_saved_companies sc
      where sc.organization_id=r.buyer_org_id and sc.user_id=auth.uid() and sc.network_company_id=c_id)
      then raise exception 'Processor not in private shortlist' using errcode='42501'; end if;
    supplier_org:=industrial_service_private.eligible_processor_org(p_id,c_id);
    if supplier_org is null then raise exception 'Processor unavailable or lacks published capability' using errcode='42501'; end if;
    insert into industrial_service_private.recipients(request_id,company_id,processor_org_id,confirmed_by)
      values(p_id,c_id,supplier_org,auth.uid());
  end loop;
  update industrial_service_private.requests set status='released',released_at=now() where id=p_id;
  return cardinality(p_company_ids);
end;
$fn$;

create function industrial_service_private.buyer_index(p_org uuid,p_snapshot uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare d public.buyer_distintas;
begin
  perform industrial_service_private.actor(p_org,false,'purchasing');
  select * into d from public.buyer_distintas where id=p_snapshot and organization_id=p_org and owner_user_id=auth.uid();
  if not found then raise exception 'Source snapshot unavailable' using errcode='42501'; end if;
  return jsonb_build_object('archived',d.archived_at is not null,
    'requests',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'status',r.status,'createdAt',r.created_at,'lineCount',r.line_count) order by r.created_at desc,r.id)
      from (select rq.id,rq.status,rq.created_at,(select count(*) from industrial_service_private.request_lines s where s.request_id=rq.id) as line_count
        from industrial_service_private.requests rq where rq.buyer_org_id=p_org and rq.buyer_user_id=auth.uid() and rq.source_snapshot_id=p_snapshot
        order by rq.created_at desc,rq.id limit 30) r),'[]'::jsonb),
    'capabilities',coalesce((select jsonb_agg(jsonb_build_object('key',c.canonical_key,'label',c.display_name) order by c.display_name,c.canonical_key)
      from public.network_capabilities c where c.status='active' and c.canonical_key in (
        'cut_to_length','laser_cutting','sawing','slitting','oxy_cutting','plasma_cutting','bending_forming',
        'galvanizing','heat_treatment','painting_coating','pickling_oiling','testing_ndt','welding_fabrication'
      )),'[]'::jsonb));
end;
$fn$;

create function industrial_service_private.candidates(p_org uuid,p_request uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare r industrial_service_private.requests;
begin
  r:=industrial_service_private.buyer_access(p_request,false);
  if r.buyer_org_id<>p_org or r.status<>'draft' then raise exception 'Service draft unavailable' using errcode='42501'; end if;
  perform private.pa1_3_require_network_access(p_org);
  if exists(select 1 from public.buyer_distintas d where d.id=r.source_snapshot_id and d.archived_at is not null) then
    return '[]'::jsonb;
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'name',e.name,'country',e.country_code) order by e.name,e.id)
    from (select c.id,coalesce(nullif(c.trading_name,''),c.legal_name) as name,c.country_code
      from public.network_saved_companies s join public.network_companies c on c.id=s.network_company_id
      where s.organization_id=p_org and s.user_id=auth.uid()
        and industrial_service_private.eligible_processor_org(r.id,c.id) is not null
      order by name,c.id limit 100) e),'[]'::jsonb);
end;
$fn$;

create function industrial_service_private.processor_index(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $fn$
begin
  perform industrial_service_private.actor(p_org,false,'commercial');
  return coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'requestId',e.request_id,'releasedAt',e.released_at,
      'lineCount',e.line_count,'revisionCount',e.revision_count) order by e.released_at desc,e.id)
    from (select a.id,a.request_id,r.released_at,
      (select count(*) from industrial_service_private.request_lines s where s.request_id=r.id) as line_count,
      (select count(*) from industrial_service_private.offer_revisions v where v.recipient_id=a.id) as revision_count
      from industrial_service_private.recipients a join industrial_service_private.requests r on r.id=a.request_id
      join public.network_companies c on c.id=a.company_id
      where a.processor_org_id=p_org and a.revoked_at is null and r.status='released'
        and industrial_service_private.admitted(r.buyer_org_id,'purchasing')
        and c.publication_status='published' and c.archived_at is null
        and exists(select 1 from public.organization_network_company_links l where l.organization_id=p_org and l.network_company_id=a.company_id and l.link_status='active')
      order by r.released_at desc,a.id limit 30) e),'[]'::jsonb);
end;
$fn$;

revoke all on function industrial_service_private.eligible_processor_org(uuid,uuid) from public,anon,authenticated,service_role;

revoke all on function industrial_service_private.buyer_index(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function industrial_service_private.buyer_index(uuid,uuid) to authenticated;
create function public.ags_service_buyer_index(p_org uuid,p_snapshot uuid) returns jsonb language sql stable security invoker set search_path='' as $fn$
 select industrial_service_private.buyer_index(p_org,p_snapshot)
$fn$;
revoke all on function public.ags_service_buyer_index(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.ags_service_buyer_index(uuid,uuid) to authenticated;

revoke all on function industrial_service_private.candidates(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function industrial_service_private.candidates(uuid,uuid) to authenticated;
create function public.ags_service_candidates(p_org uuid,p_request uuid) returns jsonb language sql stable security invoker set search_path='' as $fn$
 select industrial_service_private.candidates(p_org,p_request)
$fn$;
revoke all on function public.ags_service_candidates(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.ags_service_candidates(uuid,uuid) to authenticated;

revoke all on function industrial_service_private.processor_index(uuid) from public,anon,authenticated,service_role;
grant execute on function industrial_service_private.processor_index(uuid) to authenticated;
create function public.ags_service_processor_index(p_org uuid) returns jsonb language sql stable security invoker set search_path='' as $fn$
 select industrial_service_private.processor_index(p_org)
$fn$;
revoke all on function public.ags_service_processor_index(uuid) from public,anon,authenticated,service_role;
grant execute on function public.ags_service_processor_index(uuid) to authenticated;

notify pgrst,'reload schema';
