-- GEO3 / SITUAS recovery CANDIDATE. Requires a separate qualified OPS1 recovery operation.
-- Do not run this as an ordinary migration or as ad hoc SQL in production.
-- A forward repair restores the previous reference, not the migration ledger.
-- Keep the newer batch receipt, 27 archived images, source guard and monotonic activation gate.
DO $geo3_restore$
DECLARE
  v_batch public.network_it_istat_import_batches%rowtype;
  v_digest text;
  v_reader_digest text;
BEGIN
  IF session_user <> 'postgres' THEN RAISE EXCEPTION 'OPS1 maintenance role required' USING ERRCODE='42501'; END IF;
  PERFORM set_config('lock_timeout','3s',true);
  -- Fail fast if an active maintenance or crawler transaction holds any required writer lock.
  IF NOT pg_try_advisory_xact_lock(hashtext('NETUX3A_ISTAT_ACTIVATION')) THEN
    RAISE EXCEPTION 'ISTAT reference activation busy';
  END IF;
  LOCK TABLE public.network_it_municipalities, public.network_it_istat_import_batches,
    public.network_it_istat_import_staging, public.network_company_discovery_candidates,
    public.network_facilities, public.network_it_facility_geo_reviews,
    public.network_it_geo_evidence_candidates, public.network_neteima2_provisional_geo,
    private.net_it_region_official_locality_observations, private.net_it_region_geo_auto_ledger
    IN SHARE ROW EXCLUSIVE MODE NOWAIT;


  LOCK TABLE private.net_geo3_istat_reference_history IN SHARE ROW EXCLUSIVE MODE NOWAIT;
  SELECT * INTO STRICT v_batch FROM public.network_it_istat_import_batches
    WHERE status='activated' AND reference_date=date '2026-12-26'
      AND source_url='https://situas.istat.it/web/#/home/piu-consultati?id=61&dateFrom=2026-12-26'
      AND file_sha256='7c690fc2e56117195a4bcc84a12016e9f1b8c647f100b303135b33842ba117e4';
  IF v_batch.activated_at IS NULL THEN RAISE EXCEPTION 'Missing cutover receipt'; END IF;
  SELECT md5(string_agg(n.nspname||'.'||p.proname||'|'||pg_get_function_identity_arguments(p.oid)||'|'||md5(pg_get_functiondef(p.oid)),E'\n'
      ORDER BY n.nspname||'.'||p.proname,pg_get_function_identity_arguments(p.oid))) INTO v_reader_digest
  FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname IN ('public','private') AND p.prokind='f'
    AND (p.prosrc ILIKE '%network_it_municipalities%' OR p.prosrc ILIKE '%crawl_it4_match_municipality%');
  IF v_reader_digest IS DISTINCT FROM '11247d17c060b4fa3400e2e64238020e' THEN
    RAISE EXCEPTION 'Reader drift: requalify recovery';
  END IF;
  -- No later reference or mutation may be overwritten by this recovery.
  IF (SELECT count(*) FROM public.network_it_municipalities)<>7894
    OR (SELECT count(*) FROM private.net_geo3_istat_reference_history WHERE activated_batch_id=v_batch.id)<>27
    OR (SELECT count(*) FROM public.network_it_istat_import_staging WHERE batch_id=v_batch.id)<>7894
    OR EXISTS(SELECT 1 FROM public.network_it_municipalities m WHERE NOT m.is_current
      OR m.reference_date<>v_batch.reference_date OR m.source_url<>v_batch.source_url)
    OR EXISTS(SELECT 1 FROM public.network_it_municipalities m
       LEFT JOIN public.network_it_istat_import_staging s ON s.batch_id=v_batch.id AND s.istat_code=m.istat_code
       WHERE s.istat_code IS NULL OR (m.municipality_name,m.municipality_normalized,m.province_code,m.province_name,m.region_code,m.region_name)
       IS DISTINCT FROM (s.municipality_name,s.municipality_normalized,s.province_code,s.province_name,s.region_code,s.region_name))
    OR EXISTS(SELECT 1 FROM private.net_geo3_istat_reference_history h JOIN public.network_it_municipalities m ON m.istat_code=h.istat_code
       WHERE h.activated_batch_id=v_batch.id AND (h.original_created_at<>m.created_at OR NOT h.original_is_current
          OR h.reference_date<>date '2026-02-21'
          OR h.source_url<>'https://www.istat.it/storage/codici-unita-amministrative/Elenco-comuni-italiani.xlsx'))
    THEN RAISE EXCEPTION 'Reference or historical image changed: requalify recovery';
  END IF;
  SELECT md5(string_agg(concat_ws('|',istat_code,municipality_name,province_code,region_code,province_name),E'\n' ORDER BY istat_code))
    INTO v_digest FROM public.network_it_municipalities WHERE is_current;
  IF v_digest IS DISTINCT FROM 'cd6bb60bd6af5cea97327fb22ab245ea' THEN RAISE EXCEPTION 'Current reference fingerprint mismatch'; END IF;

  -- Recovery only before any new affected evidence. The one original Masainas chain
  -- must still be linked, otherwise stop rather than rewrite any company record.
  IF (SELECT count(*) FROM private.net_it_region_official_locality_observations o JOIN private.net_geo3_istat_reference_history h
        ON h.activated_batch_id=v_batch.id AND lower(btrim(o.city))=lower(h.municipality_name) AND o.province_code=h.province_code)<>1
    OR EXISTS(SELECT 1 FROM private.net_it_region_official_locality_observations o JOIN private.net_geo3_istat_reference_history h
        ON h.activated_batch_id=v_batch.id JOIN public.network_it_municipalities m ON m.istat_code=h.istat_code
        WHERE lower(btrim(o.city))=lower(m.municipality_name) AND o.province_code=m.province_code)
    OR (SELECT count(*) FROM private.net_it_region_geo_auto_ledger l JOIN private.net_geo3_istat_reference_history h
        ON h.activated_batch_id=v_batch.id AND l.istat_code=h.istat_code)<>1
    OR (SELECT count(*) FROM private.net_it_region_geo_auto_ledger l JOIN private.net_geo3_istat_reference_history h
        ON h.activated_batch_id=v_batch.id AND l.istat_code=h.istat_code
        JOIN public.network_facilities f ON f.id=l.facility_id AND f.company_id=l.company_id
        WHERE f.archived_at IS NULL AND LOWER(btrim(l.city))=lower(h.municipality_name) AND l.province_code=h.province_code
          AND EXISTS(SELECT 1 FROM private.net_it_region_official_locality_observations o WHERE o.company_id=l.company_id
             AND lower(btrim(o.city))=lower(btrim(l.city)) AND o.province_code=l.province_code))<>1
    OR EXISTS(SELECT 1 FROM public.network_it_facility_geo_reviews g JOIN private.net_geo3_istat_reference_history h
        ON h.activated_batch_id=v_batch.id AND g.proposed_istat_code=h.istat_code)
    OR EXISTS(SELECT 1 FROM public.network_it_geo_evidence_candidates g JOIN private.net_geo3_istat_reference_history h
        ON h.activated_batch_id=v_batch.id AND g.istat_code=h.istat_code)
    OR EXISTS(SELECT 1 FROM public.network_neteima2_provisional_geo g JOIN private.net_geo3_istat_reference_history h
        ON h.activated_batch_id=v_batch.id AND g.istat_code=h.istat_code)
    OR EXISTS(SELECT 1 FROM public.network_facilities f JOIN private.net_geo3_istat_reference_history h ON h.activated_batch_id=v_batch.id
        JOIN public.network_it_municipalities m ON m.istat_code=h.istat_code
        WHERE f.country_code='IT' AND f.region=m.region_name
          AND lower(btrim(f.city)) IN (lower(h.municipality_name),lower(m.municipality_name))
          AND (f.created_at>=v_batch.activated_at OR f.updated_at>=v_batch.activated_at
            OR (f.archived_at IS NULL AND h.municipality_name<>m.municipality_name)))
    OR EXISTS(SELECT 1 FROM public.network_company_discovery_candidates c
        CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(c.facility_candidates)='array'
           THEN c.facility_candidates ELSE '[]'::jsonb END) place(loc)
        JOIN private.net_geo3_istat_reference_history h ON h.activated_batch_id=v_batch.id
        JOIN public.network_it_municipalities m ON m.istat_code=h.istat_code
        WHERE c.country_code='IT' AND ((lower(btrim(place.loc->>'city'))=lower(h.municipality_name) AND place.loc->>'province_code'=h.province_code)
          OR (lower(btrim(place.loc->>'city'))=lower(m.municipality_name) AND place.loc->>'province_code'=m.province_code)))
    THEN RAISE EXCEPTION 'Affected evidence or facility changed: recovery stopped' USING ERRCODE='22023';
  END IF;

  -- Restore current reference values and the original source metadata, not record IDs
  -- or business data. Record this as a separate forward repair and retain the prior batch.
  UPDATE public.network_it_municipalities SET reference_date=date '2026-02-21',
    source_url='https://www.istat.it/storage/codici-unita-amministrative/Elenco-comuni-italiani.xlsx'
    WHERE is_current;
  UPDATE public.network_it_municipalities m SET
    municipality_name=h.municipality_name,municipality_normalized=h.municipality_normalized,
    province_code=h.province_code,province_name=h.province_name,region_code=h.region_code,region_name=h.region_name
    FROM private.net_geo3_istat_reference_history h WHERE h.activated_batch_id=v_batch.id AND h.istat_code=m.istat_code;
  SELECT md5(string_agg(concat_ws('|',istat_code,municipality_name,province_code,region_code,province_name),E'\n' ORDER BY istat_code))
    INTO v_digest FROM public.network_it_municipalities WHERE is_current;
  IF v_digest IS DISTINCT FROM 'bde03e759770e8dd9cf2fd226efd153d'
       OR (SELECT count(*) FROM public.network_it_municipalities WHERE is_current)<>7894
       OR EXISTS(SELECT 1 FROM private.net_geo3_istat_reference_history h JOIN public.network_it_municipalities m ON m.istat_code=h.istat_code
          WHERE h.activated_batch_id=v_batch.id AND
           (m.municipality_name,m.municipality_normalized,m.province_code,m.province_name,m.region_code,m.region_name,m.reference_date,m.source_url,m.created_at,m.is_current)
             IS DISTINCT FROM (h.municipality_name,h.municipality_normalized,h.province_code,h.province_name,h.region_code,h.region_name,h.reference_date,h.source_url,h.original_created_at,h.original_is_current))
       THEN RAISE EXCEPTION 'Restored reference verification failed';
  END IF;
  CREATE TABLE private.net_geo3_istat_reference_restore_receipts(
    restored_batch_id uuid PRIMARY KEY REFERENCES public.network_it_istat_import_batches(id) ON DELETE RESTRICT,
    restored_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    restored_reference_digest text NOT NULL CHECK(restored_reference_digest='bde03e759770e8dd9cf2fd226efd153d')
  );
  ALTER TABLE private.net_geo3_istat_reference_restore_receipts ENABLE ROW LEVEL SECURITY;
  REVOKE ALL ON private.net_geo3_istat_reference_restore_receipts FROM PUBLIC,anon,authenticated,service_role;
  INSERT INTO private.net_geo3_istat_reference_restore_receipts(restored_batch_id,restored_reference_digest) VALUES(v_batch.id,v_digest);
END
$geo3_restore$;
