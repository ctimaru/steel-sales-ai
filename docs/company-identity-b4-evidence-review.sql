-- B4: immutable evidence assessment of an exact B23 correction.
-- Maintenance-only. No browser/service grants, provider call or canonical write.
create table private.company_identity_b4_assessments (
 id uuid primary key default gen_random_uuid(),
 correction_id uuid not null references private.company_identity_owner_corrections(id) on delete restrict,
 owner_event_id uuid not null references private.company_identity_owner_decisions(id) on delete restrict,
 snapshot_hash text not null check(snapshot_hash ~ '^[a-f0-9]{64}$'),
 assessment jsonb not null check(jsonb_typeof(assessment)='object'
   and octet_length(assessment::text)<=32768),
 assessed_at timestamptz not null default clock_timestamp(),
 unique(correction_id,snapshot_hash)
);
alter table private.company_identity_b4_assessments enable row level security;
revoke all on private.company_identity_b4_assessments from public,anon,authenticated,service_role;
create function private.company_identity_b4_immutable()
returns trigger language plpgsql security invoker set search_path=''
as $fn$
begin
 raise exception 'identity assessments are immutable' using errcode='55000';
end;
$fn$;
revoke all on function private.company_identity_b4_immutable() from public,anon,authenticated,service_role;
create trigger company_identity_b4_immutable before update or delete
 on private.company_identity_b4_assessments for each row
 execute function private.company_identity_b4_immutable();

-- Only explicit typed values from the original evidence contract. Never
-- promote candidate VAT or company fields to independent evidence.
create function private.company_identity_b4_compare(p_field text,p_observed text,p_proposed text)
returns text language plpgsql immutable security invoker set search_path=''
as $fn$
declare a text; b text;
begin
 if p_observed is null or p_proposed is null then return 'missing'; end if;
 if p_field='legal_name' then
   a:=lower(btrim(regexp_replace(p_observed,'[[:space:]]+',' ','g')));
   b:=lower(btrim(regexp_replace(p_proposed,'[[:space:]]+',' ','g')));
   if char_length(a) not between 2 and 255 or char_length(b) not between 2 and 255
      or a ~ '[[:cntrl:]]' or b ~ '[[:cntrl:]]' then return 'missing'; end if;
 elsif p_field='vat_id' then
   a:=regexp_replace(upper(btrim(p_observed)),'^IT','');
   b:=regexp_replace(upper(btrim(p_proposed)),'^IT','');
   if a !~ '^[0-9]{11}$' or b !~ '^[0-9]{11}$' then return 'missing'; end if;
 else
   return 'missing'; -- Registration numbers are not captured by AUTO2/VIES.
 end if;
 if a=b then return 'supports'; end if;
 return 'differs';
end;
$fn$;
revoke all on function private.company_identity_b4_compare(text,text,text)
 from public,anon,authenticated,service_role;

create function private.company_identity_b4_prepare(p_correction uuid)
returns jsonb language plpgsql volatile security invoker set search_path=''
as $fn$
declare
 c private.company_identity_owner_corrections%rowtype;
 n public.network_companies%rowtype;
 d private.company_identity_owner_decisions%rowtype;
 v_old text;
 v_links integer;
 v_bad integer;
 v_rows integer;
 v_evidence jsonb:='[]'::jsonb;
 v_fresh_support integer:=0; v_fresh_diff integer:=0;
 v_old_support integer:=0; v_old_diff integer:=0;
 v_unusable integer:=0; v_vies_support integer:=0;
 v_status text; v_reliability text:='not_assessable';
 v_reasons text[]:='{}';
 v_packet jsonb;
