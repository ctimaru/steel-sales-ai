-- B5.A: one governed legal-name change per maintenance transaction.
-- No scheduled writer, public API, automatic activation, or new identity.
-- The existing management event and assertion are the before/after ledger;
-- this private relation binds them to the exact assessment and authorization.
CREATE TABLE private.company_identity_b5a_transitions (
 event_id uuid PRIMARY KEY REFERENCES public.network_profile_management_events(id) ON DELETE RESTRICT,
 assessment_id uuid NOT NULL REFERENCES private.company_identity_b4_assessments(id) ON DELETE RESTRICT,
 correction_id uuid NOT NULL REFERENCES private.company_identity_owner_corrections(id) ON DELETE RESTRICT,
 request_key uuid NOT NULL UNIQUE,
 action text NOT NULL CHECK(action IN ('apply','restore')),
 restores_event_id uuid UNIQUE REFERENCES private.company_identity_b5a_transitions(event_id) ON DELETE RESTRICT,
 actor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 plan_hash text NOT NULL CHECK(plan_hash ~ '^[a-f0-9]{64}$'),
 before_hash text NOT NULL CHECK(before_hash ~ '^[a-f0-9]{64}$'),
 after_hash text NOT NULL CHECK(after_hash ~ '^[a-f0-9]{64}$'),
 operator_note text NOT NULL CHECK(char_length(operator_note) BETWEEN 20 AND 400 AND operator_note !~ '[[:cntrl:]]'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK((action='apply' AND restores_event_id IS NULL) OR (action='restore' AND restores_event_id IS NOT NULL)),
 CHECK(before_hash<>after_hash)
);
CREATE UNIQUE INDEX company_identity_b5a_one_apply_idx
 ON private.company_identity_b5a_transitions(correction_id) WHERE action='apply';
CREATE INDEX company_identity_b5a_assessment_idx ON private.company_identity_b5a_transitions(assessment_id);
CREATE INDEX company_identity_b5a_correction_idx ON private.company_identity_b5a_transitions(correction_id);
CREATE INDEX company_identity_b5a_actor_idx ON private.company_identity_b5a_transitions(actor_user_id) WHERE actor_user_id IS NOT NULL;
ALTER TABLE private.company_identity_b5a_transitions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.company_identity_b5a_transitions FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER company_identity_b5a_immutable BEFORE UPDATE OR DELETE
 ON private.company_identity_b5a_transitions FOR EACH ROW
 EXECUTE FUNCTION private.company_ux2c1_decision_immutable_guard();

CREATE FUNCTION private.company_identity_b5a_hash(p_value jsonb)
RETURNS text LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path=''
AS $fn$
 SELECT encode(sha256(convert_to(p_value::text,'UTF8')),'hex');
$fn$;

-- Maintenance caller must be trusted and bind the actual verified owner
-- JWT context. Database checks are additional to the external OPS1 boundary.
-- SQL context alone is not a verified signature; no API role can invoke this.
CREATE FUNCTION private.company_identity_b5a_operator()
RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' SET lock_timeout='1000ms'
AS $fn$
DECLARE v_actor uuid:=(select auth.uid()); v_session text:=(select auth.jwt())->>'session_id';
BEGIN
 IF v_actor IS NULL OR v_session IS NULL OR v_session !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    OR NOT private.is_platform_superadmin()
    OR NOT private.has_platform_permission('platform.settings.manage')
 THEN RAISE EXCEPTION 'verified Platform owner approval required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM public.platform_user_roles p
 JOIN auth.users u ON u.id=p.user_id
 JOIN auth.sessions s ON s.user_id=u.id
 WHERE p.user_id=v_actor AND p.role='platform_superadmin' AND p.status='active'
 AND u.email_confirmed_at IS NOT NULL AND u.deleted_at IS NULL AND u.is_anonymous=false
 AND (u.banned_until IS NULL OR u.banned_until<=clock_timestamp())
 AND s.id=v_session::uuid AND (s.not_after IS NULL OR s.not_after>clock_timestamp())
 FOR SHARE OF p,u,s;
 IF NOT FOUND THEN RAISE EXCEPTION 'active Platform owner session required' USING ERRCODE='42501'; END IF;
 RETURN v_actor;
END;
$fn$;

-- Conservative one-item maintenance pilot. NOWAIT prevents waiting behind
-- crawlers and other writers. The table lock serializes collision checks
-- against ALL existing canonical writers, not merely B5. No bulk invocation.
-- Source locks fence new contradictory observations and rights changes until
-- commit. Later scalable release must replace these coarse locks deliberately.
CREATE FUNCTION private.company_identity_b5a_lock()
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' SET lock_timeout='1000ms'
AS $fn$
BEGIN
 LOCK TABLE public.network_companies,private.netconnect2b_canonical_evidence IN SHARE ROW EXCLUSIVE MODE NOWAIT;
 LOCK TABLE private.net_it_auto3_publications,private.net_pipeline1b2_publication_ledger,
  private.net_it_auto2_evidence,private.net_it_auto2_discards,
  public.network_company_discovery_candidates,public.network_company_discovery_runs,
  public.network_netfast3_suppressed_domains IN SHARE MODE NOWAIT;
END;
$fn$;

CREATE FUNCTION private.company_identity_b5a_vat(p_value text)
RETURNS text LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path=''
AS $fn$
 SELECT regexp_replace(upper(btrim(p_value)),'^IT','');
$fn$;

-- Check all canonical rows, including archived ones: never transfer an
-- existing tax identity or guess that a similar name is the same entity.
-- Other writers can still introduce later duplicates: this is an atomic
-- point-in-time fence, not a new global uniqueness constraint on names.
CREATE FUNCTION private.company_identity_b5a_collision(p_company uuid,p_name text)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path=''
AS $fn$
 SELECT coalesce(EXISTS(
  SELECT 1 FROM public.network_companies n JOIN public.network_companies o ON o.id<>n.id
  WHERE n.id=p_company AND (
   (o.country_code=n.country_code AND (
    private.hp4_company_name_key(o.legal_name)=private.hp4_company_name_key(p_name)
    OR private.company_identity_b5a_vat(private.hp4_normalize_identifier(o.vat_id))=
       private.company_identity_b5a_vat(private.hp4_normalize_identifier(n.vat_id))))
   OR (nullif(btrim(n.website_domain),'') IS NOT NULL
       AND private.hp4_normalize_domain(o.website_domain)=private.hp4_normalize_domain(n.website_domain))
  )),true);
$fn$;

-- Current claim epoch for restore, independent of the original proposal
-- actor's current membership. A revoked or replaced claim needs separate
-- case review, never a blind revert. No ownership or public status change.
CREATE FUNCTION private.company_identity_b5a_epoch(p_correction uuid)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' SET lock_timeout='1000ms'
AS $fn$
DECLARE v_application uuid;
BEGIN
 SELECT l.application_id INTO v_application
 FROM private.company_identity_owner_corrections c
 JOIN public.network_company_claims cl ON cl.id=c.claim_id
 JOIN public.organization_network_company_links l ON l.id=c.link_id
 JOIN public.network_companies n ON n.id=c.network_company_id
 WHERE c.id=p_correction AND n.country_code='IT' AND n.claimed_status='claimed'
 AND n.archived_at IS NULL AND n.publication_status IN ('draft','pending_review','published')
 AND cl.organization_id=c.organization_id AND cl.network_company_id=n.id
 AND cl.status='approved' AND cl.proof_status='verified' AND cl.revoked_at IS NULL
 AND l.organization_id=c.organization_id AND l.network_company_id=n.id AND l.link_status='active'
 AND (l.claim_id=cl.id OR (l.claim_id IS NULL AND l.application_id IS NOT NULL))
 FOR SHARE OF cl,l;
 IF NOT FOUND THEN RETURN false; END IF;
 IF v_application IS NOT NULL THEN
  PERFORM 1 FROM public.company_registration_applications a
  JOIN private.company_identity_owner_corrections c ON c.id=p_correction
  WHERE a.id=v_application AND a.application_status='activated'
  AND a.activated_organization_id=c.organization_id AND a.matched_network_company_id=c.network_company_id
  FOR SHARE OF a;
  IF NOT FOUND THEN RETURN false; END IF;
 END IF;
 RETURN true;
END;
$fn$;

CREATE FUNCTION private.company_identity_b5a_plan(p_assessment uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' SET lock_timeout='1000ms'
AS $fn$
DECLARE a private.company_identity_b4_assessments%rowtype;
 c private.company_identity_owner_corrections%rowtype;
 n public.network_companies%rowtype;
 v jsonb; v_vat text; v_packet jsonb;
BEGIN
 SELECT * INTO a FROM private.company_identity_b4_assessments WHERE id=p_assessment;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','unavailable','reason','unknown_assessment'); END IF;
 SELECT * INTO STRICT c FROM private.company_identity_owner_corrections WHERE id=a.correction_id;
 IF c.field_key<>'legal_name' THEN RETURN jsonb_build_object('status','held','reason','field_not_automatic'); END IF;
 IF EXISTS(SELECT 1 FROM private.company_identity_b5a_transitions t WHERE t.correction_id=c.id AND t.action='apply')
 THEN RETURN jsonb_build_object('status','held','reason','already_processed'); END IF;
 SELECT * INTO n FROM public.network_companies WHERE id=c.network_company_id FOR SHARE;
 IF NOT FOUND OR n.country_code<>'IT' OR n.legal_name IS DISTINCT FROM c.previous_value
 THEN RETURN jsonb_build_object('status','held','reason','stale_or_unsupported_company'); END IF;
 v:=private.company_identity_b4_prepare(c.id);
 IF a.snapshot_hash IS DISTINCT FROM v->>'snapshot_hash' OR a.assessment IS DISTINCT FROM v
 THEN RETURN jsonb_build_object('status','held','reason','stale_assessment'); END IF;
 -- Stronger than B4's advisory corroboration: fresh, exact legal name on
 -- BOTH first-party and VIES, no conflicts, validated unchanged VAT.
 IF v->>'status' IS DISTINCT FROM 'corroborated' OR v->>'reliability' IS DISTINCT FROM 'strong'
 OR coalesce((v->'counts'->>'fresh_matches')::integer,0)<2
 OR coalesce((v->'counts'->>'fresh_conflicts')::integer,-1)<>0
 OR coalesce((v->'counts'->>'historical_conflicts')::integer,-1)<>0
 OR coalesce((v->'counts'->>'unusable')::integer,-1)<>0
 THEN RETURN jsonb_build_object('status','held','reason','insufficient_independent_corroboration'); END IF;
 v_vat:=private.company_identity_b5a_vat(n.vat_id);
 IF NOT coalesce(private.net_vat1_it_vat_ok(v_vat),false)
 OR NOT coalesce(private.net_it_legal_name_quality_ok(c.proposed_value),false)
 OR c.proposed_value !~* '[[:space:]](s[.]?[[:space:]]*r[.]?[[:space:]]*l[.]?([[:space:]]*s[.]?)?|s[.]?[[:space:]]*p[.]?[[:space:]]*a[.]?|s[.]?[[:space:]]*n[.]?[[:space:]]*c[.]?|s[.]?[[:space:]]*a[.]?[[:space:]]*s[.]?)[[:space:]]*$'
 THEN RETURN jsonb_build_object('status','held','reason','identity_anchor_invalid'); END IF;

 IF NOT EXISTS(
  SELECT 1 FROM private.net_it_auto3_publications p
  JOIN public.network_company_discovery_candidates dc ON dc.id=p.candidate_id
  JOIN LATERAL jsonb_array_elements(v->'evidence') ve ON true
  JOIN private.net_it_auto2_evidence e ON e.id=(ve->>'evidence_id')::uuid AND e.candidate_id=dc.id
  WHERE p.company_id=n.id AND dc.promoted_company_id=n.id AND dc.country_code='IT'
   AND private.company_identity_b5a_vat(dc.vat_id)=v_vat
   AND private.hp4_normalize_domain(dc.canonical_domain)=private.hp4_normalize_domain(n.website_domain)
   AND ve->>'family'='vies_observation' AND ve->>'relation'='supports' AND ve->'fresh'='true'::jsonb
   AND e.reviewer_version='net-it-vies1-v1'
   AND e.evidence->>'method'='first_party_vat_plus_vies'
   AND private.company_identity_b5a_vat(e.evidence->>'vat_id')=v_vat
   AND private.company_identity_b4_compare('legal_name',e.evidence->>'vies_registered_name',c.proposed_value)='supports'
   AND e.evidence->'rights_not_approved_by_agent'='true'::jsonb
   AND e.evidence->'publication_authorized'='false'::jsonb
   AND EXISTS(SELECT 1 FROM jsonb_array_elements(v->'evidence') fp
     WHERE fp->>'candidate_id'=dc.id::text AND fp->>'family'='first_party_observation'
       AND fp->>'relation'='supports' AND fp->'fresh'='true'::jsonb
       AND fp->>'evidence_id'<>ve->>'evidence_id')
 )
 THEN RETURN jsonb_build_object('status','held','reason','same_tax_identity_not_corroborated'); END IF;
 IF private.company_identity_b5a_collision(n.id,c.proposed_value)
 THEN RETURN jsonb_build_object('status','held','reason','duplicate_identity'); END IF;
 v_packet:=jsonb_build_object('contract','company-identity-b5a-plan-v1','action','apply',
  'status','ready','assessment_id',a.id,'correction_id',c.id,'company_id',n.id,
  'snapshot_hash',a.snapshot_hash,'canonical_hash',private.company_identity_b5a_hash(to_jsonb(n)),
  'field','legal_name','before',n.legal_name,'after',c.proposed_value,
  'legal_identity_verified',false,'publishes',false,'ai_authorizes',false);
 RETURN v_packet||jsonb_build_object('plan_hash',private.company_identity_b5a_hash(v_packet));
END;
$fn$;

CREATE FUNCTION private.company_identity_b5a_restore_plan(p_event uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' SET lock_timeout='1000ms'
AS $fn$
DECLARE t private.company_identity_b5a_transitions%rowtype;
 e public.network_profile_management_events%rowtype;
 n public.network_companies%rowtype; v_packet jsonb; v_old text;
BEGIN
 SELECT * INTO t FROM private.company_identity_b5a_transitions WHERE event_id=p_event AND action='apply';
 IF NOT FOUND THEN RETURN jsonb_build_object('status','unavailable','reason','unknown_application'); END IF;
 IF EXISTS(SELECT 1 FROM private.company_identity_b5a_transitions WHERE restores_event_id=p_event)
 THEN RETURN jsonb_build_object('status','held','reason','already_restored'); END IF;
 SELECT * INTO STRICT e FROM public.network_profile_management_events WHERE id=t.event_id;
 SELECT * INTO n FROM public.network_companies WHERE id=e.network_company_id FOR SHARE;
 IF NOT FOUND OR private.company_identity_b5a_hash(to_jsonb(n)) IS DISTINCT FROM t.after_hash
 OR NOT private.company_identity_b5a_epoch(t.correction_id)
 THEN RETURN jsonb_build_object('status','held','reason','newer_change_or_inactive_epoch'); END IF;
 IF e.field_path<>'legal_name' OR e.entity_id IS DISTINCT FROM n.id
 OR jsonb_typeof(e.before_value) IS DISTINCT FROM 'string'
 OR jsonb_typeof(e.after_value) IS DISTINCT FROM 'string'
 OR (e.after_value#>>'{}') IS DISTINCT FROM n.legal_name
 THEN RETURN jsonb_build_object('status','held','reason','invalid_original_event'); END IF;
 v_old:=e.before_value#>>'{}';
 IF private.company_identity_b5a_collision(n.id,v_old)
 THEN RETURN jsonb_build_object('status','held','reason','duplicate_identity'); END IF;
 v_packet:=jsonb_build_object('contract','company-identity-b5a-plan-v1','action','restore',
  'status','ready','assessment_id',t.assessment_id,'correction_id',t.correction_id,'company_id',n.id,
  'restores_event_id',t.event_id,'canonical_hash',t.after_hash,'field','legal_name',
  'before',n.legal_name,'after',v_old,'legal_identity_verified',false,'publishes',false,'ai_authorizes',false);
 RETURN v_packet||jsonb_build_object('plan_hash',private.company_identity_b5a_hash(v_packet));
END;
$fn$;

-- Single transactional entrypoint. It never accepts a value to write from
-- the caller. Rebuild the exact plan while holding the canonical/source
-- locks. One explicitly approved plan, no retries or background writer.
CREATE FUNCTION private.company_identity_b5a_commit(p_action text,p_target uuid,p_request uuid,p_plan_hash text,p_note text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' SET lock_timeout='1000ms'
AS $fn$
DECLARE v_actor uuid; v_note text:=btrim(p_note); p jsonb;
 t private.company_identity_b5a_transitions%rowtype;
 c private.company_identity_owner_corrections%rowtype;
 n_before public.network_companies%rowtype; n_after public.network_companies%rowtype;
 v_event uuid:=gen_random_uuid(); v_assertion uuid; v_links bigint;
 v_after_hash text; v_restores uuid;
BEGIN
 v_actor:=private.company_identity_b5a_operator();
 IF p_action IS NULL OR p_action NOT IN ('apply','restore') OR p_target IS NULL OR p_request IS NULL
 OR p_plan_hash IS NULL OR p_plan_hash !~ '^[a-f0-9]{64}$' OR v_note IS NULL
 OR char_length(v_note) NOT BETWEEN 20 AND 400 OR v_note ~ '[[:cntrl:]]'
 THEN RAISE EXCEPTION 'explicit exact plan and approval note required' USING ERRCODE='22023'; END IF;
 PERFORM private.company_identity_b5a_lock();
 SELECT * INTO t FROM private.company_identity_b5a_transitions WHERE request_key=p_request;
 IF FOUND THEN
  IF t.actor_user_id IS DISTINCT FROM v_actor OR t.action<>p_action OR t.plan_hash<>p_plan_hash OR t.operator_note<>v_note
   OR (p_action='apply' AND t.assessment_id<>p_target)
   OR (p_action='restore' AND t.restores_event_id<>p_target)
  THEN RAISE EXCEPTION 'idempotency key conflict' USING ERRCODE='22023'; END IF;
  RETURN jsonb_build_object('contract','company-identity-b5a-receipt-v1','status','historical_receipt',
    'event_id',t.event_id,'action',t.action,'replayed',true,'current_value_confirmed',false);
 END IF;
 p:=CASE p_action WHEN 'apply' THEN private.company_identity_b5a_plan(p_target)
     ELSE private.company_identity_b5a_restore_plan(p_target) END;
 IF p->>'status' IS DISTINCT FROM 'ready' OR p->>'plan_hash' IS DISTINCT FROM p_plan_hash
 THEN RAISE EXCEPTION 'plan stale, blocked or no longer eligible' USING ERRCODE='40001'; END IF;
 SELECT * INTO STRICT c FROM private.company_identity_owner_corrections WHERE id=(p->>'correction_id')::uuid;
 SELECT * INTO STRICT n_before FROM public.network_companies WHERE id=(p->>'company_id')::uuid FOR UPDATE;
 IF private.company_identity_b5a_hash(to_jsonb(n_before)) IS DISTINCT FROM p->>'canonical_hash'
 THEN RAISE EXCEPTION 'canonical snapshot changed' USING ERRCODE='40001'; END IF;
 SELECT count(*) INTO v_links FROM private.netconnect2b_canonical_evidence WHERE canonical_company_id=n_before.id;
 UPDATE public.network_companies SET legal_name=p->>'after'
 WHERE id=n_before.id AND legal_name IS NOT DISTINCT FROM p->>'before'
 RETURNING * INTO n_after;
 IF NOT FOUND OR n_after.legal_name IS DISTINCT FROM p->>'after'
 OR (to_jsonb(n_before)-ARRAY['legal_name','normalized_legal_name','updated_at'])
      IS DISTINCT FROM (to_jsonb(n_after)-ARRAY['legal_name','normalized_legal_name','updated_at'])
 OR (SELECT count(*) FROM private.netconnect2b_canonical_evidence WHERE canonical_company_id=n_before.id)<>v_links
 THEN RAISE EXCEPTION 'unexpected canonical or derived link mutation' USING ERRCODE='40001'; END IF;
 v_after_hash:=private.company_identity_b5a_hash(to_jsonb(n_after));
 IF p_action='restore' THEN v_restores:=p_target; END IF;
 -- Keep provenance and before/after in the existing append-only records.
 -- No actor ID or private note exposed through existing profile assertions;
 -- actual operator is retained in the private transition (erasure-aware FK).
 INSERT INTO public.network_data_assertions(entity_type,entity_id,field_path,asserted_value,
   source_type,source_reference,ownership_type,asserted_by,confidence,review_state)
 VALUES('company',n_before.id,'legal_name',to_jsonb(n_after.legal_name),'system_derived',
   'company-identity-b5a-event:'||v_event::text,'platform_curated',NULL,NULL,'accepted')
 RETURNING id INTO v_assertion;
 INSERT INTO public.network_profile_management_events(id,network_company_id,organization_id,
   actor_user_id,operation,entity_type,entity_id,field_path,before_value,after_value,source_assertion_id)
 VALUES(v_event,n_before.id,c.organization_id,NULL,'update_overview','company',n_before.id,
   'legal_name',to_jsonb(n_before.legal_name),to_jsonb(n_after.legal_name),v_assertion);
 INSERT INTO private.company_identity_b5a_transitions(event_id,assessment_id,correction_id,request_key,
   action,restores_event_id,actor_user_id,plan_hash,before_hash,after_hash,operator_note)
 VALUES(v_event,(p->>'assessment_id')::uuid,c.id,p_request,p_action,v_restores,v_actor,p_plan_hash,
   p->>'canonical_hash',v_after_hash,v_note);
 RETURN jsonb_build_object('contract','company-identity-b5a-receipt-v1','status','committed',
   'event_id',v_event,'action',p_action,'replayed',false,'publishes',false,
   'legal_identity_verified',false,'ai_authorizes',false);
END;
$fn$;

REVOKE ALL ON FUNCTION private.company_identity_b5a_hash(jsonb),private.company_identity_b5a_operator(),
 private.company_identity_b5a_lock(),private.company_identity_b5a_vat(text),
 private.company_identity_b5a_collision(uuid,text),private.company_identity_b5a_epoch(uuid),
 private.company_identity_b5a_plan(uuid),private.company_identity_b5a_restore_plan(uuid),
 private.company_identity_b5a_commit(text,uuid,uuid,text,text)
 FROM PUBLIC,anon,authenticated,service_role;
COMMENT ON TABLE private.company_identity_b5a_transitions IS
 'One-item maintenance pilot, exact B4 assessment and verified Platform operator bound to existing immutable management event. No scheduler or automatic authorization.';
