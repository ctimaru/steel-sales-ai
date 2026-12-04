-- CONSOLIDATION1.A.4.B1: exact Italian AUTO3 publication crosswalk.
-- Read-only Platform discovery reader; not a claim, identity proof or publisher.
-- Historical links remain in existing ledgers; no new registry or data writes.

create function private.company_identity_b1_resolve_impl(p_candidate_id uuid)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $function$
declare
  v record;
  result jsonb := jsonb_build_object(
    'contract','company-identity-b1-crosswalk-v1',
    'verifies_legal_identity',false,'grants_ownership',false);
begin
  if (select auth.uid()) is null then
    raise exception 'authentication required' using errcode='42501';
  end if;
  perform private.require_platform_permission('discovery.read');
  if p_candidate_id is null then
    raise exception 'candidate UUID required' using errcode='22023';
  end if;

  -- One stable read: no matching by name, domain, VAT, or arbitrary target ID.
  select p.company_id, p.evidence_id, p.actor_type,
    c.id as candidate_id,c.run_id,c.promoted_company_id,c.match_company_id,
    c.country_code as candidate_country,c.review_status,c.publication_actor_type,
    c.governance_status,c.personal_data_detected,c.personal_data_fields,
    c.canonical_domain,c.legal_name as candidate_name,c.vat_id as candidate_vat,
    e.id as recorded_evidence_id,e.candidate_id as evidence_candidate_id,
    e.source_run_id,e.verdict,e.source_rights_state,e.matched_company_name,
    e.identity_confidence,e.observed_domain,e.observed_business_name,
    e.page_evidence_hash,e.reviewed_at,
    l.candidate_id as ledger_candidate_id,l.company_id as ledger_company_id,l.source_domain,
    n.id as canonical_id,n.country_code as canonical_country,n.publication_status,
    n.archived_at,n.legal_name as canonical_name,n.vat_id as canonical_vat,
    r.id as source_run,r.governance_status as source_governance,
    r.terms_status,r.database_rights_status,r.personal_data_policy,r.governance_reviewed_by
  into v
  from private.net_it_auto3_publications p
  left join public.network_company_discovery_candidates c on c.id=p.candidate_id
  left join private.net_it_auto2_evidence e on e.id=p.evidence_id
  left join private.net_pipeline1b2_publication_ledger l on l.candidate_id=p.candidate_id
  left join public.network_companies n on n.id=p.company_id
  left join public.network_company_discovery_runs r on r.id=c.run_id
  where p.candidate_id=p_candidate_id;

  if not found then
    return result || jsonb_build_object('status','unresolved');
  end if;
  if v.candidate_id is distinct from p_candidate_id
     or v.recorded_evidence_id is distinct from v.evidence_id
     or v.recorded_evidence_id is null
     or v.evidence_candidate_id is distinct from p_candidate_id
     or v.source_run is null or v.source_run_id is distinct from v.run_id
     or v.ledger_candidate_id is distinct from p_candidate_id
     or v.ledger_company_id is distinct from v.company_id
     or v.canonical_id is null or v.canonical_id is distinct from v.company_id
     or v.promoted_company_id is distinct from v.company_id
     or (v.match_company_id is not null and v.match_company_id<>v.company_id)
     or v.candidate_country is distinct from 'IT'
     or v.canonical_country is distinct from 'IT'
     or v.actor_type is distinct from 'delegated_agent'
     or v.publication_actor_type is distinct from 'delegated_agent'
     or v.review_status is distinct from 'published' then
    return result || jsonb_build_object('status','ledger_conflict');
  end if;
  if v.publication_status is distinct from 'published' or v.archived_at is not null then
    return result || jsonb_build_object('status','inactive');
  end if;
  -- Use the same two source-rights routes as the existing AUTO3 policy,
  -- including subsequently reviewed sources. A receipt is not a new rights grant.
  if v.governance_status not in ('unreviewed','approved_company_data')
     or v.governance_status is null
     or v.personal_data_detected is distinct from false
     or coalesce(cardinality(v.personal_data_fields),-1)<>0
     or not coalesce((
        (v.source_governance='unreviewed'
         and v.terms_status in ('not_checked','unknown')
         and v.database_rights_status in ('not_assessed','unknown'))
        or (v.source_governance='approved' and v.governance_reviewed_by is not null
         and v.terms_status in ('allows_reuse','allows_limited_reuse')
         and v.database_rights_status in ('low_risk','licensed')
         and v.personal_data_policy in ('company_data_only','exclude_personal_data'))
     ),false)
     or v.source_rights_state is distinct from 'unknown'
     or exists(select 1 from private.net_it_auto2_discards d where d.candidate_id=p_candidate_id)
     or exists(select 1 from public.network_netfast3_suppressed_domains s
         where s.domain=lower(btrim(v.canonical_domain)))
     or exists(select 1 from private.net_it_auto2_evidence x
         where x.candidate_id=p_candidate_id
           and (x.reviewed_at,x.id)>(v.reviewed_at,v.evidence_id)
           and (x.source_run_id is distinct from v.run_id
             or x.verdict is distinct from 'identity_supported'
             or x.source_rights_state is distinct from 'unknown'
             or x.matched_company_name is distinct from true
             or not coalesce(x.identity_confidence>=0.94,false)
             or not coalesce(x.page_evidence_hash ~ '^[a-f0-9]{64}
    return result || jsonb_build_object('status','blocked');
  end if;
  -- Never guess a target from a similar name. These comparisons only
  -- invalidate an existing exact-ID receipt; a mismatch requires re-evidence.
  if v.verdict is distinct from 'identity_supported'
     or v.matched_company_name is distinct from true
     or not coalesce(v.identity_confidence>=0.94,false)
     or not coalesce(v.page_evidence_hash ~ '^[a-f0-9]{64}$',false)
     or nullif(btrim(v.canonical_domain),'') is null
     or v.observed_domain is distinct from lower(btrim(v.canonical_domain))
     or v.source_domain is distinct from lower(btrim(v.canonical_domain))
     or nullif(btrim(v.candidate_name),'') is null
     or lower(btrim(v.observed_business_name)) is distinct from lower(btrim(v.candidate_name))
     or lower(btrim(v.canonical_name)) is distinct from lower(btrim(v.candidate_name))
     or (v.candidate_vat is not null and v.canonical_vat is not null
       and v.candidate_vat is distinct from v.canonical_vat) then
    return result || jsonb_build_object('status','evidence_conflict');
  end if;
  return result || jsonb_build_object('status','resolved',
    'canonical_company_id',v.company_id,'provenance','auto2_auto3_publication_ledger');
end;
$function$;

revoke all on function private.company_identity_b1_resolve_impl(uuid)
  from public,anon,authenticated,service_role;
grant execute on function private.company_identity_b1_resolve_impl(uuid) to authenticated;

create function public.company_identity_b1_resolve(p_candidate_id uuid)
returns jsonb
language sql stable security invoker
set search_path = ''
as $function$
  select private.company_identity_b1_resolve_impl(p_candidate_id);
$function$;
revoke all on function public.company_identity_b1_resolve(uuid)
  from public,anon,authenticated,service_role;
grant execute on function public.company_identity_b1_resolve(uuid) to authenticated;
comment on function public.company_identity_b1_resolve(uuid) is
  'Platform discovery.read only. Exact AUTO3 candidate-to-active canonical link; no claim, legal identity verification, owner access or publication.';
,false)
             or x.observed_domain is distinct from lower(btrim(v.canonical_domain))
             or lower(btrim(x.observed_business_name)) is distinct from lower(btrim(v.candidate_name)))) then
    return result || jsonb_build_object('status','blocked');
  end if;
  -- Never guess a target from a similar name. These comparisons only
  -- invalidate an existing exact-ID receipt; a mismatch requires re-evidence.
  if v.verdict is distinct from 'identity_supported'
     or v.matched_company_name is distinct from true
     or not coalesce(v.identity_confidence>=0.94,false)
     or not coalesce(v.page_evidence_hash ~ '^[a-f0-9]{64}$',false)
     or nullif(btrim(v.canonical_domain),'') is null
     or v.observed_domain is distinct from lower(btrim(v.canonical_domain))
     or v.source_domain is distinct from lower(btrim(v.canonical_domain))
     or nullif(btrim(v.candidate_name),'') is null
     or lower(btrim(v.observed_business_name)) is distinct from lower(btrim(v.candidate_name))
     or lower(btrim(v.canonical_name)) is distinct from lower(btrim(v.candidate_name))
     or (v.candidate_vat is not null and v.canonical_vat is not null
       and v.candidate_vat is distinct from v.canonical_vat) then
    return result || jsonb_build_object('status','evidence_conflict');
  end if;
  return result || jsonb_build_object('status','resolved',
    'canonical_company_id',v.company_id,'provenance','auto2_auto3_publication_ledger');
end;
$function$;

revoke all on function private.company_identity_b1_resolve_impl(uuid)
  from public,anon,authenticated,service_role;
grant execute on function private.company_identity_b1_resolve_impl(uuid) to authenticated;

create function public.company_identity_b1_resolve(p_candidate_id uuid)
returns jsonb
language sql stable security invoker
set search_path = ''
as $function$
  select private.company_identity_b1_resolve_impl(p_candidate_id);
$function$;
revoke all on function public.company_identity_b1_resolve(uuid)
  from public,anon,authenticated,service_role;
grant execute on function public.company_identity_b1_resolve(uuid) to authenticated;
comment on function public.company_identity_b1_resolve(uuid) is
  'Platform discovery.read only. Exact AUTO3 candidate-to-active canonical link; no claim, legal identity verification, owner access or publication.';
