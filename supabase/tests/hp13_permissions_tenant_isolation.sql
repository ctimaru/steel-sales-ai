-- HP13 — Permissions & Tenant Isolation Re-Audit
-- Launch gate regression: 0 cross-tenant leaks / 0 privilege escalation.
-- Disposable CI transaction only; all fixtures roll back.

begin;

create or replace function pg_temp.hp13_assert(ok boolean,message text)
returns void language plpgsql as $$
begin
  if not coalesce(ok,false) then
    raise exception 'HP13 assertion failed: %',message;
  end if;
end;
$$;

create or replace function pg_temp.hp13_assert_raises(statement text,expected_fragment text)
returns void language plpgsql as $$
begin
  begin
    execute statement;
  exception when others then
    if position(lower(expected_fragment) in lower(sqlerrm))=0 then
      raise exception 'HP13 expected error containing "%", got "%"',
        expected_fragment,sqlerrm;
    end if;
    return;
  end;
  raise exception 'HP13 statement unexpectedly succeeded: %',statement;
end;
$$;


-- NET-MAP-DRILL1 source catalog may not be queried by a browser role.
-- Regional function entrypoints must remain authenticated-only with a
-- pinned search path; neither Free nor Pro access bypasses the org guard.
select pg_temp.hp13_assert(
  exists (
    select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relname='network_europe2_extra_regions'
      and c.relrowsecurity
  ) and not has_table_privilege('authenticated','public.network_europe2_extra_regions','SELECT')
    and not has_table_privilege('anon','public.network_europe2_extra_regions','SELECT')
    and (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname='public'
        and p.proname in ('net_europe2_region_coverage','net_europe2_region_search')
        and p.prosecdef
        and has_function_privilege('authenticated',p.oid,'EXECUTE')
        and not has_function_privilege('anon',p.oid,'EXECUTE')
        and coalesce(array_to_string(p.proconfig,','),'') like '%search_path=""%')=2,
  'NET-MAP-DRILL1 non-EU region RPCs and catalog must preserve tenant isolation'
);

-- ---------------------------------------------------------------------------
-- 1. Structural exposure audit
-- ---------------------------------------------------------------------------

-- RLS + no policy is intentionally deny-by-default only when browser roles
-- also have no CRUD grants. Any future grant turns this gate red.
select pg_temp.hp13_assert(
  not exists (
    select 1
    from pg_class c
    join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public'
      and c.relkind in ('r','p')
      and c.relrowsecurity
      and not exists (
        select 1 from pg_policy p where p.polrelid=c.oid
      )
      and (
        has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE')
        or has_table_privilege(
          'authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE'
        )
      )
  ),
  'RLS/no-policy tables must remain deny-by-default for browser roles'
);

-- Browser-readable views must execute with caller permissions.
select pg_temp.hp13_assert(
  not exists (
    select 1
    from pg_class c
    join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public'
      and c.relkind='v'
      and (
        has_table_privilege('anon',c.oid,'SELECT')
        or has_table_privilege('authenticated',c.oid,'SELECT')
      )
      and not (
        coalesce(c.reloptions,'{}'::text[])
        @> array['security_invoker=true']
      )
  ),
  'browser-readable public views must be security_invoker'
);

-- SEC1: The 11 public Scuola/Knowledge/Steel Pulse readers have been
-- turned into SECURITY INVOKER facades. Their published-only privileged
-- implementations now live in sec1_public, which is not a PostgREST schema.
-- No new anon SECURITY DEFINER may be exposed through public.
select pg_temp.hp13_assert(
  (
    select count(*)
    from pg_proc p
    join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public'
      and p.prosecdef
      and has_function_privilege('anon',p.oid,'EXECUTE')
  )=0,
  'SEC1: anonymous SECURITY DEFINER surface in public must be zero'
);

select pg_temp.hp13_assert(
  (
    select count(*)
    from pg_proc p
    join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public'
      and not p.prosecdef
      and has_function_privilege('anon',p.oid,'EXECUTE')
      and p.proname in (
        'k2_public_knowledge_grade',
        'k2_public_knowledge_grades',
        'k2_public_knowledge_standard',
        'k2_public_knowledge_standards',
        'k5_public_tube_weight_references',
        'k6_public_tube_dimension_page',
        'k6_public_tube_dimension_pages',
        'k7_public_tube_family_hubs',
        'k7_public_tube_size_hub',
        'k7_public_tube_size_hubs',
        'sp4_public_steel_pulse_feed'
      )
  )=11,
  'SEC1: preserve exactly 11 anonymous published-only SECURITY INVOKER facades'
);

