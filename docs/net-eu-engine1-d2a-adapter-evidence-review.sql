-- D2.A: immutable paired national evidence and fail-closed routing.
-- No native writes, network fetch, new grants, scheduler or publication.
-- C1/C2 migrations are unchanged. Future handoff MUST use the native lock,
-- recheck national policy and settle the actual intake in the same transaction.
CREATE TABLE private.net_eu_engine1_adapter_windows (
  provider text NOT NULL DEFAULT 'overture' CHECK(provider='overture'),
  contract text NOT NULL DEFAULT 'net-eu-discovery-plan-v1' CHECK(contract='net-eu-discovery-plan-v1'),
  release text NOT NULL,
  country text NOT NULL CHECK(country IN ('RO','DE')),
  page integer NOT NULL,
  prepared jsonb NOT NULL CHECK(jsonb_typeof(prepared)='array'),
  held jsonb NOT NULL CHECK(jsonb_typeof(held)='array'),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(provider,contract,release,country,page),
  FOREIGN KEY(provider,contract,release,country,page)
    REFERENCES private.net_eu_engine1_windows(provider,contract,release,country,page)
);
CREATE TABLE private.net_eu_engine1_adapter_evidence (
  country text NOT NULL,
  domain text NOT NULL,
  gers_id uuid NOT NULL,
  source_release text NOT NULL,
  source_page integer NOT NULL,
  state text NOT NULL CHECK(state IN ('prepared','held')),
  payload jsonb CHECK(payload IS NULL OR jsonb_typeof(payload)='object'),
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(country,domain,gers_id),
  FOREIGN KEY(country,domain,gers_id)
    REFERENCES private.net_eu_engine1_queue(country,domain,gers_id),
  CHECK(state<>'prepared' OR payload IS NOT NULL)
);
ALTER TABLE private.net_eu_engine1_adapter_windows ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.net_eu_engine1_adapter_evidence ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.net_eu_engine1_adapter_windows,private.net_eu_engine1_adapter_evidence
  FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.net_eu_engine1_native_category(p_source text)
RETURNS text LANGUAGE sql IMMUTABLE STRICT SECURITY INVOKER SET search_path=''
AS $$
 SELECT CASE p_source
   WHEN 'iron_fabricator' THEN 'metal_fabricator'
   WHEN 'steel_fabricator' THEN 'metal_fabricator'
   WHEN 'welder' THEN 'welding_service'
   WHEN 'laser_cutting_service' THEN 'metal_processing'
   WHEN 'sheet_metal_contractor' THEN 'sheet_metal_fabricator'
   WHEN 'turnery' THEN 'machine_shop'
   WHEN 'industrial_equipment_manufacturer' THEN 'metalworking'
   WHEN 'machinery_and_tool_manufacturer' THEN 'metalworking'
   WHEN 'metal_fabricator' THEN p_source
   WHEN 'sheet_metal_fabricator' THEN p_source
   WHEN 'metal_supplier' THEN p_source
   WHEN 'steel_mill' THEN p_source
   WHEN 'steel_supplier' THEN p_source
   WHEN 'machine_shop' THEN p_source
   WHEN 'welding_service' THEN p_source
   WHEN 'metal_processing' THEN p_source
   WHEN 'metalworking' THEN p_source
   ELSE NULL END
$$;

-- SQL independently checks the exact mapping and origin/coordinate contract.
-- The trusted scanner supplies observations; this is not a geocoding service
-- or proof of a registered business or facility. Do not invent coordinates.
CREATE FUNCTION private.net_eu_engine1_check_native_payload(p_pointer jsonb,p_payload jsonb)
RETURNS boolean LANGUAGE plpgsql IMMUTABLE SECURITY INVOKER SET search_path=''
AS $$
DECLARE c text:=p_pointer->>'country_hint'; cat text;
 x numeric; y numeric; label text; xt integer; yt integer; expected jsonb; shared jsonb;