begin
 select * into c from private.company_identity_owner_corrections where id=p_correction;
 if not found then return jsonb_build_object('status','unavailable','reason','unknown_correction'); end if;
 -- Same company lock as B23; a subsequent owner event invalidates this packet.
 select * into n from public.network_companies where id=c.network_company_id for share;
 if not found or n.archived_at is not null or n.claimed_status is distinct from 'claimed'
    or n.publication_status not in ('draft','pending_review','published') then
   return jsonb_build_object('status','unavailable','reason','inactive_company');
 end if;
 perform 1 from public.network_company_claims cl
 join public.organization_network_company_links l on l.organization_id=cl.organization_id
   and l.network_company_id=cl.network_company_id
 join public.organization_memberships m on m.organization_id=cl.organization_id
 join auth.users u on u.id=m.user_id
 where cl.id=c.claim_id and l.id=c.link_id and cl.organization_id=c.organization_id
   and cl.network_company_id=c.network_company_id and cl.status='approved'
   and cl.proof_status='verified' and cl.revoked_at is null and l.link_status='active'
   and m.user_id=c.actor_user_id and m.status='active' and m.role='admin'
   and u.email_confirmed_at is not null and u.deleted_at is null and u.is_anonymous=false
   and (u.banned_until is null or u.banned_until<=clock_timestamp())
   and (l.claim_id=cl.id or (l.claim_id is null and exists(
     select 1 from public.company_registration_applications a where a.id=l.application_id
       and a.application_status='activated' and a.activated_organization_id=c.organization_id
       and a.matched_network_company_id=c.network_company_id)))
 for share of cl,l,m,u;
 if not found then return jsonb_build_object('status','unavailable','reason','inactive_owner_epoch'); end if;
 -- Registration bridge remains part of the authority while this assessment is built.
 perform 1 from public.company_registration_applications a
 join public.organization_network_company_links l on l.application_id=a.id
 where l.id=c.link_id and a.application_status='activated'
   and a.activated_organization_id=c.organization_id and a.matched_network_company_id=c.network_company_id
 for share of a;
 if exists(select 1 from public.organization_network_company_links l
    where l.id=c.link_id and l.application_id is not null) and not found then
   return jsonb_build_object('status','unavailable','reason','inactive_registration_bridge');
 end if;
 select * into d from private.company_identity_owner_decisions
 where correction_id=c.id order by event_no desc limit 1;
 if not found or d.event_kind not in ('submitted','owner_supported') then
   return jsonb_build_object('status','unavailable','reason','owner_decision_inactive');
 end if;
 v_old:=case c.field_key when 'legal_name' then n.legal_name when 'vat_id' then n.vat_id
    else n.registration_id end;
 if v_old is distinct from c.previous_value then
   return jsonb_build_object('status','unavailable','reason','stale_canonical_snapshot');
 end if;

 -- Exact persisted receipt only. Never search domains/names to select a company.
 -- Original receipt and independent ledger must agree; current source/run
 -- rights, candidate and later observations are checked anew.
 select count(*), count(*) filter(where dc.id is null or dc.promoted_company_id is distinct from n.id
      or dc.review_status is distinct from 'published' or dc.country_code is distinct from 'IT'
      or (dc.match_company_id is not null and dc.match_company_id<>n.id)
      or dc.publication_actor_type is distinct from 'delegated_agent'
      or p.actor_type is distinct from 'delegated_agent'
      or l.company_id is distinct from n.id or l.source_domain is distinct from lower(btrim(dc.canonical_domain))
      or e.candidate_id is distinct from p.candidate_id or e.source_run_id is distinct from dc.run_id
      or e.verdict is distinct from 'identity_supported' or e.source_rights_state is distinct from 'unknown'
      or e.matched_company_name is distinct from true
      or not coalesce(e.identity_confidence>=0.94,false)
      or not coalesce(e.page_evidence_hash ~ '^[a-f0-9]{64}$',false)
      or e.observed_domain is distinct from lower(btrim(dc.canonical_domain))
      or exists(select 1 from private.net_it_auto2_evidence x where x.candidate_id=p.candidate_id
        and x.reviewed_at>=e.reviewed_at and x.source_rights_state='restricts_reuse')
      or dc.personal_data_detected is distinct from false or coalesce(cardinality(dc.personal_data_fields),-1)<>0
      or dc.governance_status not in ('unreviewed','approved_company_data')
      or dc.governance_status is null or r.id is null
      or not coalesce(((r.governance_status='unreviewed'
         and r.terms_status in ('not_checked','unknown')
         and r.database_rights_status in ('not_assessed','unknown'))
        or (r.governance_status='approved' and r.governance_reviewed_by is not null
         and r.terms_status in ('allows_reuse','allows_limited_reuse')
         and r.database_rights_status in ('low_risk','licensed')
         and r.personal_data_policy in ('company_data_only','exclude_personal_data'))),false)
      or exists(select 1 from private.net_it_auto2_discards x where x.candidate_id=p.candidate_id)
      or exists(select 1 from public.network_netfast3_suppressed_domains x where x.domain=lower(btrim(dc.canonical_domain))))
 into v_links,v_bad
 from private.net_it_auto3_publications p
 left join private.net_pipeline1b2_publication_ledger l on l.candidate_id=p.candidate_id
 left join public.network_company_discovery_candidates dc on dc.id=p.candidate_id
 left join public.network_company_discovery_runs r on r.id=dc.run_id
 left join private.net_it_auto2_evidence e on e.id=p.evidence_id
 where p.company_id=n.id;

 if n.country_code<>'IT' then
   v_status:='insufficient'; v_reasons:=array['unsupported_country'];
 elsif v_links=0 then
   v_status:='insufficient'; v_reasons:=array['no_exact_receipt'];
 elsif v_bad>0 then
   v_status:='blocked'; v_reasons:=array['source_or_ledger_blocked'];
 elsif v_links>10 then
   v_status:='insufficient'; v_reasons:=array['too_many_sources'];
 else
   -- Latest observation per exact candidate and evidence family. A later
   -- restrictive or contradictory observation cannot be silently ignored.
   with observations as (
     select e.id,e.candidate_id,e.reviewed_at,e.reviewer_version,e.reviewer_kind,e.verdict,
       e.source_rights_state,e.matched_company_name,e.identity_confidence,
       e.observed_domain,e.observed_business_name,e.company_page_url,e.page_evidence_hash,
       e.source_run_id,dc.run_id,dc.canonical_domain,
       case when e.reviewer_version='net-it-vies1-v1' then 'vies_observation'
        when e.reviewer_version ~ '^net-it-auto2-firstparty-v[1-4]$' then 'first_party_observation'
        else 'unsupported_observation' end as family,
       case when e.reviewer_version='net-it-vies1-v1' and c.field_key='vat_id'
             then e.evidence->>'vat_id'
            when e.reviewer_version='net-it-vies1-v1' and c.field_key='legal_name'
             then e.evidence->>'vies_registered_name'
            when e.reviewer_version ~ '^net-it-auto2-firstparty-v[1-4]$' and c.field_key='legal_name'
             then e.observed_business_name else null end as observed_value
     from private.net_it_auto3_publications p
     join public.network_company_discovery_candidates dc on dc.id=p.candidate_id
     join private.net_it_auto2_evidence e on e.candidate_id=p.candidate_id
     where p.company_id=n.id
   ), latest as (
     select distinct on (candidate_id,family) * from observations
      order by candidate_id,family,reviewed_at desc,id desc
   ), classified as (
     select *,
      case when family='unsupported_observation' or reviewer_kind is distinct from 'software_agent'
        or verdict is distinct from 'identity_supported'
        or source_rights_state is distinct from 'unknown'
        or matched_company_name is distinct from true
        or not coalesce(identity_confidence>=0.94,false)
        or not coalesce(page_evidence_hash ~ '^[a-f0-9]{64}$',false)
        or source_run_id is distinct from run_id
        or observed_domain is distinct from lower(btrim(canonical_domain))
        or reviewed_at>statement_timestamp()
        or company_page_url is null or company_page_url !~ '^https://[A-Za-z0-9.-]+(/[A-Za-z0-9._~/%+-]*)?$'
        or regexp_replace(lower(split_part(company_page_url,'/',3)),'^www[.]','') is distinct from
           regexp_replace(lower(btrim(canonical_domain)),'^www[.]','')
        then 'unusable'
        else private.company_identity_b4_compare(c.field_key,observed_value,c.proposed_value)
      end as relation,
      reviewed_at>=c.created_at and reviewed_at>=statement_timestamp()-interval '30 days'
        and reviewed_at<=statement_timestamp() as fresh
     from latest
   )
   select count(*), count(*) filter(where relation='supports' and fresh),
      count(*) filter(where relation='differs' and fresh),
      count(*) filter(where relation='supports' and not fresh),
      count(*) filter(where relation='differs' and not fresh),
      count(*) filter(where relation='unusable'),
      count(*) filter(where relation='supports' and fresh and family='vies_observation'),
      coalesce(jsonb_agg(jsonb_build_object('evidence_id',id,'candidate_id',candidate_id,
       'family',family,'observed_at',reviewed_at,'page_hash',page_evidence_hash,
       'source_reference',case when relation<>'unusable' then company_page_url else null end,
       'relation',relation,'fresh',fresh) order by candidate_id,family,id),'[]'::jsonb)
   into v_rows,v_fresh_support,v_fresh_diff,v_old_support,v_old_diff,v_unusable,v_vies_support,v_evidence
   from classified;
   if v_rows>30 or octet_length(v_evidence::text)>26000 then
     v_status:='insufficient'; v_reasons:=array['too_many_sources']; v_evidence:='[]'::jsonb;
     v_fresh_support:=0; v_fresh_diff:=0; v_old_support:=0; v_old_diff:=0; v_unusable:=0; v_vies_support:=0;
   else
     if v_fresh_support>0 then v_reasons:=array_append(v_reasons,'fresh_matches'); end if;
     if v_fresh_diff>0 then v_reasons:=array_append(v_reasons,'fresh_conflicts'); end if;
     if v_old_support>0 then v_reasons:=array_append(v_reasons,'historical_matches'); end if;
     if v_old_diff>0 then v_reasons:=array_append(v_reasons,'historical_conflicts'); end if;
     if v_unusable>0 then
       v_reasons:=array_append(v_reasons,'unusable_observation');
       v_status:='blocked';
     elsif v_fresh_support>0 and v_fresh_diff>0 then v_status:='mixed'; v_reliability:='low';
     elsif v_fresh_support>0 then
       v_status:='corroborated';
       v_reliability:=case when v_vies_support>0 and v_old_diff=0 then 'strong' else 'moderate' end;
     elsif v_fresh_diff>0 then v_status:='conflicting_evidence'; v_reliability:='moderate';
     elsif v_old_support+v_old_diff>0 then v_status:='historical_only'; v_reliability:='low';
     else v_status:='insufficient'; v_reasons:=array_append(v_reasons,'missing_field_evidence');
     end if;
   end if;
 end if;
 v_packet:=jsonb_build_object('contract','company-identity-b4-v1',
   'correction_id',c.id,'owner_event_id',d.id,'field',c.field_key,
   'status',v_status,'reliability',v_reliability,'reasons',to_jsonb(v_reasons),
   'counts',jsonb_build_object('fresh_matches',v_fresh_support,'fresh_conflicts',v_fresh_diff,
    'historical_matches',v_old_support,'historical_conflicts',v_old_diff,'unusable',v_unusable,
    'fresh_vies_matches',v_vies_support),
   'evidence',v_evidence,'legal_identity_verified',false,'applied',false,
   'ai_used',false);
 return v_packet||jsonb_build_object('snapshot_hash',encode(sha256(convert_to(v_packet::text,'UTF8')),'hex'));