select pg_temp.hp13_assert(
  not exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public'
      and p.prosecdef
      and has_function_privilege('anon',p.oid,'EXECUTE')
      and p.proname not in (
        'k2_public_knowledge_grade',
        'k2_public_knowledge_grades',
        'k2_public_knowledge_standard',
        'k2_public_knowledge_standards',
        'k5_public_tube_weight_references',
        'k6_public_tube_dimension_page',
        'k6_public_tube_dimension_pages',
        'k7_public_tube_family_hubs',
        'k7_public_tube_size_hub',
        'k7_public_tube_size_hubs',
        -- SP4: rights-current, default-off, read-only public Steel Pulse cards.
        'sp4_public_steel_pulse_feed'
      )
  ),
  'no unreviewed anonymous SECURITY DEFINER function may be exposed'
);

select pg_temp.hp13_assert(
  not exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public'
      and p.prosecdef
      and has_function_privilege('anon',p.oid,'EXECUTE')
      and (
        p.provolatile<>'s'
        or coalesce(array_to_string(p.proconfig,','),'') not like '%search_path=""%'
        or pg_get_functiondef(p.oid) ilike '%organization_memberships%'
        or pg_get_functiondef(p.oid) ilike '%organization_id%'
        or pg_get_functiondef(p.oid) ilike '%auth.users%'
        or pg_get_functiondef(p.oid) ilike '%platform_staff%'
        or pg_get_functiondef(p.oid) ilike '%commercial_%'
        or pg_get_functiondef(p.oid) ilike '%marketplace_%'
      )
  ),
  'anonymous SECURITY DEFINER functions must stay stable, fixed-path and tenant-free'
);

