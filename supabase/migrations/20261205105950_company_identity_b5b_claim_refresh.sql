-- B5.B: exact approved claim refresh, not a discovery/publication receipt.
-- An owner can request verification; only an explicitly approved maintenance
-- dispatch may use the protected source readers. No scheduled/live caller.
CREATE TABLE private.company_identity_b5b_refresh_requests (
 id uuid PRIMARY KEY,
 correction_id uuid NOT NULL REFERENCES private.company_identity_owner_corrections(id) ON DELETE RESTRICT,
 owner_event_id uuid NOT NULL REFERENCES private.company_identity_owner_decisions(id) ON DELETE RESTRICT,
 snapshot_hash text NOT NULL CHECK(snapshot_hash ~ '^[a-f0-9]{64}$'),
 actor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(correction_id,owner_event_id,snapshot_hash)
);
CREATE TABLE private.company_identity_b5b_refresh_dispatches (
 request_id uuid PRIMARY KEY REFERENCES private.company_identity_b5b_refresh_requests(id) ON DELETE RESTRICT,
 actor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 approval_note text NOT NULL CHECK(char_length(approval_note) BETWEEN 20 AND 400 AND approval_note !~ '[[:cntrl:]]'),
 dispatched_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE private.company_identity_b5b_refresh_results (
 request_id uuid PRIMARY KEY REFERENCES private.company_identity_b5b_refresh_dispatches(request_id) ON DELETE RESTRICT,
 outcome text NOT NULL CHECK(outcome IN ('corroborated','discordant','insufficient','blocked','stale')),
 reason text NOT NULL CHECK(reason IN ('exact_name_and_vat','name_differs','vat_differs','missing_name','missing_vat','site_unavailable','vies_unavailable','not_in_vies','reuse_restricted','snapshot_changed','reader_unavailable')),
 source_url text CHECK(char_length(source_url)<=500),
 page_hash text CHECK(page_hash ~ '^[a-f0-9]{64}$'),
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE private.company_identity_b5b_refresh_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.company_identity_b5b_refresh_dispatches ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.company_identity_b5b_refresh_results ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.company_identity_b5b_refresh_requests,private.company_identity_b5b_refresh_dispatches,
 private.company_identity_b5b_refresh_results FROM PUBLIC,anon,authenticated,service_role;
CREATE INDEX company_identity_b5b_request_actor ON private.company_identity_b5b_refresh_requests(actor_user_id);
CREATE INDEX company_identity_b5b_dispatch_actor ON private.company_identity_b5b_refresh_dispatches(actor_user_id);
CREATE INDEX company_identity_b5b_request_correction ON private.company_identity_b5b_refresh_requests(correction_id,requested_at DESC,id);
CREATE INDEX company_identity_b5b_dispatch_time ON private.company_identity_b5b_refresh_dispatches(dispatched_at);
CREATE TRIGGER company_identity_b5b_request_immutable BEFORE UPDATE OR DELETE ON private.company_identity_b5b_refresh_requests
 FOR EACH ROW EXECUTE FUNCTION private.company_ux2c1_decision_immutable_guard();
CREATE TRIGGER company_identity_b5b_dispatch_immutable BEFORE UPDATE OR DELETE ON private.company_identity_b5b_refresh_dispatches
 FOR EACH ROW EXECUTE FUNCTION private.company_ux2c1_decision_immutable_guard();
CREATE TRIGGER company_identity_b5b_result_immutable BEFORE UPDATE OR DELETE ON private.company_identity_b5b_refresh_results
 FOR EACH ROW EXECUTE FUNCTION private.company_identity_b4_immutable();

-- Context uses current company and exact verified claim epoch. It does NOT
-- infer a candidate from a name/domain and never fabricates AUTO2/3 evidence.
CREATE FUNCTION private.company_identity_b5b_context(p_correction uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' SET lock_timeout='1000ms'
AS $fn$
DECLARE c private.company_identity_owner_corrections%rowtype;
 n public.network_companies%rowtype; d private.company_identity_owner_decisions%rowtype; v_vat text; v jsonb;
BEGIN
 SELECT * INTO c FROM private.company_identity_owner_corrections WHERE id=p_correction;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','held','reason','unknown_correction'); END IF;
 SELECT * INTO n FROM public.network_companies WHERE id=c.network_company_id FOR SHARE;
 IF NOT FOUND OR NOT private.company_identity_b5a_epoch(c.id)
 THEN RETURN jsonb_build_object('status','held','reason','inactive_claim'); END IF;
 IF c.field_key<>'legal_name' THEN RETURN jsonb_build_object('status','held','reason','field_not_supported'); END IF;
 IF EXISTS(SELECT 1 FROM private.company_identity_b5a_transitions t WHERE t.correction_id=c.id AND t.action='apply')
 THEN RETURN jsonb_build_object('status','held','reason','already_processed'); END IF;
 PERFORM 1 FROM public.organization_memberships m JOIN auth.users u ON u.id=m.user_id
 WHERE m.organization_id=c.organization_id AND m.user_id=c.actor_user_id
 AND m.role='admin' AND m.status='active' AND u.email_confirmed_at IS NOT NULL AND u.deleted_at IS NULL
 AND u.is_anonymous=false AND (u.banned_until IS NULL OR u.banned_until<=clock_timestamp())
 FOR SHARE OF m,u;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','held','reason','inactive_claim'); END IF;
 SELECT * INTO d FROM private.company_identity_owner_decisions WHERE correction_id=c.id ORDER BY event_no DESC LIMIT 1;
 IF NOT FOUND OR d.event_kind NOT IN ('submitted','owner_supported') OR c.previous_value IS DISTINCT FROM n.legal_name
 THEN RETURN jsonb_build_object('status','held','reason','stale_correction'); END IF;
 v_vat:=private.company_identity_b5a_vat(n.vat_id);
 IF NOT coalesce(private.net_vat1_it_vat_ok(v_vat),false)
 THEN RETURN jsonb_build_object('status','held','reason','missing_valid_vat'); END IF;
 IF n.website_url IS NULL OR char_length(n.website_url)>500
 OR n.website_url !~ '^https://[A-Za-z0-9.-]+(/[A-Za-z0-9._~/%+-]*)?$'
 OR nullif(btrim(n.website_domain),'') IS NULL
 OR private.hp4_normalize_domain(split_part(n.website_url,'/',3)) IS DISTINCT FROM private.hp4_normalize_domain(n.website_domain)
 THEN RETURN jsonb_build_object('status','held','reason','missing_https_site'); END IF;
 IF EXISTS(SELECT 1 FROM public.network_netfast3_suppressed_domains s
 WHERE private.hp4_normalize_domain(s.domain)=private.hp4_normalize_domain(n.website_domain))
 THEN RETURN jsonb_build_object('status','held','reason','source_restricted'); END IF;
 IF private.company_identity_b5a_collision(n.id,c.proposed_value)
 THEN RETURN jsonb_build_object('status','held','reason','duplicate_identity'); END IF;
 IF NOT coalesce(private.net_it_legal_name_quality_ok(c.proposed_value),false)
 OR c.proposed_value !~* '[[:space:]](s[.]?[[:space:]]*r[.]?[[:space:]]*l[.]?([[:space:]]*s[.]?)?|s[.]?[[:space:]]*p[.]?[[:space:]]*a[.]?|s[.]?[[:space:]]*n[.]?[[:space:]]*c[.]?|s[.]?[[:space:]]*a[.]?[[:space:]]*s[.]?)[[:space:]]*$'
 THEN RETURN jsonb_build_object('status','held','reason','invalid_legal_name'); END IF;
 v:=jsonb_build_object('contract','company-identity-b5b-context-v1','status','ready',
  'correction_id',c.id,'owner_event_id',d.id,'company_id',n.id,
  'canonical_hash',private.company_identity_b5a_hash(to_jsonb(n)),
  'proposed_name',c.proposed_value,'vat',v_vat,'website_url',n.website_url,
  'domain',private.hp4_normalize_domain(n.website_domain));
 RETURN v||jsonb_build_object('snapshot_hash',private.company_identity_b5a_hash(v));
END;
$fn$;

CREATE FUNCTION private.company_identity_b5b_request_impl(p_org uuid,p_company uuid,p_correction uuid,p_request uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' SET lock_timeout='1000ms'
AS $fn$
DECLARE a record; v jsonb; r private.company_identity_b5b_refresh_requests%rowtype; v_id uuid;
BEGIN
 SELECT * INTO a FROM private.company_identity_b23_authorize(p_org,p_company,true);
 IF p_request IS NULL OR p_correction IS NULL THEN RAISE EXCEPTION 'exact correction and request required' USING ERRCODE='22023'; END IF;
 PERFORM 1 FROM private.company_identity_owner_corrections c WHERE c.id=p_correction
 AND c.organization_id=p_org AND c.network_company_id=p_company
 AND c.claim_id=a.approved_claim_id AND c.link_id=a.active_link_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'correction unavailable in owner scope' USING ERRCODE='42501'; END IF;
 SELECT * INTO r FROM private.company_identity_b5b_refresh_requests WHERE id=p_request;
 IF FOUND THEN
  IF r.correction_id<>p_correction OR r.actor_user_id IS DISTINCT FROM a.actor_id
  THEN RAISE EXCEPTION 'request key conflict' USING ERRCODE='22023'; END IF;
  RETURN jsonb_build_object('contract','company-identity-b5b-request-v1','status','historical_receipt','request_id',r.id,'replayed',true);
 END IF;
 v:=private.company_identity_b5b_context(p_correction);
 IF v->>'status' IS DISTINCT FROM 'ready'
 THEN RETURN jsonb_build_object('contract','company-identity-b5b-request-v1','status','held','reason',v->>'reason'); END IF;
 SELECT id INTO v_id FROM private.company_identity_b5b_refresh_requests
 WHERE correction_id=p_correction AND owner_event_id=(v->>'owner_event_id')::uuid AND snapshot_hash=v->>'snapshot_hash';
 IF FOUND THEN RETURN jsonb_build_object('contract','company-identity-b5b-request-v1','status','historical_receipt','request_id',v_id,'replayed',true); END IF;
 IF (SELECT count(*) FROM private.company_identity_b5b_refresh_requests rq
 JOIN private.company_identity_owner_corrections c ON c.id=rq.correction_id
 WHERE c.network_company_id=p_company AND rq.requested_at>clock_timestamp()-interval '24 hours')>=3
 THEN RAISE EXCEPTION 'refresh request daily limit reached' USING ERRCODE='54000'; END IF;
 INSERT INTO private.company_identity_b5b_refresh_requests(id,correction_id,owner_event_id,snapshot_hash,actor_user_id)
 VALUES(p_request,p_correction,(v->>'owner_event_id')::uuid,v->>'snapshot_hash',a.actor_id);
 RETURN jsonb_build_object('contract','company-identity-b5b-request-v1','status','requested','request_id',p_request,'replayed',false);
END;
$fn$;
CREATE FUNCTION public.company_identity_b5b_request(p_org uuid,p_company uuid,p_correction uuid,p_request uuid)
RETURNS jsonb LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path=''
AS $fn$ SELECT private.company_identity_b5b_request_impl(p_org,p_company,p_correction,p_request); $fn$;

-- Maintenance preview and explicit one-use dispatch. Requires actual owner
-- approval in trusted OPS1 context; this migration installs no live caller.
CREATE FUNCTION private.company_identity_b5b_plan(p_request uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path=''
AS $fn$
DECLARE r private.company_identity_b5b_refresh_requests%rowtype; v jsonb;
BEGIN
 PERFORM private.company_identity_b5a_operator();
 SELECT * INTO r FROM private.company_identity_b5b_refresh_requests WHERE id=p_request;
 IF NOT FOUND OR EXISTS(SELECT 1 FROM private.company_identity_b5b_refresh_dispatches WHERE request_id=p_request)
 THEN RETURN jsonb_build_object('status','held','reason','unknown_or_dispatched'); END IF;
 v:=private.company_identity_b5b_context(r.correction_id);
 IF v->>'snapshot_hash' IS DISTINCT FROM r.snapshot_hash OR r.requested_at<clock_timestamp()-interval '7 days'
 THEN RETURN jsonb_build_object('status','held','reason','snapshot_changed'); END IF;
 RETURN jsonb_build_object('status','ready','request_id',r.id,'snapshot_hash',r.snapshot_hash,
 'scope','claim_bound_legal_name','applies',false);
END;
$fn$;

CREATE FUNCTION private.company_identity_b5b_dispatch(p_request uuid,p_hash text,p_note text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' SET lock_timeout='1000ms'
AS $fn$
DECLARE v_actor uuid; p jsonb; v jsonb; r private.company_identity_b5b_refresh_requests%rowtype; v_note text:=btrim(p_note);
BEGIN
 v_actor:=private.company_identity_b5a_operator();
 IF p_hash IS NULL OR p_hash !~ '^[a-f0-9]{64}$' OR v_note IS NULL
 OR char_length(v_note) NOT BETWEEN 20 AND 400 OR v_note ~ '[[:cntrl:]]'
 THEN RAISE EXCEPTION 'explicit refresh approval required' USING ERRCODE='22023'; END IF;
 LOCK TABLE private.company_identity_b5b_refresh_dispatches IN SHARE ROW EXCLUSIVE MODE NOWAIT;
 p:=private.company_identity_b5b_plan(p_request);
 IF p->>'status' IS DISTINCT FROM 'ready' OR p->>'snapshot_hash' IS DISTINCT FROM p_hash
 THEN RETURN NULL; END IF;
 IF (SELECT count(*) FROM private.company_identity_b5b_refresh_dispatches
 WHERE dispatched_at>=date_trunc('day',clock_timestamp(),'UTC'))>=5 THEN RETURN NULL; END IF;
 SELECT * INTO STRICT r FROM private.company_identity_b5b_refresh_requests WHERE id=p_request;
 v:=private.company_identity_b5b_context(r.correction_id);
 IF v->>'snapshot_hash' IS DISTINCT FROM p_hash THEN RETURN NULL; END IF;
 INSERT INTO private.company_identity_b5b_refresh_dispatches(request_id,actor_user_id,approval_note)
 VALUES(p_request,v_actor,v_note);
 RETURN v||jsonb_build_object('request_id',p_request,'scope','claim_bound_legal_name','applies',false);
END;
$fn$;

-- Trusted reader supplies only typed observations. Recompute the positive
-- conclusion in SQL. A stale/late result is recorded but never corroborates.
-- No crawler receipts, B4 assessment, canonical writes, or legal certification.
CREATE FUNCTION private.company_identity_b5b_record(p_request uuid,p_hash text,p_observation jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' SET lock_timeout='1000ms'
AS $fn$
DECLARE v_actor uuid; r private.company_identity_b5b_refresh_requests%rowtype;
 d private.company_identity_b5b_refresh_dispatches%rowtype; v jsonb;
 v_reason text; v_outcome text; v_source text; v_page text; v_old private.company_identity_b5b_refresh_results%rowtype;
BEGIN
 v_actor:=private.company_identity_b5a_operator();
 SELECT * INTO d FROM private.company_identity_b5b_refresh_dispatches WHERE request_id=p_request FOR SHARE;
 IF NOT FOUND OR d.actor_user_id IS DISTINCT FROM v_actor THEN RAISE EXCEPTION 'dispatch unavailable' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT r FROM private.company_identity_b5b_refresh_requests WHERE id=p_request FOR UPDATE;
 IF r.snapshot_hash IS DISTINCT FROM p_hash THEN RAISE EXCEPTION 'dispatch snapshot mismatch' USING ERRCODE='22023'; END IF;
 SELECT * INTO v_old FROM private.company_identity_b5b_refresh_results WHERE request_id=p_request;
 IF FOUND THEN RETURN jsonb_build_object('status','historical_receipt','outcome',v_old.outcome,'applied',false); END IF;
 v:=private.company_identity_b5b_context(r.correction_id);
 IF v->>'snapshot_hash' IS DISTINCT FROM p_hash OR d.dispatched_at<clock_timestamp()-interval '10 minutes'
 THEN v_reason:='snapshot_changed'; v_outcome:='stale';
 ELSE
  IF jsonb_typeof(p_observation) IS DISTINCT FROM 'object' OR octet_length(p_observation::text)>4096
  THEN RAISE EXCEPTION 'invalid observation' USING ERRCODE='22023'; END IF;
  v_reason:=p_observation->>'reason';
  IF v_reason='exact_name_and_vat' THEN
   v_source:=p_observation->>'source_url'; v_page:=p_observation->>'page_hash';
   IF NOT coalesce(p_observation->>'vat'=v->>'vat',false)
   OR p_observation->'first_party_exact_name' IS DISTINCT FROM 'true'::jsonb
   OR p_observation->>'vies_status' IS DISTINCT FROM 'valid'
   OR private.company_identity_b4_compare('legal_name',p_observation->>'registered_name',v->>'proposed_name')<>'supports'
   OR NOT coalesce(v_page ~ '^[a-f0-9]{64}$',false)
   OR v_source IS NULL OR char_length(v_source)>500
   OR v_source !~ '^https://[A-Za-z0-9.-]+(/[A-Za-z0-9._~/%+-]*)?$'
   OR private.hp4_normalize_domain(split_part(v_source,'/',3)) IS DISTINCT FROM v->>'domain'
   THEN RAISE EXCEPTION 'positive observation not corroborated' USING ERRCODE='22023'; END IF;
   v_outcome:='corroborated';
  ELSIF v_reason IN ('name_differs','vat_differs') THEN v_outcome:='discordant';
  ELSIF v_reason='reuse_restricted' THEN v_outcome:='blocked';
  ELSIF v_reason IN ('missing_name','missing_vat','site_unavailable','vies_unavailable','not_in_vies','reader_unavailable')
  THEN v_outcome:='insufficient';
  ELSE RAISE EXCEPTION 'unknown observation reason' USING ERRCODE='22023'; END IF;
 END IF;
 INSERT INTO private.company_identity_b5b_refresh_results(request_id,outcome,reason,source_url,page_hash)
 VALUES(p_request,v_outcome,v_reason,v_source,v_page);
 RETURN jsonb_build_object('status','recorded','outcome',v_outcome,'applied',false);
END;
$fn$;

-- After application/restoration the original owner proposal is terminal.
-- A new proposal needs a new request and current snapshot, not a withdrawal
-- of an already applied historical record.
CREATE FUNCTION private.company_identity_b5b_decision_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=''
AS $fn$
BEGIN
 IF EXISTS(SELECT 1 FROM private.company_identity_b5a_transitions t
 WHERE t.correction_id=NEW.correction_id AND t.action='apply')
 THEN RAISE EXCEPTION 'applied correction is historical; submit a new proposal' USING ERRCODE='22023'; END IF;
 RETURN NEW;
END;
$fn$;
CREATE TRIGGER company_identity_b5b_decision_guard BEFORE INSERT ON private.company_identity_owner_decisions
 FOR EACH ROW EXECUTE FUNCTION private.company_identity_b5b_decision_guard();

-- Owner read model decorates the existing exact-epoch B23 reader. Never
-- disclose maintenance actor/note, raw VIES data, unrelated company or ID.
CREATE FUNCTION private.company_identity_b5b_list_impl(p_org uuid,p_company uuid,p_limit integer,p_before_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' SET lock_timeout='1000ms'
AS $fn$
DECLARE v jsonb; v_items jsonb;
BEGIN
 v:=private.company_identity_b23_list_impl(p_org,p_company,p_limit,p_before_id);
 SELECT coalesce(jsonb_agg(
  i.value||jsonb_build_object(
   'application_state',CASE
     WHEN t.action='restore' THEN 'restored'
     WHEN t.action='apply' AND e.after_value=((v->'current_identity')->(i.value->>'field')) THEN 'applied'
     WHEN t.action='apply' THEN 'changed_since_application' ELSE 'not_applied' END,
   'applied',coalesce(t.action='apply' AND e.after_value=((v->'current_identity')->(i.value->>'field')),false),
   'application_history',coalesce((SELECT jsonb_agg(jsonb_build_object('action',h.action,'at',h.created_at,
      'before',me.before_value,'after',me.after_value) ORDER BY h.created_at,h.event_id)
     FROM private.company_identity_b5a_transitions h JOIN public.network_profile_management_events me ON me.id=h.event_id
     WHERE h.correction_id=(i.value->>'correction_id')::uuid),'[]'::jsonb),
   'assessment',CASE WHEN ba.id IS NULL THEN NULL ELSE jsonb_build_object(
       'status',ba.assessment->>'status','reliability',ba.assessment->>'reliability','at',ba.assessed_at) END,
   'refresh',CASE WHEN rr.id IS NULL THEN NULL ELSE jsonb_build_object('requested_at',rr.requested_at,
       'status',CASE WHEN rs.request_id IS NOT NULL THEN rs.outcome WHEN rd.request_id IS NOT NULL THEN 'dispatched' ELSE 'requested' END,
       'reason',rs.reason,'source_url',rs.source_url,'recorded_at',rs.recorded_at,
       'historical',rr.snapshot_hash IS DISTINCT FROM (private.company_identity_b5b_context(rr.correction_id)->>'snapshot_hash')) END
  ) ORDER BY i.ordinality),'[]'::jsonb) INTO v_items
 FROM jsonb_array_elements(v->'corrections') WITH ORDINALITY i(value,ordinality)
 LEFT JOIN LATERAL (SELECT h.* FROM private.company_identity_b5a_transitions h WHERE h.correction_id=(i.value->>'correction_id')::uuid ORDER BY h.created_at DESC,h.event_id DESC LIMIT 1) t ON true
 LEFT JOIN public.network_profile_management_events e ON e.id=t.event_id
 LEFT JOIN LATERAL (SELECT aa.* FROM private.company_identity_b4_assessments aa WHERE aa.correction_id=(i.value->>'correction_id')::uuid ORDER BY aa.assessed_at DESC,aa.id DESC LIMIT 1) ba ON true
 LEFT JOIN LATERAL (SELECT x.* FROM private.company_identity_b5b_refresh_requests x WHERE x.correction_id=(i.value->>'correction_id')::uuid ORDER BY x.requested_at DESC,x.id DESC LIMIT 1) rr ON true
 LEFT JOIN private.company_identity_b5b_refresh_dispatches rd ON rd.request_id=rr.id
 LEFT JOIN private.company_identity_b5b_refresh_results rs ON rs.request_id=rr.id;
 RETURN v||jsonb_build_object('contract','company-identity-b5b-owner-v1','corrections',v_items);
END;
$fn$;
CREATE FUNCTION public.company_identity_b5b_list(p_org uuid,p_company uuid,p_limit integer DEFAULT 10,p_before_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path=''
AS $fn$ SELECT private.company_identity_b5b_list_impl(p_org,p_company,p_limit,p_before_id); $fn$;

REVOKE ALL ON FUNCTION private.company_identity_b5b_context(uuid),private.company_identity_b5b_plan(uuid),
 private.company_identity_b5b_dispatch(uuid,text,text),private.company_identity_b5b_record(uuid,text,jsonb),
 private.company_identity_b5b_decision_guard(),private.company_identity_b5b_request_impl(uuid,uuid,uuid,uuid),
 public.company_identity_b5b_request(uuid,uuid,uuid,uuid),private.company_identity_b5b_list_impl(uuid,uuid,integer,uuid),
 public.company_identity_b5b_list(uuid,uuid,integer,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.company_identity_b5b_request_impl(uuid,uuid,uuid,uuid),
 public.company_identity_b5b_request(uuid,uuid,uuid,uuid),private.company_identity_b5b_list_impl(uuid,uuid,integer,uuid),
 public.company_identity_b5b_list(uuid,uuid,integer,uuid) TO authenticated;

-- Preserve the existing submit implementation; only close applied proposals to replacement.
create or replace function private.company_identity_b23_submit_impl(
 p_org uuid,p_company uuid,p_request_key uuid,p_field text,p_expected_old text,
 p_new text,p_source_kind text,p_source_url text,p_note text)
returns jsonb language plpgsql volatile security definer set search_path=''
as $fn$
declare
 a record; prior private.company_identity_owner_corrections%rowtype;
 v_old text; v_new text:=btrim(p_new); v_note text:=nullif(btrim(p_note),'');
 v_url text:=nullif(btrim(p_source_url),''); v_host text; v_id uuid; v_event uuid;
begin
 select * into a from private.company_identity_b23_authorize(p_org,p_company,true);
 if p_request_key is null or p_field is null or p_field not in ('legal_name','vat_id','registration_id')
   or v_new is null or char_length(v_new) not between 2 and (case when p_field='legal_name' then 255 else 128 end)
   or v_new ~ '[[:cntrl:]]' or char_length(v_note)>400 or v_note ~ '[[:cntrl:]]'
   or p_source_kind is null or p_source_kind not in ('owner_declaration','first_party_reference')
   or (p_source_kind='owner_declaration' and v_url is not null)
   or (p_source_kind='first_party_reference' and v_url is null) then
   raise exception 'invalid correction fields or provenance' using errcode='22023';
 end if;
 -- Store a bounded reference, not a document upload, query/token, or fetch instruction.
 if v_url is not null then
   if char_length(v_url)>500 or v_url !~ '^https://[A-Za-z0-9.-]+(/[A-Za-z0-9._~/%+-]*)?$' then
     raise exception 'invalid first-party source reference' using errcode='22023';
   end if;
   v_host:=lower(split_part(split_part(v_url,'/',3),':',1));
   if nullif(btrim(a.website_domain),'') is null
      or regexp_replace(v_host,'^www[.]','') is distinct from
         regexp_replace(lower(btrim(a.website_domain)),'^www[.]','') then
     raise exception 'first-party source domain mismatch' using errcode='22023';
   end if;
 end if;
 select * into prior from private.company_identity_owner_corrections c
 where c.organization_id=p_org and c.network_company_id=p_company and c.request_key=p_request_key;
 if found then
   if prior.actor_user_id is distinct from a.actor_id or prior.claim_id<>a.approved_claim_id
      or prior.link_id<>a.active_link_id or prior.field_key<>p_field
      or prior.previous_value is distinct from p_expected_old or prior.proposed_value<>v_new
      or prior.source_kind<>p_source_kind or prior.source_url is distinct from v_url
      or prior.owner_note is distinct from v_note then
     raise exception 'idempotency key conflict' using errcode='22023';
   end if;
   select d.id into v_event from private.company_identity_owner_decisions d
   where d.correction_id=prior.id and d.event_no=1;
   return private.company_identity_b23_receipt(prior.id,v_event,true);
 end if;
 v_old:=case p_field when 'legal_name' then a.legal_name when 'vat_id' then a.vat_id else a.registration_id end;
 if p_expected_old is distinct from v_old then
   raise exception 'stale canonical identity snapshot' using errcode='40001';
 end if;
 if v_new is not distinct from v_old then raise exception 'no correction change' using errcode='22023'; end if;
 if exists(select 1 from private.company_identity_owner_corrections c
    join lateral(select d.event_kind from private.company_identity_owner_decisions d
      where d.correction_id=c.id order by d.event_no desc limit 1) last on true
    where c.organization_id=p_org and c.network_company_id=p_company
      and c.claim_id=a.approved_claim_id and c.link_id=a.active_link_id
      and c.field_key=p_field and last.event_kind<>'owner_withdrawn'
      and not exists(select 1 from private.company_identity_b5a_transitions t where t.correction_id=c.id and t.action='apply')) then
   raise exception 'withdraw existing correction before replacement' using errcode='22023';
 end if;
 if (select count(*) from private.company_identity_owner_corrections c
    where c.network_company_id=p_company and c.created_at>clock_timestamp()-interval '24 hours')>=20 then
   raise exception 'company correction daily limit reached' using errcode='54000';
 end if;
 insert into private.company_identity_owner_corrections(
   organization_id,network_company_id,claim_id,link_id,actor_user_id,request_key,
   field_key,previous_value,proposed_value,source_kind,source_url,owner_note)
 values(p_org,p_company,a.approved_claim_id,a.active_link_id,a.actor_id,p_request_key,
   p_field,v_old,v_new,p_source_kind,v_url,v_note) returning id into v_id;
 insert into private.company_identity_owner_decisions(correction_id,actor_user_id,event_key,event_no,event_kind)
 values(v_id,a.actor_id,p_request_key,1,'submitted') returning id into v_event;
 return private.company_identity_b23_receipt(v_id,v_event,false);
end;
$fn$;