end;
$fn$;
revoke all on function private.company_identity_b4_prepare(uuid)
 from public,anon,authenticated,service_role;

-- The server recalculates the entire assessment; no caller-supplied verdict,
-- model confidence or evidence payload is trusted. Same snapshot idempotent.
create function private.company_identity_b4_record(p_correction uuid,p_expected_hash text)
returns jsonb language plpgsql volatile security invoker set search_path=''
as $fn$
declare v jsonb; v_id uuid; v_new boolean;
begin
 v:=private.company_identity_b4_prepare(p_correction);
 if not (v ? 'snapshot_hash') or p_expected_hash is distinct from v->>'snapshot_hash' then
   raise exception 'stale or unavailable assessment' using errcode='40001';
 end if;
 insert into private.company_identity_b4_assessments(correction_id,owner_event_id,snapshot_hash,assessment)
 values(p_correction,(v->>'owner_event_id')::uuid,p_expected_hash,v)
 on conflict(correction_id,snapshot_hash) do nothing returning id into v_id;
 v_new:=found;
 if not v_new then select id into v_id from private.company_identity_b4_assessments
   where correction_id=p_correction and snapshot_hash=p_expected_hash; end if;
 return jsonb_build_object('contract','company-identity-b4-receipt-v1','assessment_id',v_id,
  'snapshot_hash',p_expected_hash,'status',v->>'status','replayed',not v_new,
  'ai_used',false,'applied',false);
end;
$fn$;
revoke all on function private.company_identity_b4_record(uuid,text)
 from public,anon,authenticated,service_role;
comment on table private.company_identity_b4_assessments is
 'Immutable deterministic evidence assessments; not legal certification, owner approval, AI usage or canonical application.';