-- Authenticated SECURITY DEFINER exposure is constrained to the audited
-- legacy allowlist. We intentionally do not freeze an exact count: removing
-- an exposed function is security-positive, while adding any unreviewed
-- function is rejected by the allowlist assertion below.
select pg_temp.hp13_assert(
  not exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public'
      and p.prosecdef
      and has_function_privilege('authenticated',p.oid,'EXECUTE')
      and not has_function_privilege('anon',p.oid,'EXECUTE')
      -- NET-LAUNCH5E historical production facade; exact signature only.
      -- Its ACL, delegation and runtime tenant denials are asserted below.
      -- Any other overload still fails the original exposure audit.
      and p.oid is distinct from to_regprocedure('public.netlaunch4b_browse_page(uuid,text,text,text,text,text,text,integer,integer)')::oid
      and p.proname not in (
        'p1_acknowledge_operational_alert',
        'p1_operational_alert_audit_read',
        'p1_apply_commercial_review_correction',
        -- RQG1: row-locked, company-admin-only confirmation RPC.
        'rqg1_confirm_review_item',
        'p1_operational_alerts_read',
        'p1_operational_alerts_summary',
        'p1_resolve_operational_alert',
        'nc31_workspace_notification_set_state',
        'nc31_workspace_notification_destination',
        'nc32_platform_notification_set_state',
        'nc32_platform_notification_destination',
        'platform_access_context',
        'sa2_claim_platform_staff_invitation',
        'sa2_create_platform_staff_invitation',
        'sa2_platform_staff_directory',
        'sa2_platform_staff_invitation_queue',
        'sa2_revoke_platform_staff_invitation',
        'sa2_set_platform_staff_roles',
        'sa2_set_platform_staff_status',
        -- SP3 reviewed Platform-only editorial RPCs: knowledge RBAC,
        -- independent approvals, revision checks, no direct tenant data.
        'sp3_save_draft',
        'sp3_decide',
        'sp3_editorial_queue',
        'sp3_editorial_detail',
        -- SP5 audited own-user preferences and licensed-feed projection.
        'sp5_save_feed_preferences',
        'sp5_my_steel_pulse_feed',
        -- DASH-FEED4: strictly authenticated, auth.uid()-scoped profile signals.
        -- Writes are atomic, limited to allowlisted interest tokens, never company ACL.
        'sp8_save_feed_preferences',
        'sp8_my_feed_interests',
        -- SP6 individually scoped explicit read/save actions and owner-only aggregate summary.
        'sp6_set_article_engagement',
        'sp6_my_article_engagement',
        'sp6_platform_retention_summary',
        -- DASH-FEED7: superadmin-only aggregated engagement, no private event rows.
        'dash_feed7_platform_insights',
        -- SP7.1 reviewed owner-only rights readiness read model.
        'sp71_pilot_source_readiness',
        -- PLR2 reviewed owner-only Private Lab read RPCs (singleton active owner).
        'pl1_private_lab_explorer_version',
        'pl1_private_lab_explorer_items',
        -- CRAWL-IT2/3.1: permission-checked source registry and audited lead intake only.
        -- All five pin search_path and explicitly require discovery.read/review/governance_review.
        'crawl_it2_list_sources',
        'crawl_it2_register_source',
        'crawl_it2_review_source',
        'crawl_it3_list_pending_leads',
        'crawl_it3_review_lead',
        -- CRAWL-IT6.1: discovery RBAC gated geo evidence queue and review (no facility mutation).
        'crawl_it61_geo_review_queue',
        'crawl_it61_review_geo_evidence',
        -- CRAWL-IT6.4: reviewed read-only Italy coverage aggregate; explicit discovery.read,
        -- pinned search_path and NO source activation, profile or facility mutation.
        'crawl_it64_geographic_scale_snapshot',
        -- NET-CONNECT1 reviewed, authenticated only: public facades have pinned
        -- empty search_path, no anon execute, no direct table/private execute.
        -- Impl requires an active linked company per auth.uid() and reuses
        -- P4 participant authorization, recipient ownership, rate limits,
        -- anti-blocking controls and immutable inquiry event ledger.
        'netconnect1_submit',
        'netconnect1_decide',
        'netconnect1_list',
        -- NET-CONNECT2B: owner-only aggregated activation/reconciliation insight.
        -- No personal contact fields, claim mutation or direct table grants.
        'netconnect2b_activation_overview',
        -- NET-CONNECT2D: read-only, active-member-scoped counts; no PII or ownership mutation.
        'netconnect2d_company_progress',
        -- NET-CONNECT2E: bounded, active-organization, privacy-preserving recipient readiness.
        'netconnect2e_readiness',
        -- NET-CONNECT2F: own-organization aggregate with approved-claim public-product overlap.
        'netconnect2f_intelligence',
        -- NET-PROFILE1D: vetted evidence only, tenant-gated by Free/Pro access.
        'netprofile1d_profile_evidence',
        -- NET-UX DATA1C: platform-guarded human sector review/queue;
        -- tenant-gated Free/Pro sourced market lookup (no company verification).
        -- NET-UX DATA1B.4: audited, bounded Free/Pro steel ranking over sourced
        -- companies only; URL/domain matching and no candidate promotion.
        'netdata1b4_steel_relevance_page',
        -- DATA1B.5: Platform-only, read-only, bounded 508+ coverage queue.
        'netdata1b5_coverage_queue',
        -- NET-IT IDENTITY2C reviewed: Platform discovery.read-guarded,
        -- bounded and read-only presentation of candidate discovery links.
        -- Pinned empty search_path, anon execute revoked; table private,
        -- no legal identity verification, merging, claim or grant changes.
        'netit_identity2c_review_queue',
        -- NET-GROWTH2C.1: bounded, read-only Platform discovery identity recovery.
        -- Immutable private evidence, no merge or legal verification.
        'netgrowth2c1_identity_recovery_page',
        -- TRADER1D.2: reviewed singleton-owner-only bridge; private data never
        -- granted to browser roles, append-only decisions, no publish action.
        'trader1d2_superadmin_queue',
        'trader1d2_record_decision',
        -- TRADER1D.3B.2: bounded active-owner-only HTTP metadata health.
        -- No company content, tenant data, approval or public publication.
        'trader1d3b2_owner_health',
        'netdata1c_review_market',
        'netdata1c_market_review_queue',
        'netdata1c_market_discovery_page',
        -- NET-UX COMPACT4: read only sourced published/suggested geography, active organization guard.
        'netcompact4_geo_overlay',
        -- NET-UX COMPACT6C reviewed, user-self-scoped, UTC-day atomic AI cost meter.
        -- 5/user/day + 60/project/day; zero prompts/audio; no tenant/profile reads.
        -- Pinned empty search_path, anon revoked, tables private and no browser CRUD grants.
        'netux6c_claim_ai_budget',
        -- SCHOOL-UNIFY6B reviewed: auth.uid-scoped UTC-day atomic AI cost meter.
        -- 3/user/day and 30/project/day; no prompts, audio or tenant data.
        -- Empty pinned search_path, anon revoke, RLS on private counter tables.
        'school6b_claim_ai_budget',
        -- EUROPE1C security reviewed: read-only, pinned empty search_path,
        -- explicit auth.uid() and Free/Pro organization entitlement guards.
        -- Only published company + published facility rows; canonical NUTS
        -- or exact published region; no private memory, PII, candidate data,
        -- verification writes, claim changes or browser table grants.
        'net_europe1c_region_search',
        'net_europe1c_region_coverage',
        -- NET-MAP-DRILL1 read-only, authenticated Free/Pro guard;
        -- non-EU regions are not direct browser-accessible tables.
        'net_europe2_region_search',
        'net_europe2_region_coverage',
        -- NET-PROFILE-PROD1: reviewed read-only profile links to official producer
        -- product pages. Workspace active/entitled, published canonical producer,
        -- exact first-party HTTPS domain and processed source SHA required;
        -- bounded max four URLs, no candidate evidence or private technical claims.
        'netprofile_prod1_official_pages',
        -- NET-UX-MAP1: reviewed read-only aggregate country ticker facade.
        -- SECURITY DEFINER required to call private ACL-revoked implementation;
        -- internal guard requires active member (Free) or valid org entitlement
        -- (Pro). Empty pinned search_path, anonymous EXECUTE revoked; no PII,
        -- private research leads, raw company contacts or mutation side effects.
        'netux_map1_country_stats',
        -- NET-UX-FILTERS3: read-only canonical country browse for Free/Pro,
        -- with the same active-member/entitlement checks as the ticker.
        -- Public facade is authenticated-only and private impl inaccessible.
        'netux_filters3_country_page',
        -- NET-PIPELINE1B.2: platform discovery.read-guarded bounded dry-run;
        -- no candidate PII exposed to anonymous callers.
        'net_pipeline1b2_preview_batch',
        -- NET-PIPELINE1B.2: guarded platform-only one-candidate publication;
        -- feature flag defaults OFF, source/domain validation, audit ledger.
        'net_pipeline1b2_publish_one',
        -- NET-PRODUCERS B3.C2 reviewed: own verified producer admin only,
        -- claim approved + independent proof, bounded immutable private
        -- upload reservations, no B2 licence issue or AI-visible output.
        -- Only public facade callable; private implementation stays denied.
        'netproducers1_b3c2_catalog_submission',
        -- COMM-CYCLE1 reviewed: the only write path for commercial deal
        -- actions. Requires auth.uid + active member with write role of the
        -- given organization, record of that same organization (row locked),
        -- office profile via private.office_write_denied and an allowed
        -- status transition; appends to comm_deal_events (no browser writes).
        -- Empty pinned search_path, anon revoked; no PII, prices or email text returned.
        'comm_cycle1_apply',
        -- COMM-CYCLE2.A reviewed: prepares a draft/revision only from a same-org
        -- row-locked RFQ, with auth.uid, active writer membership and Ufficio
        -- commerciale guard; atomically copies request lines without prices
        -- and appends exact new-offer state to comm_deal_events. Fixed empty
        -- search_path; no anonymous execute, cross-tenant lookup or raw email.
        'comm_cycle2a_prepare_offer',
        -- COMM-CYCLE2.B reviewed: authenticated member with active write role,
        -- commercial office gate, row-locked same-org latest draft, bounded
        -- customer line IDs and numeric rates, optimistic version, exact row
        -- coverage and append-only offer_edited audit. Empty search_path,
        -- anonymous execute revoked, no supplier/target price access.
        'comm_cycle2b_save_offer',
        'comm_cycle2d_log',
        -- NET-VAT1 reviewed (founder: P.IVA public on the Network profile):
        -- read-only, auth.uid() required, one published non-archived company
        -- by id; returns only the company's own vat_id, its provenance kind
        -- and a VIES boolean. No candidate data, URLs, PII or writes.
        -- Empty pinned search_path, anonymous EXECUTE revoked.
        'net_vat1_public_company_vat',
        -- NET-RESEARCH1 reviewed: read-only, auth.uid() required, one published
        -- non-archived company by id; returns only the researched company
        -- profile (labels, bands, official-site source URLs). Pilot rows only
        -- for private.is_platform_superadmin(). No quotes, PII or writes.
        'net_research1_company_profile',
        -- EXPERT1 reviewed: authenticated price-request RPCs only.
        -- Identity is auth.uid() plus active membership or assigned expert.
        -- Request tables stay closed to browser roles; anonymous EXECUTE is revoked.
        -- Empty pinned search_path. The public flag reader is SECURITY INVOKER.
        'expert1_set_module_enabled',
        'expert1_create_request',
        'expert1_list_my_requests',
        'expert1_get_my_request',
        'expert1_add_clarification',
        'expert1_close_request',
        'expert1_staff_queue',
        'expert1_staff_get',
        'expert1_take_request',
        'expert1_assign_request',
        'expert1_staff_message',
        'expert1_save_draft',
        'expert1_send_response',
        'expert1_search_published_companies',
        'expert1_list_experts',
        'expert1_my_notifications',
        'expert1_open_notification'
      )
  ),
  'no unreviewed authenticated SECURITY DEFINER function may be exposed'
);

