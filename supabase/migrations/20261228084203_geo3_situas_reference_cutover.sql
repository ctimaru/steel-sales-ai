-- GEO3 / SITUAS reference 2026-12-26: replayable schema and exact production cutover.
-- This version is NOT registered or approved for production APPLY by the existence of this file.
-- No company/facility/evidence rows are changed; historical labels are not new aliases.
-- Source: ISTAT SITUAS report 61, dated capture, CC BY 4.0, SHA-256 7c690fc2e56117195a4bcc84a12016e9f1b8c647f100b303135b33842ba117e4.
-- Single DO is atomic even when the caller uses autocommit. No service-facing grants are added.
DO $geo3_cutover$
DECLARE
  v_plan jsonb;
  v_empty_replay boolean;
  v_batch uuid;
  v_receipt jsonb;
  v_old_count bigint;
  v_actual_digest text;
BEGIN
  IF session_user <> 'postgres' OR current_user <> 'postgres' THEN RAISE EXCEPTION 'OPS1 maintenance role required' USING ERRCODE='42501'; END IF;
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

  -- Fresh database replay installs the real durable schema and guarded routine.
  -- No fabricated reference or migration-history entry, and no data cutover on an empty
  -- reference. A populated or partially initialized database must satisfy the exact
  -- historic production preflight. OPS1 separately requires that preflight before PLAN.
  v_empty_replay := NOT EXISTS (SELECT 1 FROM public.network_it_municipalities)
    AND NOT EXISTS (SELECT 1 FROM public.network_it_istat_import_batches)
    AND NOT EXISTS (SELECT 1 FROM public.network_it_istat_import_staging)
    AND NOT EXISTS (SELECT 1 FROM public.network_it_facility_geo_reviews)
    AND NOT EXISTS (SELECT 1 FROM public.network_it_geo_evidence_candidates)
    AND NOT EXISTS (SELECT 1 FROM public.network_neteima2_provisional_geo)
    AND NOT EXISTS (SELECT 1 FROM private.net_it_region_official_locality_observations)
    AND NOT EXISTS (SELECT 1 FROM private.net_it_region_geo_auto_ledger);
  IF NOT v_empty_replay THEN
  -- Revalidate the exact comparison and actual dependency footprint under the lock.