BEGIN
 IF jsonb_typeof(p_pointer) IS DISTINCT FROM 'object'
    OR jsonb_typeof(p_payload) IS DISTINCT FROM 'object' THEN RETURN false; END IF;
 cat:=private.net_eu_engine1_native_category(p_pointer->>'category_hint');
 IF cat IS NULL OR c IS NULL OR c NOT IN ('RO','DE') THEN RETURN false; END IF;
 shared:=jsonb_build_object('gers_id',p_pointer->'gers_id','domain',p_pointer->'domain',
   'website',p_pointer->'website','source_dataset',p_pointer->'source_dataset');
 IF c='DE' THEN
   IF jsonb_typeof(p_payload->'discovery_longitude') IS DISTINCT FROM 'number'
     OR jsonb_typeof(p_payload->'discovery_latitude') IS DISTINCT FROM 'number' THEN RETURN false; END IF;
   x:=(p_payload->>'discovery_longitude')::numeric; y:=(p_payload->>'discovery_latitude')::numeric;
   IF x NOT BETWEEN 5.8 AND 15.1 OR y NOT BETWEEN 47.2 AND 55.1 THEN RETURN false; END IF;
   xt:=(x>=8.1)::int+(x>=10.4)::int+(x>=12.7)::int;
   yt:=(y>=49.2)::int+(y>=51.2)::int+(y>=53.2)::int;
   expected:=shared||jsonb_build_object('category_hint',cat,
     'source_license',p_pointer->'source_license','source_release',p_pointer->'source_release',
     'country_hint','DE','discovery_longitude',x,'discovery_latitude',y,
     'discovery_confidence',p_pointer->'discovery_confidence','status','research_only');
 ELSE
   IF jsonb_typeof(p_payload->'longitude') IS DISTINCT FROM 'number'
     OR jsonb_typeof(p_payload->'latitude') IS DISTINCT FROM 'number'
     OR jsonb_typeof(p_payload->'label') IS DISTINCT FROM 'string' THEN RETURN false; END IF;
   x:=(p_payload->>'longitude')::numeric; y:=(p_payload->>'latitude')::numeric;
   label:=p_payload->>'label';
   IF x NOT BETWEEN 20.0 AND 30.3 OR y NOT BETWEEN 43.5 AND 48.4
     OR char_length(label) NOT BETWEEN 3 AND 180 OR label<>btrim(label)
     OR label ~ '[@<>[:cntrl:]]' THEN RETURN false; END IF;
   xt:=(x>=22.5)::int+(x>=25.0)::int+(x>=27.5)::int; yt:=(y>=45.8)::int;
   expected:=shared||jsonb_build_object('label',label,'category',cat,
     'license',p_pointer->'source_license','country','RO','longitude',x,'latitude',y,
     'confidence',p_pointer->'discovery_confidence');
 END IF;
 RETURN coalesce(p_payload=expected AND p_pointer->>'search_tile'=yt::text||'-'||xt::text,false);
END;
$$;