-- NET-LAUNCH5E: only the exact existing production facade is a candidate for
-- explicit review. Never grant direct execution of the private implementation.
select pg_temp.hp13_assert(
  exists (
    select 1 from pg_proc p
    where p.oid=to_regprocedure('public.netlaunch4b_browse_page(uuid,text,text,text,text,text,text,integer,integer)')
      and p.prosecdef and p.provolatile='s'
      and p.proconfig @> array['search_path=""']
      and has_function_privilege('authenticated',p.oid,'EXECUTE')
      and not has_function_privilege('anon',p.oid,'EXECUTE')
      and strpos(pg_get_functiondef(p.oid),'private.netlaunch4b_browse_page_impl(')>0
  ) and exists (
    select 1 from pg_proc p
    where p.oid=to_regprocedure('private.netlaunch4b_browse_page_impl(uuid,text,text,text,text,text,text,integer,integer)')
      and p.prosecdef and p.provolatile='s'
      and p.proconfig @> array['search_path=""']
      and not has_function_privilege('authenticated',p.oid,'EXECUTE')
      and not has_function_privilege('anon',p.oid,'EXECUTE')
      and strpos(pg_get_functiondef(p.oid),'private.netux11_require_active_company(p_organization_id)')>0
      and strpos(pg_get_functiondef(p.oid),'private.pa1_3_require_network_access(p_organization_id)')>0
  ),
  'NET-LAUNCH5E exact facade and private implementation must retain guarded ACL and fixed search path'
);

