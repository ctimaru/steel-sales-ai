-- Review candidate only. Generate the release migration with Supabase CLI
-- after isolated SQL acceptance and independent review. Do not execute live.
-- No activation, no new sources, no historical evidence rewrite.
CREATE TABLE private.net_ro_auto1_policy (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  enabled boolean NOT NULL DEFAULT false,
  publication_enabled boolean NOT NULL DEFAULT false,
  minimal_facts_attested boolean NOT NULL DEFAULT false,
  valid_until timestamptz NOT NULL DEFAULT now(),
  daily_crawl_cap integer NOT NULL DEFAULT 5000 CHECK (daily_crawl_cap BETWEEN 1 AND 5000),
  daily_publish_cap integer NOT NULL DEFAULT 1000 CHECK (daily_publish_cap BETWEEN 1 AND 1000),
  attestation_note text,
  CHECK (NOT publication_enabled OR (enabled AND minimal_facts_attested
    AND char_length(btrim(coalesce(attestation_note,''))) >= 30))
);
INSERT INTO private.net_ro_auto1_policy(singleton) VALUES (true);
ALTER TABLE private.net_ro_auto1_policy ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.net_ro_auto1_policy FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON private.net_ro_auto1_policy TO service_role;

CREATE TABLE private.net_ro_auto1_attempts (
  seed_id uuid PRIMARY KEY REFERENCES private.network_web_research_seeds(id) ON DELETE RESTRICT,
  attempts integer NOT NULL CHECK (attempts BETWEEN 1 AND 4),
  status text NOT NULL CHECK (status IN ('leased','retry','terminal','supported','held')),
  lease_token uuid,
  lease_expires timestamptz,
  next_attempt_at timestamptz,
  last_attempt_at timestamptz NOT NULL,
  last_outcome text,
  CHECK ((status='leased') = (lease_token IS NOT NULL AND lease_expires IS NOT NULL))
);
CREATE TABLE private.net_ro_auto1_crawl_log (
  lease_token uuid PRIMARY KEY,
  seed_id uuid NOT NULL REFERENCES private.network_web_research_seeds(id) ON DELETE RESTRICT,
  claimed_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  outcome text
);
CREATE INDEX net_ro_auto1_crawl_log_at ON private.net_ro_auto1_crawl_log(claimed_at);
ALTER TABLE private.net_ro_auto1_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.net_ro_auto1_crawl_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.net_ro_auto1_attempts,private.net_ro_auto1_crawl_log FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT,UPDATE ON private.net_ro_auto1_attempts,private.net_ro_auto1_crawl_log TO service_role;

