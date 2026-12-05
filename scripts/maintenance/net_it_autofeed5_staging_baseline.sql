-- AUTOFEED5.C2: minimal definition-only baseline recovery candidate.
-- NOT a historical migration. STAGING ONLY, after trusted identity/manifest checks.
-- Caller must supply an atomic transaction. Offline CI is the only executor here.
-- Source: immutable repo policy DDL c69c5f45... and read-only production catalog,
-- verified 2026-12-05. No production rows, sources, owner identities or checkpoints.
-- Existing tables and policies must remain untouched. Fail on any partial recovery.
SET LOCAL search_path = public, pg_catalog;

DO $guard$
DECLARE
 t record;
 rel oid;
 cols text;
 cons text;
BEGIN
 IF current_user <> 'postgres' THEN RAISE EXCEPTION 'expected maintenance role'; END IF;
 IF to_regclass('private.net_it_seed1_policy') IS NOT NULL OR EXISTS(
   SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname IN ('private','public')
     AND (p.proname LIKE 'net_it_seed1_%' OR p.proname LIKE 'net_it_autofeed%')
 ) THEN RAISE EXCEPTION 'unexpected existing IT baseline'; END IF;
 FOR t IN SELECT * FROM (VALUES
 ('private.net_it_seed1_index_sources','ce4404b6b61e3d00ec5384984c2077fa','583800e5b86125ef3f71d924795f2056'),
 ('private.net_it_seed1_domains','625983503bba5397b87b98dcc9cbb0b4','e0f9ed48c2432900e46c33ad34c989ea'),
 ('private.net_it_overture_provenance','14ef8f20b9248460638c3b4d95430ba3','b2c66a00b5064fd1811a941c414f10e7'),
 ('private.network_web_research_seeds','635c77e5208f200aab9c356ab2863ed6','56d18f0f24d669ef1a8cfe39faec1484')
 ) AS x(name,cols_hash,cons_hash)
 LOOP
  rel := to_regclass(t.name);
  IF rel IS NULL OR NOT EXISTS(
   SELECT 1 FROM pg_class WHERE oid=rel AND relkind='r'
     AND relrowsecurity AND pg_get_userbyid(relowner)='postgres'
  ) THEN RAISE EXCEPTION 'missing or unsafe prerequisite: %', t.name; END IF;
  SELECT md5(coalesce(string_agg(format('%s:%s:%s:%s',a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,coalesce(pg_get_expr(d.adbin,d.adrelid),'')), '|' ORDER BY a.attnum),''))
    INTO cols FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum
    WHERE a.attrelid=rel AND a.attnum>0 AND NOT a.attisdropped;
  SELECT md5(coalesce(string_agg(conname||':'||pg_get_constraintdef(oid), '|' ORDER BY conname),''))
    INTO cons FROM pg_constraint WHERE conrelid=rel;
  IF cols<>t.cols_hash OR cons<>t.cons_hash THEN RAISE EXCEPTION 'prerequisite schema drift: %',t.name; END IF;
  IF has_table_privilege('anon',rel,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
    OR has_table_privilege('authenticated',rel,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
  THEN RAISE EXCEPTION 'prerequisite ACL drift: %',t.name; END IF;
  IF t.name IN ('private.net_it_seed1_index_sources','private.net_it_seed1_domains')
    AND has_table_privilege('service_role',rel,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
  THEN RAISE EXCEPTION 'unexpected service table access: %',t.name; END IF;
 END LOOP;
 IF NOT has_schema_privilege('service_role','private','USAGE') THEN RAISE EXCEPTION 'missing service schema usage'; END IF;
 FOR t IN SELECT * FROM (VALUES
   ('public.network_companies','website_domain','text'),
   ('public.network_company_discovery_candidates','canonical_domain','text'),
   ('public.network_netfast3_suppressed_domains','domain','text'),
   ('auth.users','id','uuid')
 ) AS x(name,col,typ)
 LOOP
  IF NOT EXISTS(SELECT 1 FROM pg_attribute a
   WHERE a.attrelid=to_regclass(t.name) AND a.attname=t.col
     AND NOT a.attisdropped AND format_type(a.atttypid,a.atttypmod)=t.typ)
  THEN RAISE EXCEPTION 'missing dedup or identity dependency: %',t.name; END IF;
 END LOOP;
 IF EXISTS(SELECT 1 FROM private.net_it_seed1_index_sources)
   OR EXISTS(SELECT 1 FROM private.net_it_seed1_domains)
   OR EXISTS(SELECT 1 FROM private.net_it_overture_provenance)
 THEN RAISE EXCEPTION 'staging intake registries are not empty'; END IF;
END $guard$;

CREATE TABLE private.net_it_seed1_policy (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 enabled boolean NOT NULL DEFAULT false,
 authorized_by uuid REFERENCES auth.users(id),
 authorized_at timestamptz,
 expires_at timestamptz,
 daily_crawl_cap integer NOT NULL DEFAULT 1000
   CHECK(daily_crawl_cap BETWEEN 1 AND 5000),
 owner_note text,
 updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO private.net_it_seed1_policy(singleton,enabled)
VALUES(true,false);
ALTER TABLE private.net_it_seed1_policy ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.net_it_seed1_policy FROM PUBLIC,anon,authenticated,service_role;
ALTER TABLE private.net_it_seed1_policy OWNER TO postgres;

CREATE FUNCTION private.net_it_seed1_policy_active()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT coalesce((SELECT p.enabled AND p.authorized_by IS NOT NULL
   AND p.expires_at IS NOT NULL AND p.expires_at>now()
   FROM private.net_it_seed1_policy p WHERE p.singleton),false);
$function$;

CREATE FUNCTION private.net_it_seed1_stage_impl(p_source_id uuid, p_items jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
 v_source private.net_it_seed1_index_sources%rowtype;
 v_received integer;
 v_valid integer;
 v_known integer;
 v_inserted integer;
 v_proofs integer;
 v_auto boolean;
 v_queue integer;
 v_today integer;
 v_audit text;
 v_release text;
 v_after text;
BEGIN
 IF NOT private.net_it_seed1_policy_active() THEN
  RAISE EXCEPTION 'Site discovery is not authorized' USING ERRCODE='42501';
 END IF;
 SELECT * INTO v_source FROM private.net_it_seed1_index_sources
  WHERE id=p_source_id AND enabled FOR UPDATE;
 IF NOT FOUND THEN
  RAISE EXCEPTION 'Unknown or disabled index page' USING ERRCODE='22023';
 END IF;
 IF p_items IS NULL OR jsonb_typeof(p_items)<>'array'
    OR jsonb_array_length(p_items)>1000 THEN
  RAISE EXCEPTION 'At most 1000 domains per index page' USING ERRCODE='22023';
 END IF;
 v_received := jsonb_array_length(p_items);
 v_auto := v_source.source_url = 'https://docs.overturemaps.org/guides/places/#sss-autofeed-v1';
 IF v_auto THEN
  IF v_source.added_by IS NULL OR v_source.source_kind <> 'other'
    OR v_received NOT BETWEEN 1 AND least(250,v_source.max_links) THEN
   RAISE EXCEPTION 'Invalid authorized autofeed source or bounded lot' USING ERRCODE='22023';
  END IF;
  IF EXISTS (
   SELECT 1 FROM jsonb_array_elements(p_items) i
   WHERE NOT coalesce(
     (i->>'domain') ~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?[.][a-z]{2,24}$'
     AND (i->>'domain') !~ '(legno|infissi|serrament|falegnam|ferrament|autoofficina|porte-corazzate)'
     AND (i->>'domain') NOT IN ('facebook.com','linkedin.com','instagram.com','youtube.com','google.com','google.it','paginegialle.it','europages.com','kompass.com','wordpress.com','wixsite.com','blogspot.com','goo.gl','bit.ly','tinyurl.com','t.co','lnkd.in','ow.ly','cutt.ly','rb.gy','linktr.ee')
     AND (i->>'url') = 'https://' || (i->>'domain') || '/'
     AND (i->>'source_license') = 'CDLA-Permissive-2.0'
     AND (i->>'release') ~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}[.][0-9]+$'
     AND (i->>'gers_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     AND (i->>'evidence') ~ '^https://github[.]com/ctimaru/steel-sales-ai/blob/[0-9a-f]{40}/services/worker/audits/[A-Za-z0-9_.-]+[.]csv$'
     AND (i->>'region_bucket') IN ('nord_ovest','lombardia','nord_est','emilia_romagna','toscana_umbria_marche','lazio_abruzzo_molise','campania_puglia','basilicata_calabria','sicilia','sardegna','bergamo_tile','brescia_tile','milano_tile','monza_brianza_tile','lecco_tile')
     AND (i->>'taxonomy') IN ('metal_fabricator','iron_fabricator','steel_fabricator','welder','laser_cutting_service','sheet_metal_contractor','sheet_metal_fabricator','machine_shop','industrial_equipment_manufacturer','machinery_and_tool_manufacturer','turnery','metal_supplier'),false)
   ) OR (SELECT count(DISTINCT i->>'domain') FROM jsonb_array_elements(p_items) i) <> v_received THEN
   RAISE EXCEPTION 'Invalid or duplicate autofeed provenance' USING ERRCODE='22023';
  END IF;
  IF (SELECT count(DISTINCT i->>'evidence') FROM jsonb_array_elements(p_items) i)<>1
   OR (SELECT count(DISTINCT i->>'release') FROM jsonb_array_elements(p_items) i)<>1 THEN
   RAISE EXCEPTION 'Mixed audit checkpoint' USING ERRCODE='22023';
  END IF;
  SELECT min(i->>'evidence'),min(i->>'release'),max((i->>'domain') COLLATE "C")
    INTO v_audit,v_release,v_after FROM jsonb_array_elements(p_items) i;
  IF v_source.last_result #>> '{autofeed_checkpoint,audit_url}' = v_audit
     AND v_source.last_result #>> '{autofeed_checkpoint,release}' = v_release THEN
   v_after := greatest(v_after COLLATE "C",
     (v_source.last_result #>> '{autofeed_checkpoint,after_domain}') COLLATE "C");
  END IF;
  SELECT count(*) INTO v_queue FROM private.net_it_seed1_domains WHERE status IN ('staged','claimed');
  SELECT count(*) INTO v_today FROM private.net_it_seed1_domains
    WHERE source_id=p_source_id AND staged_at >= (date_trunc('day',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC');
  IF v_queue>=100 OR v_today+v_received>3000 OR v_queue+v_received>500 THEN
   RETURN jsonb_build_object('contract','net-it-autofeed-stage-v1','status','capacity_hold',
    'received',0,'staged',0,'already_known',0,'published',0);
  END IF;
 END IF;

 WITH incoming AS (
  SELECT DISTINCT ON (d) d AS domain,u AS proposed_url,e AS evidence_url
  FROM (
   SELECT lower(btrim(i->>'domain')) d,btrim(i->>'url') u,
          left(btrim(coalesce(i->>'evidence',v_source.source_url)),2000) e
   FROM jsonb_array_elements(p_items) i
  ) x
  WHERE d ~ '^[a-z0-9]([a-z0-9.-]{0,251}[a-z0-9])?[.][a-z]{2,24}$'
    AND u ~* '^https://' AND char_length(u)<=2000
    AND lower(split_part(split_part(u,'/',3),':',1)) IN (d,'www.'||d)
  ORDER BY d
 ), fresh AS (
  SELECT n.* FROM incoming n
  WHERE NOT EXISTS(SELECT 1 FROM public.network_companies c
                   WHERE lower(btrim(c.website_domain))=n.domain)
    AND NOT EXISTS(SELECT 1 FROM public.network_company_discovery_candidates c
                   WHERE lower(btrim(c.canonical_domain))=n.domain)
    AND NOT EXISTS(SELECT 1 FROM private.network_web_research_seeds s
                   WHERE lower(btrim(s.canonical_domain))=n.domain)
    AND NOT EXISTS(SELECT 1 FROM public.network_netfast3_suppressed_domains s
                   WHERE s.domain=n.domain)
    AND NOT EXISTS(SELECT 1 FROM private.net_it_seed1_domains q
                   WHERE q.domain=n.domain)
 ), ins AS (
  INSERT INTO private.net_it_seed1_domains(domain,proposed_url,source_id,evidence_url)
  SELECT domain,proposed_url,p_source_id,evidence_url FROM fresh
  ON CONFLICT(domain) DO NOTHING RETURNING domain
 ), proofs AS (
  INSERT INTO private.net_it_overture_provenance(
    source_id,domain,overture_gers_id,dataset_release,source_license,regional_bucket,place_taxonomy,source_audit_url)
  SELECT p_source_id,ins.domain,(i->>'gers_id')::uuid,i->>'release',i->>'source_license',
         i->>'region_bucket',i->>'taxonomy',i->>'evidence'
  FROM ins JOIN jsonb_array_elements(p_items) i ON i->>'domain'=ins.domain
  WHERE v_auto
  RETURNING 1
 )
 SELECT (SELECT count(*) FROM incoming),(SELECT count(*) FROM ins),(SELECT count(*) FROM proofs)
 INTO v_valid,v_inserted,v_proofs;
 IF v_auto AND v_proofs<>v_inserted THEN
  RAISE EXCEPTION 'Autofeed provenance mismatch';
 END IF;
 v_known := v_valid-v_inserted;

 UPDATE private.net_it_seed1_index_sources
 SET last_result=jsonb_build_object('at',now(),'received',v_received,
   'valid',v_valid,'already_known',v_known,'staged',v_inserted)
   || CASE WHEN v_auto THEN jsonb_build_object('autofeed_checkpoint',
       jsonb_build_object('audit_url',v_audit,'release',v_release,'after_domain',v_after))
      ELSE '{}'::jsonb END
 WHERE id=p_source_id;
 IF v_auto THEN
  RETURN jsonb_build_object('contract','net-it-autofeed-stage-v1','status','ok',
    'received',v_received,'valid',v_valid,'already_known',v_known,'staged',v_inserted,'published',0);
 END IF;
 RETURN jsonb_build_object('contract','net-it-seed1-stage-v1',
  'received',v_received,'valid',v_valid,'already_known',v_known,
  'staged',v_inserted,'published',0);
END
$function$;

CREATE FUNCTION public.net_it_autofeed_stage(p_source_id uuid, p_items jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE v_result jsonb;
BEGIN
 IF current_user <> 'service_role' THEN
  RAISE EXCEPTION 'Backend service role required' USING ERRCODE='42501';
 END IF;
 v_result := private.net_it_seed1_stage_impl(p_source_id,p_items);
 IF v_result->>'contract' IS DISTINCT FROM 'net-it-autofeed-stage-v1' THEN
  RAISE EXCEPTION 'Authorized autofeed source required' USING ERRCODE='42501';
 END IF;
 RETURN v_result;
END;
$function$;

REVOKE ALL ON FUNCTION private.net_it_seed1_policy_active() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION private.net_it_seed1_stage_impl(uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.net_it_autofeed_stage(uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.net_it_seed1_stage_impl(uuid,jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.net_it_autofeed_stage(uuid,jsonb) TO service_role;

DO $verify$
DECLARE
 t record;
 f oid;
BEGIN
 FOR t IN SELECT * FROM (VALUES
 ('private.net_it_seed1_policy_active()','8e854eceb6a6b340a9d0d17b678e5884',true,false),
 ('private.net_it_seed1_stage_impl(uuid,jsonb)','c07034db4585993653aaa59cda5e3407',true,true),
 ('public.net_it_autofeed_stage(uuid,jsonb)','8ea1e7f6a60c928efc5a24fe971950b6',false,true)
 ) AS x(signature,definition_hash,definer,service_execute)
 LOOP
  f:=to_regprocedure(t.signature);
  IF f IS NULL OR md5(pg_get_functiondef(f))<>t.definition_hash
    OR NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=f AND prosecdef=t.definer AND pg_get_userbyid(proowner)='postgres')
    OR has_function_privilege('anon',f,'execute') OR has_function_privilege('authenticated',f,'execute')
    OR has_function_privilege('service_role',f,'execute') IS DISTINCT FROM t.service_execute
  THEN RAISE EXCEPTION 'restored routine mismatch: %',t.signature; END IF;
 END LOOP;
 IF (SELECT count(*) FROM private.net_it_seed1_policy)<>1
   OR NOT EXISTS(SELECT 1 FROM private.net_it_seed1_policy WHERE singleton AND NOT enabled
      AND authorized_by IS NULL AND authorized_at IS NULL AND expires_at IS NULL)
   OR private.net_it_seed1_policy_active()
   OR NOT EXISTS(SELECT 1 FROM pg_class WHERE oid='private.net_it_seed1_policy'::regclass
      AND relrowsecurity AND pg_get_userbyid(relowner)='postgres')
   OR has_table_privilege('anon','private.net_it_seed1_policy','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
   OR has_table_privilege('authenticated','private.net_it_seed1_policy','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
   OR has_table_privilege('service_role','private.net_it_seed1_policy','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
 THEN RAISE EXCEPTION 'inert policy contract failed'; END IF;
 RAISE NOTICE 'AUTOFEED5_STAGING_BASELINE_DEFINITIONS_PASS';
END $verify$;