-- NET-UX-MAP1 reviewed facade: explicit tenant guard remains in the private
-- implementation, but only the tightly scoped aggregate facade is browser callable.
select pg_temp.hp13_assert(
  exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname='netux_map1_country_stats'
      and p.prosecdef
      and has_function_privilege('authenticated',p.oid,'EXECUTE')
      and not has_function_privilege('anon',p.oid,'EXECUTE')
      and coalesce(array_to_string(p.proconfig,','),'') like '%search_path=""%'
  )
  and exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='private' and p.proname='netux_map1_country_stats_impl'
      and p.prosecdef
      and not has_function_privilege('authenticated',p.oid,'EXECUTE')
      and not has_function_privilege('anon',p.oid,'EXECUTE')
  ),
  'NET-UX-MAP1 country statistics facade must be pinned, guarded, and deny private direct execute'
);



-- NET-UX-FILTERS3: the new Free/Pro country-reader must preserve the tenant
-- gate and never become accessible anonymously or through the private schema.
select pg_temp.hp13_assert(
  exists (
    select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname='netux_filters3_country_page'
      and p.prosecdef
      and has_function_privilege('authenticated',p.oid,'EXECUTE')
      and not has_function_privilege('anon',p.oid,'EXECUTE')
      and coalesce(array_to_string(p.proconfig,','),'') like '%search_path=""%'
  ) and exists (
    select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='private' and p.proname='netux_filters3_country_page_impl'
      and p.prosecdef
      and not has_function_privilege('authenticated',p.oid,'EXECUTE')
      and not has_function_privilege('anon',p.oid,'EXECUTE')
  ),
  'NET-UX-FILTERS3 country page must retain Free/Pro guards and private implementation ACL'
);

select pg_temp.hp13_assert(
  not exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public'
      and p.prosecdef
      and has_function_privilege('authenticated',p.oid,'EXECUTE')
      and not has_function_privilege('anon',p.oid,'EXECUTE')
      and coalesce(array_to_string(p.proconfig,','),'') not like '%search_path=""%'
  ),
  'authenticated SECURITY DEFINER functions must pin an empty search_path'
);

-- NET-UX COMPACT6C: reviewed RPC security and non-exposure of quota tables.
select pg_temp.hp13_assert(
  has_function_privilege('authenticated','public.netux6c_claim_ai_budget()','EXECUTE')
  and not has_function_privilege('anon','public.netux6c_claim_ai_budget()','EXECUTE'),
  'NETUX6C must restrict budget RPC to authenticated only'
);
select pg_temp.hp13_assert(
  (select prosecdef from pg_proc where oid='public.netux6c_claim_ai_budget()'::regprocedure)
  and (select coalesce(array_to_string(proconfig,','),'') like '%search_path=""%'
       from pg_proc where oid='public.netux6c_claim_ai_budget()'::regprocedure),
  'NETUX6C privileged RPC needs fixed search path'
);
select pg_temp.hp13_assert(
  (select relrowsecurity from pg_class where oid='private.netux6c_ai_quota_user'::regclass)
  and (select relrowsecurity from pg_class where oid='private.netux6c_ai_quota_global'::regclass)
  and not has_table_privilege('anon','private.netux6c_ai_quota_user','SELECT,INSERT,UPDATE,DELETE')
  and not has_table_privilege('authenticated','private.netux6c_ai_quota_user','SELECT,INSERT,UPDATE,DELETE')
  and not has_table_privilege('anon','private.netux6c_ai_quota_global','SELECT,INSERT,UPDATE,DELETE')
  and not has_table_privilege('authenticated','private.netux6c_ai_quota_global','SELECT,INSERT,UPDATE,DELETE'),
  'NETUX6C quota counters must remain private and RLS-protected'
);
-- Claim five permits and reject the sixth. No external model call or content.
select pg_catalog.set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000060c1',true);
set local role authenticated;
select pg_temp.hp13_assert(public.netux6c_claim_ai_budget(),'NETUX6C claim 1');
select pg_temp.hp13_assert(public.netux6c_claim_ai_budget(),'NETUX6C claim 2');
select pg_temp.hp13_assert(public.netux6c_claim_ai_budget(),'NETUX6C claim 3');
select pg_temp.hp13_assert(public.netux6c_claim_ai_budget(),'NETUX6C claim 4');
select pg_temp.hp13_assert(public.netux6c_claim_ai_budget(),'NETUX6C claim 5');
select pg_temp.hp13_assert(not public.netux6c_claim_ai_budget(),'NETUX6C reject claim 6');
reset role;
select pg_temp.hp13_assert(
  (select used=5 from private.netux6c_ai_quota_user
   where user_id='00000000-0000-0000-0000-0000000060c1')
  and (select used>=5 from private.netux6c_ai_quota_global
   where day_utc=(now() at time zone 'UTC')::date),
  'NETUX6C bounded request accounting'
);
select pg_catalog.set_config('request.jwt.claim.sub','',true);