CREATE FUNCTION private.net_eu_engine1_stage_adapter_window(p_bundle jsonb,p_commit boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=''
AS $$
DECLARE r jsonb; prepared jsonb; held jsonb; v_prepared jsonb; v_held jsonb;
 c text; rel text; page_no integer; v_count integer; item jsonb; pointer jsonb;
 v_result jsonb; q private.net_eu_engine1_queue%ROWTYPE;
 old private.net_eu_engine1_adapter_windows%ROWTYPE;
 v_existing private.net_eu_engine1_adapter_evidence%ROWTYPE;
 v_domain text; v_gers uuid; v_payload jsonb; v_state text; v_reason text; v_n integer:=0;
BEGIN
 IF p_commit IS DISTINCT FROM true OR jsonb_typeof(p_bundle) IS DISTINCT FROM 'object'
   OR pg_column_size(p_bundle)>9000000 THEN RAISE EXCEPTION 'D2: explicit bounded bundle required'; END IF;
 r:=p_bundle->'c1_report'; prepared:=p_bundle->'prepared'; held:=p_bundle->'held_for_adapter';
 IF NOT coalesce(
   p_bundle->>'contract'='net-eu-national-adapter-evidence-v1'
   AND p_bundle-ARRAY['contract','checkpoint_key','country','release','c1_report','prepared',
     'held_for_adapter','national_writes','published','requires_atomic_handoff']='{}'::jsonb
   AND p_bundle->'national_writes'='0'::jsonb AND p_bundle->'published'='0'::jsonb
   AND p_bundle->'requires_atomic_handoff'='true'::jsonb
   AND jsonb_typeof(r)='object' AND jsonb_typeof(r->'candidates')='array'
   AND jsonb_typeof(prepared)='array' AND jsonb_typeof(held)='array'
   AND p_bundle->'checkpoint_key'=r->'checkpoint_key'
   AND p_bundle->>'country'=r->>'country' AND p_bundle->>'release'=r->>'release',false)
 THEN RAISE EXCEPTION 'D2: invalid bundle contract'; END IF;
 c:=r->>'country'; rel:=r->>'release'; page_no:=(r->>'page')::integer;
 v_count:=jsonb_array_length(r->'candidates');
 IF v_count>2560 OR jsonb_array_length(prepared)+jsonb_array_length(held)<>v_count THEN
   RAISE EXCEPTION 'D2: incomplete adapter coverage';
 END IF;
 -- Each eligible C1 candidate appears exactly once, either as a prepared
 -- native payload or as an explicit hold. Conflict pointers are excluded.
 IF EXISTS (
   SELECT 1 FROM jsonb_array_elements(r->'candidates') p
   WHERE (SELECT count(*) FROM (
     SELECT x->'pointer'->>'domain' d,x->'pointer'->>'gers_id' g FROM jsonb_array_elements(prepared) x
     UNION ALL SELECT x->>'domain',x->>'gers_id' FROM jsonb_array_elements(held) x
   ) a WHERE a.d=p->>'domain' AND a.g=p->>'gers_id')<>1
 ) THEN RAISE EXCEPTION 'D2: duplicate or missing adapter identity'; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(prepared) LOOP
   pointer:=item->'pointer';
   IF NOT coalesce(jsonb_typeof(item)='object'
     AND item-ARRAY['pointer','national_payload','source_taxonomy','target_contract']='{}'::jsonb
     AND EXISTS(SELECT 1 FROM jsonb_array_elements(r->'candidates') p WHERE p=pointer)
     AND item->>'source_taxonomy'=pointer->>'category_hint'
     AND item->>'target_contract'=CASE c WHEN 'DE' THEN 'net-de-auto1-b-review-v1' ELSE 'net-ro-overture1-v1' END
     AND private.net_eu_engine1_check_native_payload(pointer,item->'national_payload'),false)
   THEN RAISE EXCEPTION 'D2: invalid prepared payload'; END IF;
 END LOOP;
 FOR item IN SELECT value FROM jsonb_array_elements(held) LOOP
   IF NOT coalesce(jsonb_typeof(item)='object'
     AND item-ARRAY['domain','gers_id','reason']='{}'::jsonb
     AND item->>'reason'='missing_or_conflicting_source_evidence'
     AND EXISTS(SELECT 1 FROM jsonb_array_elements(r->'candidates') p
        WHERE p->>'domain'=item->>'domain' AND p->>'gers_id'=item->>'gers_id'),false)
   THEN RAISE EXCEPTION 'D2: invalid held evidence'; END IF;
 END LOOP;
 SELECT coalesce(jsonb_agg(value ORDER BY value->'pointer'->>'domain',value->'pointer'->>'gers_id'),'[]'::jsonb)
   INTO v_prepared FROM jsonb_array_elements(prepared);
 SELECT coalesce(jsonb_agg(value ORDER BY value->>'domain',value->>'gers_id'),'[]'::jsonb)
   INTO v_held FROM jsonb_array_elements(held);

 -- The same EU singleton lock serializes validation, intake, replay and
 -- route reservations. Any exception rolls back both C1 and D2 evidence.
 PERFORM private.net_eu_engine1_route_lock();
 v_result:=private.net_eu_engine1_stage_window(r,true);
 SELECT * INTO old FROM private.net_eu_engine1_adapter_windows
   WHERE provider='overture' AND contract='net-eu-discovery-plan-v1'
     AND release=rel AND country=c AND page=page_no;
 IF FOUND THEN
   IF old.prepared IS DISTINCT FROM v_prepared OR old.held IS DISTINCT FROM v_held THEN
     RAISE EXCEPTION 'D2: conflicting adapter replay';
   END IF;
   RETURN jsonb_build_object('replayed',true,'new_evidence',0,'national_writes',0,'published',0);
 END IF;
 INSERT INTO private.net_eu_engine1_adapter_windows(release,country,page,prepared,held)
   VALUES(rel,c,page_no,v_prepared,v_held);
 FOR item IN SELECT value FROM jsonb_array_elements(r->'candidates') LOOP
   v_domain:=item->>'domain'; v_gers:=(item->>'gers_id')::uuid;
   SELECT * INTO STRICT q FROM private.net_eu_engine1_queue
     WHERE (country,domain,gers_id)=(c,v_domain,v_gers);
   SELECT x->'national_payload' INTO v_payload FROM jsonb_array_elements(v_prepared) x
     WHERE x->'pointer'->>'domain'=v_domain AND x->'pointer'->>'gers_id'=v_gers::text;
   SELECT * INTO v_existing FROM private.net_eu_engine1_adapter_evidence
     WHERE (country,domain,gers_id)=(c,v_domain,v_gers);
   IF NOT FOUND THEN
     v_state:=CASE WHEN v_payload IS NULL OR (q.first_release,q.first_page)<>(rel,page_no)
       OR q.state='held' THEN 'held' ELSE 'prepared' END;
     v_reason:=CASE WHEN q.state='held' THEN 'queue_held'
       WHEN (q.first_release,q.first_page)<>(rel,page_no) THEN 'missing_original_evidence'
       WHEN v_payload IS NULL THEN 'missing_or_conflicting_source_evidence' ELSE 'source_prepared' END;
     INSERT INTO private.net_eu_engine1_adapter_evidence(country,domain,gers_id,source_release,source_page,state,payload,reason)
       VALUES(c,v_domain,v_gers,rel,page_no,v_state,v_payload,v_reason);
     v_n:=v_n+1;
   ELSE
     -- Do not overwrite or reactivate prior evidence. Across releases, an
     -- identical DE observation differs only in the release label.
     v_state:=v_existing.state;
     IF v_state='prepared' AND (v_payload IS NULL OR q.state='held'
       OR (v_existing.payload-'source_release') IS DISTINCT FROM (v_payload-'source_release')) THEN
       v_state:='held';
       UPDATE private.net_eu_engine1_adapter_evidence SET state='held',reason='later_evidence_hold'
         WHERE (country,domain,gers_id)=(c,v_domain,v_gers);
     END IF;
   END IF;
   IF v_state='held' THEN
     UPDATE private.net_eu_engine1_queue SET state='held',disposition='adapter_evidence_hold'
       WHERE (country,domain,gers_id)=(c,v_domain,v_gers) AND state='awaiting_adapter';
   END IF;
 END LOOP;
 -- C1 can hold identities that were absent from the current eligible set.
 -- Reflect such holds in their durable evidence without deleting it.
 UPDATE private.net_eu_engine1_adapter_evidence e SET state='held',reason='queue_held'
   FROM private.net_eu_engine1_queue qr
   WHERE (e.country,e.domain,e.gers_id)=(qr.country,qr.domain,qr.gers_id)
     AND e.state='prepared' AND qr.state='held';
 RETURN jsonb_build_object('replayed',false,'new_evidence',v_n,'c1',v_result,'national_writes',0,'published',0);
END;
$$;

-- New intake must use the paired wrapper. A direct C1 manifest without
-- durable first-window evidence may be reconciled, but cannot be routed.
CREATE OR REPLACE FUNCTION private.net_eu_engine1_route_reason(p_country text,p_domain text,p_gers uuid)
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path TO '' AS $$
DECLARE v_reason text;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM private.net_eu_engine1_queue q
   WHERE (q.country,q.domain,q.gers_id)=(p_country,p_domain,p_gers) AND q.state='awaiting_adapter') THEN
   RETURN 'queue_held';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM private.net_eu_engine1_adapter_evidence e
   JOIN private.net_eu_engine1_queue q USING(country,domain,gers_id)
   WHERE (e.country,e.domain,e.gers_id)=(p_country,p_domain,p_gers)
     AND e.state='prepared' AND (e.source_release,e.source_page)=(q.first_release,q.first_page)) THEN
   RETURN 'adapter_evidence_missing';
 END IF;
 SELECT disposition INTO STRICT v_reason FROM private.net_de_overture1_reconcile(ARRAY[p_domain]);
 IF v_reason<>'net_new_domain' THEN RETURN v_reason; END IF;
 IF EXISTS(SELECT 1 FROM private.net_it_overture_provenance WHERE overture_gers_id::text=p_gers::text)
  OR EXISTS(SELECT 1 FROM private.net_ro_overture_leads WHERE gers_id::text=p_gers::text)
  OR EXISTS(SELECT 1 FROM private.net_de_overture_leads WHERE gers_id::text=p_gers::text) THEN
   RETURN 'national_gers_hold';
 END IF;
 RETURN 'net_new_domain';