WITH delta(code, old_city, old_province, new_city, new_province, region_code, province_name) AS (VALUES
    ('004133', 'Montà', 'CN', 'Montà d''Alba', 'CN', '01', 'Cuneo'),
    ('006027', 'Camino', 'AL', 'Camino Monferrato', 'AL', '01', 'Alessandria'),
    ('008063', 'Vallecrosia', 'IM', 'Vallecrosia al mare', 'IM', '07', 'Imperia'),
    ('119001', 'Buggerru', 'CI', 'Buggerru', 'SU', '20', 'Sulcis Iglesiente'),
    ('119002', 'Calasetta', 'CI', 'Calasetta', 'SU', '20', 'Sulcis Iglesiente'),
    ('119003', 'Carbonia', 'CI', 'Carbonia', 'SU', '20', 'Sulcis Iglesiente'),
    ('119004', 'Carloforte', 'CI', 'Carloforte', 'SU', '20', 'Sulcis Iglesiente'),
    ('119005', 'Domusnovas', 'CI', 'Domusnovas', 'SU', '20', 'Sulcis Iglesiente'),
    ('119006', 'Fluminimaggiore', 'CI', 'Fluminimaggiore', 'SU', '20', 'Sulcis Iglesiente'),
    ('119007', 'Giba', 'CI', 'Giba', 'SU', '20', 'Sulcis Iglesiente'),
    ('119008', 'Gonnesa', 'CI', 'Gonnesa', 'SU', '20', 'Sulcis Iglesiente'),
    ('119009', 'Iglesias', 'CI', 'Iglesias', 'SU', '20', 'Sulcis Iglesiente'),
    ('119010', 'Masainas', 'CI', 'Masainas', 'SU', '20', 'Sulcis Iglesiente'),
    ('119011', 'Musei', 'CI', 'Musei', 'SU', '20', 'Sulcis Iglesiente'),
    ('119012', 'Narcao', 'CI', 'Narcao', 'SU', '20', 'Sulcis Iglesiente'),
    ('119013', 'Nuxis', 'CI', 'Nuxis', 'SU', '20', 'Sulcis Iglesiente'),
    ('119014', 'Perdaxius', 'CI', 'Perdaxius', 'SU', '20', 'Sulcis Iglesiente'),
    ('119015', 'Piscinas', 'CI', 'Piscinas', 'SU', '20', 'Sulcis Iglesiente'),
    ('119016', 'Portoscuso', 'CI', 'Portoscuso', 'SU', '20', 'Sulcis Iglesiente'),
    ('119017', 'San Giovanni Suergiu', 'CI', 'San Giovanni Suergiu', 'SU', '20', 'Sulcis Iglesiente'),
    ('119018', 'Santadi', 'CI', 'Santadi', 'SU', '20', 'Sulcis Iglesiente'),
    ('119019', 'Sant''Anna Arresi', 'CI', 'Sant''Anna Arresi', 'SU', '20', 'Sulcis Iglesiente'),
    ('119020', 'Sant''Antioco', 'CI', 'Sant''Antioco', 'SU', '20', 'Sulcis Iglesiente'),
    ('119021', 'Tratalias', 'CI', 'Tratalias', 'SU', '20', 'Sulcis Iglesiente'),
    ('119022', 'Villamassargia', 'CI', 'Villamassargia', 'SU', '20', 'Sulcis Iglesiente'),
    ('119023', 'Villaperuccio', 'CI', 'Villaperuccio', 'SU', '20', 'Sulcis Iglesiente'),
    ('119024', 'Teulada', 'CI', 'Teulada', 'SU', '20', 'Sulcis Iglesiente')
), expected_readers(name) AS (VALUES
    ('private.net_geo3_national_evidence_cycle'),
    ('private.net_geo3b_official_text_cycle'),
    ('private.net_it_region_auto3_evidence_geo_publish'),
    ('private.net_it_region_auto3_postal_publish'),
    ('private.net_it_region_geo_auto_publish'),
    ('private.net_it_region_official_text_geo_publish'),
    ('private.netux3_geographic_backlog_impl'),
    ('private.netux3a_decide_facility_match_impl'),
    ('private.netux3a_reconciliation_queue_impl'),
    ('private.netux3a_stage_facility_match_impl'),
    ('private.netux3b_check_istat_before_publish'),
    ('private.netux3b_stage_geo_core'),
    ('public.crawl_it4_match_municipality'),
    ('public.crawl_it64_geographic_scale_snapshot'),
    ('public.m6_network_geo_facets'),
    ('public.m6_search_network_geo'),
    ('public.net_geo3b_contact_record'),
    ('public.net_it_piemonte2_contact_record'),
    ('public.netcompact4b_stage_canonical_geo'),
    ('public.neteima2_stage_provisional_geo'),
    ('public.netux3a_activate_istat_import')
), current_rows AS MATERIALIZED (
  SELECT * FROM public.network_it_municipalities WHERE is_current
), prospective AS MATERIALIZED (
  SELECT m.istat_code,
      coalesce(d.new_city,m.municipality_name) AS municipality_name,
      CASE WHEN d.code IS NULL THEN m.municipality_normalized ELSE lower(d.new_city) END AS municipality_normalized,
      coalesce(d.new_province,m.province_code) AS province_code,
      m.province_name,m.region_code,m.region_name,
      date '2026-12-26' AS reference_date,
      'https://situas.istat.it/web/#/home/piu-consultati?id=61&dateFrom=2026-12-26'::text AS source_url,
      m.created_at,m.is_current
  FROM current_rows m LEFT JOIN delta d ON d.code=m.istat_code
), restored AS MATERIALIZED (
  SELECT m.istat_code,
      coalesce(d.old_city,m.municipality_name) AS municipality_name,
      CASE WHEN d.code IS NULL THEN m.municipality_normalized ELSE lower(d.old_city) END AS municipality_normalized,
      coalesce(d.old_province,m.province_code) AS province_code,
      m.province_name,m.region_code,m.region_name,
      date '2026-02-21' AS reference_date,
      'https://www.istat.it/storage/codici-unita-amministrative/Elenco-comuni-italiani.xlsx'::text AS source_url,
      m.created_at,m.is_current
  FROM prospective m LEFT JOIN delta d ON d.code=m.istat_code
), row_deltas AS (
  SELECT d.code, m.istat_code IS NOT NULL AND m.municipality_name=d.old_city
    AND m.municipality_normalized=lower(d.old_city) AND m.province_code=d.old_province
    AND m.region_code=d.region_code AND m.province_name=d.province_name AS before_exact
  FROM delta d LEFT JOIN current_rows m ON m.istat_code=d.code
), keys_with_history AS (
  SELECT municipality_normalized AS city_key,province_code,istat_code FROM prospective
  UNION ALL
  SELECT lower(old_city),old_province,code FROM delta
), collisions AS (
  SELECT city_key,province_code FROM keys_with_history
  GROUP BY 1,2 HAVING count(DISTINCT istat_code)>1
), reader_inventory AS MATERIALIZED (
  SELECT n.nspname||'.'||p.proname AS name,pg_get_function_identity_arguments(p.oid) AS args,
     md5(pg_get_functiondef(p.oid)) AS body_hash
  FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname IN ('public','private') AND p.prokind='f'
    AND (p.prosrc ILIKE '%network_it_municipalities%' OR p.prosrc ILIKE '%crawl_it4_match_municipality%')
), observations AS MATERIALIZED (
  SELECT o.id,o.company_id,d.code,o.city,o.province_code
  FROM private.net_it_region_official_locality_observations o JOIN delta d
    ON lower(btrim(o.city))=lower(d.old_city) AND o.province_code=d.old_province
), old_ledger AS MATERIALIZED (
  SELECT l.company_id,l.facility_id,l.istat_code,l.city,l.province_code
  FROM private.net_it_region_geo_auto_ledger l JOIN delta d ON l.istat_code=d.code
), related_counts AS (
  SELECT
    (SELECT count(*) FROM observations) AS historical_observations,
    (SELECT count(*) FROM old_ledger) AS historical_ledger_rows,
    (SELECT count(*) FROM old_ledger l JOIN public.network_facilities f ON f.id=l.facility_id AND f.company_id=l.company_id
      WHERE f.archived_at IS NULL AND EXISTS (SELECT 1 FROM observations o
        WHERE o.company_id=l.company_id AND o.code=l.istat_code
          AND lower(btrim(o.city))=lower(btrim(l.city)) AND o.province_code=l.province_code)) AS linked_active_facility_chains,
    (SELECT count(*) FROM public.network_it_facility_geo_reviews g JOIN delta d ON g.proposed_istat_code=d.code) AS facility_reviews,
    (SELECT count(*) FROM public.network_it_geo_evidence_candidates g JOIN delta d ON g.istat_code=d.code) AS evidence_candidates,
    (SELECT count(*) FROM public.network_neteima2_provisional_geo g JOIN delta d ON g.istat_code=d.code) AS provisional_evidence,
    (SELECT count(*) FROM public.network_facilities f JOIN delta d ON lower(btrim(f.city))=lower(d.old_city)
      JOIN current_rows m ON m.istat_code=d.code AND f.region=m.region_name
      WHERE d.old_city<>d.new_city AND f.country_code='IT' AND f.archived_at IS NULL) AS active_facility_old_names
), candidate_pairs AS MATERIALIZED (
  SELECT DISTINCT c.id,d.code,
       CASE WHEN lower(btrim(place.loc->>'city'))=lower(d.old_city) AND place.loc->>'province_code'=d.old_province THEN 'before'
         ELSE 'after' END AS pair_state
  FROM public.network_company_discovery_candidates c
  CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(c.facility_candidates)='array'
     THEN c.facility_candidates ELSE '[]'::jsonb END) place(loc)
  JOIN delta d ON (lower(btrim(place.loc->>'city'))=lower(d.old_city) AND place.loc->>'province_code'=d.old_province)
    OR (lower(btrim(place.loc->>'city'))=lower(d.new_city) AND place.loc->>'province_code'=d.new_province)
  WHERE c.country_code='IT'
), checks AS (
  SELECT
    (SELECT count(*) FROM current_rows) AS current_count,
    (SELECT count(*) FROM public.network_it_municipalities) AS total_count,
    (SELECT count(DISTINCT region_code) FROM current_rows) AS regions,
    (SELECT count(*) FROM row_deltas WHERE before_exact) AS before_exact,
    (SELECT count(*) FROM delta) AS delta_count,
    (SELECT count(*) FROM current_rows WHERE municipality_normalized<>lower(btrim(regexp_replace(municipality_name,'[[:space:]]+',' ','g')))) AS normalized_mismatches,
    (SELECT count(*) FROM current_rows WHERE reference_date<>date '2026-02-21'
      OR source_url<>'https://www.istat.it/storage/codici-unita-amministrative/Elenco-comuni-italiani.xlsx') AS wrong_baseline_provenance,
    (SELECT md5(string_agg(concat_ws('|',istat_code,municipality_name,province_code,region_code,province_name),E'\n' ORDER BY istat_code)) FROM current_rows) AS current_digest,
    (SELECT md5(string_agg(concat_ws('|',istat_code,municipality_name,province_code,region_code,province_name),E'\n' ORDER BY istat_code)) FROM prospective) AS prospective_digest,
    (SELECT count(*) FROM ((SELECT * FROM current_rows EXCEPT ALL SELECT * FROM restored)
       UNION ALL (SELECT * FROM restored EXCEPT ALL SELECT * FROM current_rows)) diff) AS rollback_differences,
    (SELECT count(*) FROM collisions) AS cross_code_key_collisions,
    (SELECT count(*) FROM reader_inventory) AS reader_count,
    (SELECT count(*) FROM ((SELECT name FROM reader_inventory EXCEPT ALL SELECT name FROM expected_readers)
       UNION ALL (SELECT name FROM expected_readers EXCEPT ALL SELECT name FROM reader_inventory)) diff) AS reader_name_differences,
    (SELECT md5(string_agg(name||'|'||args||'|'||body_hash,E'\n' ORDER BY name,args)) FROM reader_inventory) AS reader_digest,
    (SELECT count(DISTINCT id) FROM candidate_pairs WHERE pair_state='before') AS discovery_candidates_old_pair,
    (SELECT count(DISTINCT id) FROM candidate_pairs WHERE pair_state='after') AS discovery_candidates_new_pair
)
SELECT jsonb_build_object(
   'contract','geo3-situas-reference-preview-v1',
   'delta',(SELECT jsonb_agg(to_jsonb(d) ORDER BY d.code) FROM delta d),
   'apply',false,
   'reference_comparison_pass',checks.current_count=7894 AND checks.total_count=7894 AND checks.regions=20
     AND checks.delta_count=27 AND checks.before_exact=27 AND checks.wrong_baseline_provenance=0
     AND checks.current_digest='bde03e759770e8dd9cf2fd226efd153d' AND checks.prospective_digest='cd6bb60bd6af5cea97327fb22ab245ea'
     AND checks.rollback_differences=0 AND checks.cross_code_key_collisions=0
     AND checks.normalized_mismatches=0
     AND checks.reader_count=21 AND checks.reader_name_differences=0
     AND checks.reader_digest='41786aca3992bc75c23811eed4008ad4',
   'historical_review_required', related_counts.historical_observations>0 OR related_counts.historical_ledger_rows>0,
   'unlinked_or_renamed_scope_present', related_counts.historical_observations<>related_counts.linked_active_facility_chains
      OR related_counts.historical_ledger_rows<>related_counts.linked_active_facility_chains
      OR related_counts.facility_reviews>0 OR related_counts.evidence_candidates>0
      OR related_counts.provisional_evidence>0 OR related_counts.active_facility_old_names>0
      OR checks.discovery_candidates_old_pair>0 OR checks.discovery_candidates_new_pair>0,
   'checks',to_jsonb(checks),
   'related_counts',to_jsonb(related_counts),
   'next_gate','review historical-reference semantics, reader fingerprints and protected OPS1 migration/restore; preview is not permission'
) INTO v_plan
FROM checks CROSS JOIN related_counts;

  IF (v_plan->>'reference_comparison_pass')::boolean IS DISTINCT FROM true
    OR (v_plan->>'unlinked_or_renamed_scope_present')::boolean IS DISTINCT FROM false
    OR (v_plan#>>'{related_counts,historical_observations}')::integer IS DISTINCT FROM 1
    OR (v_plan#>>'{related_counts,historical_ledger_rows}')::integer IS DISTINCT FROM 1
    OR (v_plan#>>'{related_counts,linked_active_facility_chains}')::integer IS DISTINCT FROM 1
    THEN RAISE EXCEPTION 'SITUAS preflight drift: requalify reference and dependent evidence' USING ERRCODE='22023';
  END IF;

  END IF; -- exact populated-reference preflight

  ALTER TABLE public.network_it_istat_import_batches
    DROP CONSTRAINT network_it_istat_import_batches_source_url_check;
  ALTER TABLE public.network_it_istat_import_batches
    ADD CONSTRAINT network_it_istat_import_batches_source_url_check CHECK(
      source_url='https://www.istat.it/storage/codici-unita-amministrative/Elenco-comuni-italiani.xlsx'
      OR (source_url='https://situas.istat.it/web/#/home/piu-consultati?id=61&dateFrom=2026-12-26'
        AND reference_date=date '2026-12-26'
        AND file_sha256='7c690fc2e56117195a4bcc84a12016e9f1b8c647f100b303135b33842ba117e4')
    );

  -- Versioned historical reference values, not an admission lookup. Only maintenance owner
  -- can read/write the private archive. The historic observation and ledger stay untouched.
  CREATE TABLE private.net_geo3_istat_reference_history (
    activated_batch_id uuid NOT NULL REFERENCES public.network_it_istat_import_batches(id) ON DELETE RESTRICT,
    istat_code text NOT NULL CHECK(istat_code ~ '^[0-9]{6}$'),
    municipality_name text NOT NULL,
    municipality_normalized text NOT NULL,
    province_code text NOT NULL,
    province_name text NOT NULL,
    region_code text NOT NULL,
    region_name text NOT NULL,
    reference_date date NOT NULL,
    source_url text NOT NULL,
    original_created_at timestamptz NOT NULL,
    original_is_current boolean NOT NULL,
    PRIMARY KEY (activated_batch_id,istat_code)
  );
  ALTER TABLE private.net_geo3_istat_reference_history ENABLE ROW LEVEL SECURITY;
  REVOKE ALL ON private.net_geo3_istat_reference_history FROM PUBLIC,anon,authenticated,service_role;

  CREATE TABLE private.net_geo3_istat_reference_restore_receipts(
    restored_batch_id uuid PRIMARY KEY REFERENCES public.network_it_istat_import_batches(id) ON DELETE RESTRICT,
    restored_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    restored_reference_digest text NOT NULL CHECK(restored_reference_digest='bde03e759770e8dd9cf2fd226efd153d')
  );
  ALTER TABLE private.net_geo3_istat_reference_restore_receipts ENABLE ROW LEVEL SECURITY;
  REVOKE ALL ON private.net_geo3_istat_reference_restore_receipts FROM PUBLIC,anon,authenticated,service_role;

  -- Exact existing service-role function and contract, with only a monotonic-source guard.
  EXECUTE $replacement$
CREATE OR REPLACE FUNCTION public.netux3a_activate_istat_import(p_batch_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_batch public.network_it_istat_import_batches%rowtype;
  v_rows integer;
  v_regions integer;
begin
  perform pg_advisory_xact_lock(hashtext('NETUX3A_ISTAT_ACTIVATION'));
  select * into v_batch from public.network_it_istat_import_batches
  where id=p_batch_id for update;
  if not found then raise exception 'ISTAT import batch not found' using errcode='P0002'; end if;
  if v_batch.status='activated' then
    return jsonb_build_object('status','already_activated','batch_id',p_batch_id);
  end if;
  -- A previously unactivated legacy batch must not roll back a newer current reference.
  if exists(select 1 from public.network_it_municipalities m where m.is_current
      and (m.reference_date>v_batch.reference_date
        or (m.reference_date=v_batch.reference_date and m.source_url<>v_batch.source_url))) then
    raise exception 'ISTAT reference downgrade or same-date source conflict' using errcode='22023';
  end if;
  -- The only non-legacy artifact is pinned by the table CHECK and by its full
  -- normalized city/province/code digest here. Do not trust the batch header alone.
  if v_batch.source_url='https://situas.istat.it/web/#/home/piu-consultati?id=61&dateFrom=2026-12-26' then
    if session_user <> 'postgres' or current_user <> 'postgres' then
      raise exception 'SITUAS cutover requires protected maintenance owner' using errcode='42501';
    end if;
    if (select count(*) from private.net_geo3_istat_reference_history h where h.activated_batch_id=p_batch_id)<>27
       or exists(select 1 from private.net_geo3_istat_reference_restore_receipts r where r.restored_batch_id=p_batch_id) then
      raise exception 'SITUAS historical archive or receipt mismatch' using errcode='22023';
    end if;
    if v_batch.reference_date<>date '2026-12-26'
      or v_batch.file_sha256<>'7c690fc2e56117195a4bcc84a12016e9f1b8c647f100b303135b33842ba117e4'
      or (select md5(string_agg(concat_ws('|',istat_code,municipality_name,province_code,region_code,province_name),E'\n' order by istat_code))
          from public.network_it_istat_import_staging where batch_id=p_batch_id)
          is distinct from 'cd6bb60bd6af5cea97327fb22ab245ea'
      or exists(select 1 from public.network_it_istat_import_staging s
        left join public.network_it_municipalities m on m.istat_code=s.istat_code and m.is_current
        where s.batch_id=p_batch_id and (m.istat_code is null
          or s.region_code<>m.region_code or s.region_name<>m.region_name
          or s.municipality_normalized<>lower(btrim(regexp_replace(s.municipality_name,'[[:space:]]+',' ','g'))))) then
      raise exception 'SITUAS artifact does not match the reviewed reference' using errcode='22023';
    end if;
  end if;
  select count(*),count(distinct region_code)
    into v_rows,v_regions
  from public.network_it_istat_import_staging where batch_id=p_batch_id;
  if v_rows<>7894 or v_regions<>20 or v_rows<>v_batch.expected_count then
    raise exception 'ISTAT batch incomplete: % rows / % regions',v_rows,v_regions using errcode='22023';
  end if;
  if not exists(select 1 from public.network_it_istat_import_staging
                where batch_id=p_batch_id
                  and lower(municipality_name)='castegnero nanto'
                  and region_code='05'
                  and province_code='VI')
     or exists(select 1 from public.network_it_istat_import_staging
               where batch_id=p_batch_id and (
                 nullif(btrim(municipality_name),'') is null
                 or nullif(btrim(municipality_normalized),'') is null
                 or nullif(btrim(province_name),'') is null
                 or nullif(btrim(region_name),'') is null
               ))
     or exists(select 1 from (
           select region_code from public.network_it_istat_import_staging
           where batch_id=p_batch_id group by region_code
           having count(distinct region_name)<>1
         ) mixed)
  then raise exception 'ISTAT batch lacks canonical 2026 reference or has inconsistent geography'
       using errcode='22023'; end if;

  update public.network_it_municipalities set is_current=false where is_current;
  insert into public.network_it_municipalities (
    istat_code,municipality_name,municipality_normalized,province_code,
    province_name,region_code,region_name,reference_date,source_url,is_current
  )
  select s.istat_code,s.municipality_name,s.municipality_normalized,s.province_code,
         s.province_name,s.region_code,s.region_name,v_batch.reference_date,
         v_batch.source_url,true
  from public.network_it_istat_import_staging s
  where s.batch_id=p_batch_id
  on conflict (istat_code) do update set
    municipality_name=excluded.municipality_name,
    municipality_normalized=excluded.municipality_normalized,
    province_code=excluded.province_code,province_name=excluded.province_name,
    region_code=excluded.region_code,region_name=excluded.region_name,
    reference_date=excluded.reference_date,source_url=excluded.source_url,is_current=true;

  update public.network_it_istat_import_batches set status='activated',activated_at=now()
  where id=p_batch_id;
  return jsonb_build_object('status','activated','batch_id',p_batch_id,'municipalities',v_rows,
                            'regions',v_regions,'source_sha256',v_batch.file_sha256);
end $function$
$replacement$;
  COMMENT ON FUNCTION public.netux3a_activate_istat_import(uuid) IS
    'Existing service-role legacy activation and protected-owner-only pinned SITUAS cutover. Rejects downgrade; no company/facility mutation.';

  -- In fresh replay the schema and routine above are installed, but reference
  -- input must still come from the established validated official import.
  IF v_empty_replay THEN RETURN; END IF;

  INSERT INTO public.network_it_istat_import_batches(source_url,file_sha256,reference_date,expected_count)
    VALUES ('https://situas.istat.it/web/#/home/piu-consultati?id=61&dateFrom=2026-12-26',
      '7c690fc2e56117195a4bcc84a12016e9f1b8c647f100b303135b33842ba117e4',date '2026-12-26',7894)
    RETURNING id INTO v_batch;

  INSERT INTO private.net_geo3_istat_reference_history(activated_batch_id,istat_code,municipality_name,
    municipality_normalized,province_code,province_name,region_code,region_name,reference_date,source_url,original_created_at,original_is_current)
  SELECT v_batch,m.istat_code,m.municipality_name,m.municipality_normalized,m.province_code,m.province_name,
    m.region_code,m.region_name,m.reference_date,m.source_url,m.created_at,m.is_current
  FROM public.network_it_municipalities m
  JOIN jsonb_to_recordset(v_plan->'delta') d(code text) ON m.istat_code=d.code;
  GET DIAGNOSTICS v_old_count=ROW_COUNT;
  IF v_old_count<>27 THEN RAISE EXCEPTION 'SITUAS historical archive incomplete'; END IF;

  INSERT INTO public.network_it_istat_import_staging(batch_id,istat_code,municipality_name,
    municipality_normalized,province_code,province_name,region_code,region_name)
  SELECT v_batch,m.istat_code,coalesce(d.new_city,m.municipality_name),
    CASE WHEN d.code IS NULL THEN m.municipality_normalized ELSE lower(d.new_city) END,
    coalesce(d.new_province,m.province_code),m.province_name,m.region_code,m.region_name
  FROM public.network_it_municipalities m LEFT JOIN
    jsonb_to_recordset(v_plan->'delta') d(code text,new_city text,new_province text)
    ON m.istat_code=d.code WHERE m.is_current;

  SELECT public.netux3a_activate_istat_import(v_batch) INTO v_receipt;
  IF v_receipt->>'status' IS DISTINCT FROM 'activated'
    OR (v_receipt->>'municipalities')::integer IS DISTINCT FROM 7894
    OR v_receipt->>'source_sha256' IS DISTINCT FROM '7c690fc2e56117195a4bcc84a12016e9f1b8c647f100b303135b33842ba117e4'
    THEN RAISE EXCEPTION 'SITUAS activation receipt mismatch';
  END IF;
  SELECT md5(string_agg(concat_ws('|',istat_code,municipality_name,province_code,region_code,province_name),E'\n' ORDER BY istat_code))
    INTO v_actual_digest FROM public.network_it_municipalities WHERE is_current;
  IF v_actual_digest IS DISTINCT FROM 'cd6bb60bd6af5cea97327fb22ab245ea'
    OR (SELECT count(*) FROM public.network_it_municipalities WHERE is_current)<>7894
    OR EXISTS(SELECT 1 FROM public.network_it_municipalities WHERE NOT is_current
      OR reference_date<>date '2026-12-26'
      OR source_url<>'https://situas.istat.it/web/#/home/piu-consultati?id=61&dateFrom=2026-12-26')
    THEN RAISE EXCEPTION 'SITUAS activated reference mismatch';
  END IF;
END
$geo3_cutover$;