-- ---------------------------------------------------------------------------
-- 2. Two-tenant BOLA / role fixtures
-- ---------------------------------------------------------------------------

insert into auth.users(id,email,email_confirmed_at) values
 ('00000000-0000-0000-0000-0000000013a1'::uuid,'hp13-a@example.test',now()),
 ('00000000-0000-0000-0000-0000000013b1'::uuid,'hp13-b@example.test',now()),
 ('00000000-0000-0000-0000-0000000013c1'::uuid,'hp13-viewer@example.test',now()),
 ('00000000-0000-0000-0000-0000000013d1'::uuid,'hp13-member@example.test',now())
on conflict (id) do nothing;

insert into public.organizations(id,name,slug,created_by,onboarding_status) values
 ('00000000-0000-0000-0000-0000000013f1'::uuid,'HP13 Tenant A','hp13-tenant-a',
  '00000000-0000-0000-0000-0000000013a1'::uuid,'completed'),
 ('00000000-0000-0000-0000-0000000013f2'::uuid,'HP13 Tenant B','hp13-tenant-b',
  '00000000-0000-0000-0000-0000000013b1'::uuid,'completed');

insert into public.organization_memberships(
 organization_id,user_id,role,business_role,status,is_default
) values
 ('00000000-0000-0000-0000-0000000013f1'::uuid,
  '00000000-0000-0000-0000-0000000013a1'::uuid,
  'admin','sales_director','active',true),
 ('00000000-0000-0000-0000-0000000013f2'::uuid,
  '00000000-0000-0000-0000-0000000013b1'::uuid,
  'admin','sales_director','active',true),
 ('00000000-0000-0000-0000-0000000013f1'::uuid,
  '00000000-0000-0000-0000-0000000013c1'::uuid,
  'viewer','operations','active',true),
 ('00000000-0000-0000-0000-0000000013f1'::uuid,
  '00000000-0000-0000-0000-0000000013d1'::uuid,
  'member','salesperson','active',true);

insert into public.network_companies(
 id,legal_name,country_code,website_url,website_domain,
 publication_status,claimed_status,verification_status
) values (
 '00000000-0000-0000-0000-0000000013d2'::uuid,
 'HP13 Network B','IT',
 'https://hp13-b.example.test','hp13-b.example.test',
 'published','claimed','verified'
);

insert into public.network_company_claims(
 network_company_id,organization_id,requested_by,status,
 request_note,reviewed_by,reviewed_at,review_note
) values (
 '00000000-0000-0000-0000-0000000013d2'::uuid,
 '00000000-0000-0000-0000-0000000013f2'::uuid,
 '00000000-0000-0000-0000-0000000013b1'::uuid,
 'approved','Created by M7 registration bridge',
 '00000000-0000-0000-0000-0000000013b1'::uuid,
 now(),'HP13 isolation fixture'
);

insert into public.organization_network_company_links(
 organization_id,network_company_id,link_status,linked_by,claim_id
)
select
 '00000000-0000-0000-0000-0000000013f2'::uuid,
 '00000000-0000-0000-0000-0000000013d2'::uuid,
 'active',
 '00000000-0000-0000-0000-0000000013b1'::uuid,
 c.id
from public.network_company_claims c
where c.network_company_id='00000000-0000-0000-0000-0000000013d2'::uuid
  and c.organization_id='00000000-0000-0000-0000-0000000013f2'::uuid;

-- Registration preparation is actor-scoped by trigger.
select set_config(
  'request.jwt.claim.sub',
  '00000000-0000-0000-0000-0000000013b1',
  true
);
select set_config('request.jwt.claim.role','authenticated',true);

insert into public.company_registration_applications(
 id,legal_name,country_code,primary_company_type,contact_name,short_description
) values (
 '00000000-0000-0000-0000-0000000013e2'::uuid,
 'HP13 Registration B','IT','producer','HP13 B','tenant B registration'
);

-- ---------------------------------------------------------------------------
-- 3. Positive controls: B can access B
-- ---------------------------------------------------------------------------

set local role authenticated;

select pg_temp.hp13_assert(
  (
    public.hp11_marketplace_readiness(
      '00000000-0000-0000-0000-0000000013f2'::uuid
    )->>'organization_id'
  )::uuid='00000000-0000-0000-0000-0000000013f2'::uuid,
  'Tenant B must read its own Marketplace readiness'
);

select pg_temp.hp13_assert(
  public.p3_7_managed_profile_state(
    '00000000-0000-0000-0000-0000000013d2'::uuid
  )->'company'->>'legal_name'='HP13 Network B',
  'Tenant B admin must manage its own linked Network profile'
);

select pg_temp.hp13_assert(
  public.hp12_registration_recovery_state(
    '00000000-0000-0000-0000-0000000013e2'::uuid
  )->'application'->>'legal_name'='HP13 Registration B',
  'Applicant B must read its own registration recovery state'
);