CREATE FUNCTION public.net_ro_auto1_cycle(p_operation text,p_payload jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=''
AS $$
<<cycle>>
DECLARE
  policy private.net_ro_auto1_policy%ROWTYPE;
  attempt private.net_ro_auto1_attempts%ROWTYPE;
  seed private.network_web_research_seeds%ROWTYPE;
  old_evidence private.net_ro1_domain_verification_evidence%ROWTYPE;
  row_item record;
  result_items jsonb := '[]'::jsonb;
  remaining integer;
  batch_limit integer;
  lease uuid;
  outcome text;
  official_url text;
  terms_url text;
  legal_name text;
  role_key text;
  summary text;
  rights_ok boolean;
  can_record boolean;
  preview jsonb;
  released jsonb;
  day_start timestamptz := date_trunc('day',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
BEGIN
  IF current_user <> 'service_role' THEN
    RAISE EXCEPTION 'Romania cycle restricted to service role' USING ERRCODE='42501';
  END IF;
  IF p_payload IS NULL OR jsonb_typeof(p_payload)<>'object'
      OR p_operation IS NULL OR p_operation NOT IN ('claim','record','release') THEN
    RAISE EXCEPTION 'Invalid Romania cycle request';
  END IF;
  -- Same serialization key for claim/record/release; no competing automatic lots.
  PERFORM pg_advisory_xact_lock(hashtext('NET-RO-AUTO1-CYCLE'));
  SELECT * INTO STRICT policy FROM private.net_ro_auto1_policy WHERE singleton;
  IF NOT policy.enabled OR policy.valid_until<=now() THEN
    RETURN jsonb_build_object('contract','net-ro-auto1-cycle-v1','status','disabled','items','[]'::jsonb,'published',0);
  END IF;

  IF p_operation='claim' THEN
    batch_limit := coalesce((p_payload->>'limit')::integer,50);
    IF batch_limit NOT BETWEEN 1 AND 50 THEN RAISE EXCEPTION 'Invalid batch limit'; END IF;
    SELECT greatest(0,policy.daily_crawl_cap-count(*)::integer) INTO remaining
      FROM private.net_ro_auto1_crawl_log WHERE claimed_at>=day_start;
    -- Recover expired leases, counting interrupted attempts. Retry after backoff,
    -- never spin or silently restart a four-attempt terminal item.
    UPDATE private.net_ro_auto1_crawl_log l SET finished_at=now(),outcome='lease_expired'
      FROM private.net_ro_auto1_attempts a WHERE a.lease_token=l.lease_token
        AND a.status='leased' AND a.lease_expires<=now() AND l.finished_at IS NULL;
    UPDATE private.net_ro_auto1_attempts SET
      status=CASE WHEN attempts>=4 THEN 'terminal' ELSE 'retry' END,
      next_attempt_at=CASE attempts WHEN 1 THEN now()+interval '1 day'
        WHEN 2 THEN now()+interval '3 days' WHEN 3 THEN now()+interval '7 days' ELSE NULL END,
      lease_token=NULL,lease_expires=NULL,last_outcome='lease_expired'
      WHERE status='leased' AND lease_expires<=now();
    FOR row_item IN
      SELECT s.id,s.canonical_domain FROM private.network_web_research_seeds s
      LEFT JOIN private.net_ro_auto1_attempts a ON a.seed_id=s.id
      LEFT JOIN private.net_ro1_domain_verification_evidence e ON e.seed_id=s.id
      WHERE s.country_code='RO' AND s.source_kind IN ('overture_places','first_party_web')
        AND s.publication_status='not_published' AND s.claim_status='unclaimed'
        AND s.verification_status='web_sourced_unverified'
        AND s.source_url LIKE 'https://%'
        AND (e.seed_id IS NULL OR (e.verdict='source_unreachable' AND NOT e.published
          AND e.checked_at<=now()-interval '1 day'))
        AND (a.seed_id IS NULL OR (a.status='retry' AND a.attempts<4 AND a.next_attempt_at<=now()))
        AND NOT EXISTS(SELECT 1 FROM public.network_netfast3_suppressed_domains x WHERE x.domain=s.canonical_domain)
        AND NOT EXISTS(SELECT 1 FROM public.network_companies c WHERE c.archived_at IS NULL AND c.website_domain=s.canonical_domain)
        AND NOT EXISTS(SELECT 1 FROM private.network_ro14c_publication_links l WHERE l.seed_id=s.id OR l.research_id=s.research_id)
      ORDER BY CASE s.proposed_role WHEN 'processor_service_provider' THEN 0
        WHEN 'producer' THEN 1 WHEN 'end_user' THEN 2 ELSE 3 END,s.first_seen_at,s.id
      LIMIT least(remaining,batch_limit)
      FOR UPDATE OF s SKIP LOCKED
    LOOP
      lease:=gen_random_uuid();
      INSERT INTO private.net_ro_auto1_attempts(seed_id,attempts,status,lease_token,lease_expires,last_attempt_at)
        VALUES(row_item.id,1,'leased',lease,now()+interval '30 minutes',now())
      ON CONFLICT(seed_id) DO UPDATE SET attempts=private.net_ro_auto1_attempts.attempts+1,
        status='leased',lease_token=excluded.lease_token,lease_expires=excluded.lease_expires,
        last_attempt_at=now(),next_attempt_at=NULL;
      INSERT INTO private.net_ro_auto1_crawl_log(lease_token,seed_id) VALUES(lease,row_item.id);
      result_items:=result_items||jsonb_build_array(jsonb_build_object('seed_id',row_item.id,'domain',row_item.canonical_domain,'lease_token',lease));
    END LOOP;
    RETURN jsonb_build_object('contract','net-ro-auto1-cycle-v1','status','ok','items',result_items,'published',0);
  END IF;

  IF p_operation='record' THEN
    SELECT * INTO attempt FROM private.net_ro_auto1_attempts
      WHERE seed_id=(p_payload->>'seed_id')::uuid FOR UPDATE;
    IF NOT FOUND OR attempt.status<>'leased' OR attempt.lease_token IS DISTINCT FROM (p_payload->>'lease_token')::uuid
      OR attempt.lease_expires<=now() THEN RAISE EXCEPTION 'Expired or invalid Romania lease'; END IF;
    SELECT * INTO STRICT seed FROM private.network_web_research_seeds WHERE id=attempt.seed_id FOR UPDATE;
    SELECT * INTO old_evidence FROM private.net_ro1_domain_verification_evidence WHERE seed_id=seed.id FOR UPDATE;
    outcome:=p_payload->>'outcome';
    IF outcome IS NULL OR outcome NOT IN ('supported','source_unreachable','insufficient_evidence') THEN
      RAISE EXCEPTION 'Invalid evidence outcome'; END IF;
    can_record := seed.country_code='RO' AND seed.claim_status='unclaimed'
      AND seed.publication_status='not_published' AND seed.verification_status='web_sourced_unverified'
      AND seed.source_kind IN ('first_party_web','overture_places')
      AND (old_evidence.seed_id IS NULL OR (old_evidence.verdict='source_unreachable' AND NOT old_evidence.published))
      AND NOT EXISTS(SELECT 1 FROM public.network_netfast3_suppressed_domains x WHERE x.domain=seed.canonical_domain)
      AND NOT EXISTS(SELECT 1 FROM public.network_companies c WHERE c.archived_at IS NULL AND c.website_domain=seed.canonical_domain)
      AND NOT EXISTS(SELECT 1 FROM private.network_ro14c_publication_links l WHERE l.seed_id=seed.id OR l.research_id=seed.research_id);
    IF NOT can_record THEN outcome:='held'; END IF;
    rights_ok:=false;
    IF outcome='supported' THEN
      official_url:=p_payload->>'source_url';
      terms_url:=p_payload->>'terms_source_url';
      legal_name:=btrim(p_payload->>'legal_name');
      role_key:=p_payload->>'role';
      IF official_url IS NULL OR length(official_url)>1200
        OR official_url !~ '^https://[a-z0-9.-]+/[^[:space:]<>?#]*$'
        OR split_part(official_url,'/',3) NOT IN (seed.canonical_domain,'www.'||seed.canonical_domain)
        OR legal_name IS NULL OR length(legal_name) NOT BETWEEN 7 AND 120 OR legal_name ~ '[@<>[:cntrl:]]'
        OR legal_name !~* '[[:space:]](s[.]?[[:space:]]*r[.]?[[:space:]]*l[.]?|s[.]?[[:space:]]*a[.]?)$'
        OR role_key IS NULL OR role_key NOT IN ('producer','processor_service_provider','trader_distributor','end_user')
      THEN RAISE EXCEPTION 'Invalid supported fact payload'; END IF;
      -- A policy attests narrow factual use, not a licence to any site content.
      -- No explicit terms source or a detected restriction = hold.
      rights_ok:=policy.minimal_facts_attested
        AND (p_payload->'terms_checked')='true'::jsonb
        AND (p_payload->'restriction_detected')='false'::jsonb
        AND terms_url IS NOT NULL AND length(terms_url)<=700
        AND terms_url ~ '^https://[a-z0-9.-]+/[^[:space:]<>?#]*$'
        AND split_part(terms_url,'/',3) IN (seed.canonical_domain,'www.'||seed.canonical_domain);
      rights_ok:=coalesce(rights_ok,false);
      summary:=CASE role_key WHEN 'producer' THEN 'Azienda industriale rumena attiva nella produzione di prodotti siderurgici.'
        WHEN 'processor_service_provider' THEN 'Azienda industriale rumena attiva nelle lavorazioni o costruzioni metalliche.'
        WHEN 'trader_distributor' THEN 'Azienda rumena attiva nella commercializzazione di prodotti siderurgici.'
        ELSE 'Azienda manifatturiera rumena utilizzatrice di prodotti metallici.' END;
      UPDATE private.network_web_research_seeds SET source_kind='first_party_web',
        display_name=legal_name,proposed_role=role_key,source_url=official_url,
        source_summary='NET-RO-AUTO1 structured official organization evidence; minimal factual profile only.',
        review_lane='web_profile_review_pending',updated_at=now() WHERE id=seed.id;
    END IF;
    IF outcome<>'held' THEN
      INSERT INTO private.net_ro1_domain_verification_evidence(
        seed_id,canonical_domain,source_kind,official_url,verdict,reason,identity_evidence,role_evidence,romania_evidence,
        verified_legal_name,public_activity_summary,identity_checked,role_checked,romania_checked,provenance_checked,
        rights_checked,permissions_checked,rights_basis,publisher_dry_run_passed,published)
      VALUES(seed.id,seed.canonical_domain,CASE WHEN outcome='supported' THEN 'first_party_web' ELSE seed.source_kind END,
        official_url,CASE WHEN outcome='supported' THEN 'evidence_supported_pending_gates' ELSE outcome END,
        'NET-RO-AUTO1 structured first-party v1: '||outcome,
        CASE WHEN outcome='supported' THEN 'Explicit corporate legalName on same-domain Organization node.' END,
        CASE WHEN outcome='supported' THEN 'Single unambiguous industry role from organization description: '||role_key END,
        CASE WHEN outcome='supported' THEN 'Romania explicitly declared in organization addressCountry.' END,
        legal_name,summary,outcome='supported',outcome='supported',outcome='supported',outcome='supported',
        rights_ok,rights_ok,CASE WHEN rights_ok THEN 'Attested minimal legal-person facts only; no protected source content, licence, personal data or technical capabilities. Terms examined at '||terms_url END,
        false,false)
      ON CONFLICT(seed_id) DO UPDATE SET checked_at=now(),source_kind=excluded.source_kind,official_url=excluded.official_url,
        verdict=excluded.verdict,reason=excluded.reason,identity_evidence=excluded.identity_evidence,
        role_evidence=excluded.role_evidence,romania_evidence=excluded.romania_evidence,
        verified_legal_name=excluded.verified_legal_name,public_activity_summary=excluded.public_activity_summary,
        identity_checked=excluded.identity_checked,role_checked=excluded.role_checked,romania_checked=excluded.romania_checked,
        provenance_checked=excluded.provenance_checked,rights_checked=excluded.rights_checked,
        permissions_checked=excluded.permissions_checked,rights_basis=excluded.rights_basis,
        publisher_dry_run_passed=false,publisher_preview_at=NULL,publisher_preview_fingerprint=NULL
      WHERE private.net_ro1_domain_verification_evidence.verdict='source_unreachable'
        AND NOT private.net_ro1_domain_verification_evidence.published;
    END IF;
    UPDATE private.net_ro_auto1_attempts SET
      status=CASE WHEN outcome='supported' AND rights_ok THEN 'supported'
        WHEN outcome IN ('supported','held') THEN 'held'
        WHEN outcome='source_unreachable' AND attempts<4 THEN 'retry' ELSE 'terminal' END,
      next_attempt_at=CASE WHEN outcome='source_unreachable' THEN
        CASE attempts WHEN 1 THEN now()+interval '1 day' WHEN 2 THEN now()+interval '3 days'
        WHEN 3 THEN now()+interval '7 days' END ELSE NULL END,
      lease_token=NULL,lease_expires=NULL,last_outcome=outcome WHERE seed_id=seed.id;
    UPDATE private.net_ro_auto1_crawl_log SET finished_at=now(),outcome=cycle.outcome
      WHERE lease_token=attempt.lease_token;
    RETURN jsonb_build_object('contract','net-ro-auto1-cycle-v1','status','recorded','published',0);
  END IF;

  IF NOT policy.publication_enabled OR NOT policy.minimal_facts_attested THEN
    RETURN jsonb_build_object('contract','net-ro-auto1-cycle-v1','status','publication_disabled','published',0);
  END IF;
  -- Same advisory lock as the existing publisher. Atomic preview and commit,
  -- same transaction, immutable evidence fingerprint and canonical-table lock.
  PERFORM pg_advisory_xact_lock(hashtext('NET-RO1-AUTO2-VERIFIED-PUBLISHER'));
  LOCK TABLE public.network_companies IN SHARE ROW EXCLUSIVE MODE;
  SELECT greatest(0,policy.daily_publish_cap-count(*)::integer) INTO remaining
  FROM (
    SELECT company_id FROM private.network_ro14c_publication_links WHERE published_at>=day_start
    UNION
    SELECT id FROM public.network_companies WHERE country_code='RO' AND created_at>=day_start
      AND publication_status='published'
  ) AS today_publications;
  IF remaining=0 THEN
    RETURN jsonb_build_object('contract','net-ro-auto1-cycle-v1','status','daily_cap','published',0);
  END IF;
  -- Daily capacity matches IT AUTO3, while each transaction retains the
  -- existing RO AUTO2 maximum of 25 and the worker response contract.
  remaining:=least(remaining,25);
  preview:=private.net_ro1_auto2_publish_verified(remaining,false);
  IF (preview->>'eligible')::integer=0 THEN
    RETURN jsonb_build_object('contract','net-ro-auto1-cycle-v1','status','empty','published',0);
  END IF;
  IF preview->>'mode'<>'preview' OR (preview->>'created_now')::integer<>0
    OR (preview->>'previewed')::integer IS DISTINCT FROM (preview->>'eligible')::integer THEN
    RAISE EXCEPTION 'Unexpected existing publisher preview';
  END IF;
  released:=private.net_ro1_auto2_publish_verified(remaining,true);
  IF released->>'mode'<>'commit' OR (released->>'created_now')::integer NOT BETWEEN 0 AND remaining THEN
    RAISE EXCEPTION 'Unexpected existing publisher commit';
  END IF;
  RETURN jsonb_build_object('contract','net-ro-auto1-cycle-v1','status','released','published',(released->>'created_now')::integer);
END;
$$;
REVOKE ALL ON FUNCTION public.net_ro_auto1_cycle(text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.net_ro_auto1_cycle(text,jsonb) TO service_role;