END;
$$;

-- A fenced, maintenance-only read of the prepared native contract.
-- D2.B must use this within an atomic native handoff. This result is NOT
-- authorization to fetch websites or call a native RPC out of transaction.
CREATE FUNCTION private.net_eu_engine1_prepare_handoff(p_token uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=''
AS $$
DECLARE v jsonb; e private.net_eu_engine1_adapter_evidence%ROWTYPE;
BEGIN
 v:=private.net_eu_engine1_route_validate(p_token);
 IF v->>'status'<>'validated_only' THEN RETURN v; END IF;
 SELECT * INTO STRICT e FROM private.net_eu_engine1_adapter_evidence
   WHERE (country,domain,gers_id)=(v->>'country',v#>>'{pointer,domain}',(v#>>'{pointer,gers_id}')::uuid);
 IF e.state<>'prepared' OR NOT private.net_eu_engine1_check_native_payload(v->'pointer',e.payload) THEN
   RAISE EXCEPTION 'D2: durable evidence mismatch';
 END IF;
 RETURN jsonb_build_object('status','prepared_only','token',p_token,'country',e.country,
   'source_release',e.source_release,'native_payload',e.payload,
   'requires_atomic_handoff',true,'national_writes',0,'published',0);
END;
$$;
REVOKE ALL ON FUNCTION private.net_eu_engine1_native_category(text),
 private.net_eu_engine1_check_native_payload(jsonb,jsonb),
 private.net_eu_engine1_stage_adapter_window(jsonb,boolean),
 private.net_eu_engine1_route_reason(text,text,uuid),
 private.net_eu_engine1_prepare_handoff(uuid)
 FROM PUBLIC,anon,authenticated,service_role;