-- NET-LAUNCH5E: B is linked to its own published company, but no PRO grant
-- was seeded. Positive Free read and negative PRO read must use actual RPCs.
select pg_temp.hp13_assert(
  (public.netlaunch4b_browse_page(
    '00000000-0000-0000-0000-0000000013f2'::uuid,'free','published','HP13 Network B'
  )->'items'->0->>'id')='00000000-0000-0000-0000-0000000013d2',
  'NET-LAUNCH5E active linked B must read its own Free browse'
);
select pg_temp.hp13_assert_raises(
  $netlaunch5e$select public.netlaunch4b_browse_page(
    '00000000-0000-0000-0000-0000000013f2'::uuid,'pro','published'
  )$netlaunch5e$,'Network entitlement required'
);

-- ---------------------------------------------------------------------------
-- 4. Cross-tenant attempts: A must never access B
-- ---------------------------------------------------------------------------

select set_config(
  'request.jwt.claim.sub',
  '00000000-0000-0000-0000-0000000013a1',
  true
);

-- Authenticated A cannot borrow B's active link or entitlement.
select pg_temp.hp13_assert_raises(
  $netlaunch5e$select public.netlaunch4b_browse_page(
    '00000000-0000-0000-0000-0000000013f2'::uuid,'free','published'
  )$netlaunch5e$,'No active authorized company for Network Free'
);
select pg_temp.hp13_assert_raises(
  $netlaunch5e$select public.netlaunch4b_browse_page(
    '00000000-0000-0000-0000-0000000013f2'::uuid,'pro','published'
  )$netlaunch5e$,'active organization membership required'
);
select pg_temp.hp13_assert_raises(
  $netlaunch5e$select public.netlaunch4b_browse_page(
    '00000000-0000-0000-0000-0000000013f1'::uuid,'free','published'
  )$netlaunch5e$,'No active authorized company for Network Free'
);

select pg_temp.hp13_assert_raises(
  'select public.p1_normalized_commercial_explorer(''00000000-0000-0000-0000-0000000013f2''::uuid)',
  'organization access denied'
);

select pg_temp.hp13_assert_raises(
  $$select public.hp7_company_setup_state(
      '00000000-0000-0000-0000-0000000013f2'::uuid
    )$$,
  'active organization membership required'
);

select pg_temp.hp13_assert_raises(
  $$select public.hp11_marketplace_readiness(
      '00000000-0000-0000-0000-0000000013f2'::uuid
    )$$,
  'active organization membership required'
);

select pg_temp.hp13_assert_raises(
  $$select public.p5_1_my_requests(
      '00000000-0000-0000-0000-0000000013f2'::uuid
    )$$,
  'active organization membership required'
);

select pg_temp.hp13_assert_raises(
  $$select public.hp5_company_claim_experience(
      '00000000-0000-0000-0000-0000000013d2'::uuid,
      '00000000-0000-0000-0000-0000000013f2'::uuid
    )$$,
  'active organization admin membership required'
);

select pg_temp.hp13_assert_raises(
  $$select public.p3_7_managed_profile_state(
      '00000000-0000-0000-0000-0000000013d2'::uuid
    )$$,
  'managed Network company access required'
);

select pg_temp.hp13_assert_raises(
  $$select public.hp8_team_state(
      '00000000-0000-0000-0000-0000000013f2'::uuid
    )$$,
  'organization admin role required'
);

-- Applicant-scoped recovery fails closed with a null application rather than
-- disclosing another applicant's record.
select pg_temp.hp13_assert(
  public.hp12_registration_recovery_state(
    '00000000-0000-0000-0000-0000000013e2'::uuid
  )->'application'='null'::jsonb,
  'Tenant A must not see Tenant B registration application'
);

-- ---------------------------------------------------------------------------
-- 5. Platform RBAC / privilege escalation
-- ---------------------------------------------------------------------------

select pg_temp.hp13_assert_raises(
  $$select public.p0a_admin_registration_queue(null)$$,
  'Platform permission required'
);

select pg_temp.hp13_assert_raises(
  $$select * from public.sa2_platform_staff_directory()$$,
  'Platform permission required'
);

select pg_temp.hp13_assert_raises(
  $$select public.sa2_set_platform_staff_roles(
      '00000000-0000-0000-0000-0000000013a1'::uuid,
      array['platform_auditor'],
      'HP13 attempted self escalation'
    )$$,
  'Platform permission required'
);

-- NET-CONNECT2E: never accept a forged organization or anonymous sender.
select pg_temp.hp13_assert_raises(
  'select public.netconnect2e_readiness(''00000000-0000-0000-0000-0000000013f2''::uuid,array[]::uuid[])',
  'No active authorized company for Network Free'
);

-- NET-CONNECT2F: a caller cannot substitute another company organization ID.
select pg_temp.hp13_assert_raises(
  'select public.netconnect2f_intelligence(''00000000-0000-0000-0000-0000000013f2''::uuid,array[]::uuid[])',
  'No active authorized company for Network Free'
);

-- NET-CONNECT2D: tenant A cannot query tenant B's company progress.
select pg_temp.hp13_assert_raises(
  'select public.netconnect2d_company_progress(''00000000-0000-0000-0000-0000000013f2''::uuid)',
  'Active organization membership required'
);

-- DASH-FEED7: an ordinary company admin cannot read platform-level usage.
select pg_temp.hp13_assert_raises(
  'select public.dash_feed7_platform_insights(7)',
  'platform superadmin required'
);

-- Browser roles cannot bypass governed RPCs by querying raw internals.
select pg_temp.hp13_assert_raises(
  $$select count(*) from public.marketplace_requests$$,
  'permission denied'
);

select pg_temp.hp13_assert_raises(
  $$select count(*) from public.platform_staff$$,
  'permission denied'
);

-- RLS hides B's memberships from A.
select pg_temp.hp13_assert(
  (
    select count(*)
    from public.organization_memberships
    where organization_id='00000000-0000-0000-0000-0000000013f2'::uuid
  )=0,
  'Tenant A must not read Tenant B memberships'
);

-- DASH-FEED7 remains inaccessible to ordinary tenant members.
-- Viewer keeps allowed reads but cannot obtain write authority.
select set_config(
  'request.jwt.claim.sub',
  '00000000-0000-0000-0000-0000000013c1',
  true
);

select pg_temp.hp13_assert(
  public.hp11_marketplace_readiness(
    '00000000-0000-0000-0000-0000000013f1'::uuid
  )->>'membership_role'='viewer',
  'viewer must retain allowed tenant read access'
);

select pg_temp.hp13_assert_raises(
  $$select public.p5_1_create_request(
      '00000000-0000-0000-0000-0000000013f1'::uuid,
      'HP13 forbidden viewer write',
      'network'
    )$$,
  'active organization admin/member membership required'
);

-- RQG1: role boundary is SQL-level, not just URL redirects.
select pg_temp.hp13_assert(
  not has_function_privilege('anon','public.rqg1_confirm_review_item(bigint)','EXECUTE'),
  'RQG1 confirmation must reject anonymous callers'
);
select pg_temp.hp13_assert(
  not has_table_privilege('authenticated','public.commercial_review_queue','UPDATE'),
  'RQG1 must preserve no direct review table UPDATE for authenticated'
);
select pg_temp.hp13_assert(
  exists (
    select 1 from pg_policies
    where schemaname='public'
      and tablename='commercial_review_queue'
      and policyname='commercial_review_queue_organization_select'
      and qual like '%role = ''admin''%'
  ),
  'RQG1 review SELECT RLS must require admin role'
);
select pg_temp.hp13_assert_raises(
  'select public.p1_normalization_coverage(''00000000-0000-0000-0000-0000000013f1''::uuid)',
  'company review administrator required'
);
select pg_temp.hp13_assert_raises(
  'select public.rqg1_confirm_review_item(999999)',
  'company review administrator required'
);

-- Members can still write commercial RFQs but cannot read/decide technical QA.
select set_config(
  'request.jwt.claim.sub',
  '00000000-0000-0000-0000-0000000013d1',
  true
);
select pg_temp.hp13_assert_raises(
  'select public.p1_normalization_coverage(''00000000-0000-0000-0000-0000000013f1''::uuid)',
  'company review administrator required'
);
select pg_temp.hp13_assert_raises(
  'select public.rqg1_confirm_review_item(999999)',
  'company review administrator required'
);
-- Active company A admin keeps own technical review, but never another tenant.
select set_config(
  'request.jwt.claim.sub',
  '00000000-0000-0000-0000-0000000013a1',
  true
);
select public.rqg1_require_review_admin('00000000-0000-0000-0000-0000000013f1'::uuid);
select pg_temp.hp13_assert_raises(
  'select public.rqg1_require_review_admin(''00000000-0000-0000-0000-0000000013f2''::uuid)',
  'company review administrator required'
);

-- ---------------------------------------------------------------------------
-- 6. Public Scuola boundary
-- ---------------------------------------------------------------------------

reset role;
set local role anon;

select pg_temp.hp13_assert_raises(
  $netlaunch5e$select public.netlaunch4b_browse_page(
    '00000000-0000-0000-0000-0000000013f2'::uuid,'free','published'
  )$netlaunch5e$,'permission denied'
);

select pg_temp.hp13_assert(
  not has_function_privilege('anon','public.dash_feed7_platform_insights(integer)','EXECUTE'),
  'DASH-FEED7 must never grant anonymous access'
);

select pg_temp.hp13_assert(
  has_function_privilege(
    'anon',
    'public.k2_public_knowledge_standards(text,integer,integer)',
    'EXECUTE'
  ),
  'public knowledge list RPC is intentionally anonymous'
);

select count(*) from public.k2_public_knowledge_standards(null,1,0);

select pg_temp.hp13_assert_raises(
  $$select count(*) from public.steel_knowledge_standard_pages$$,
  'permission denied'
);

reset role;

rollback;
