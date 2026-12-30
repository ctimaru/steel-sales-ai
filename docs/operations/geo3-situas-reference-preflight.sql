-- GEO3 / SITUAS 2026-12-26: read-only decision evidence, NOT the OPS1 APPLY.
-- Only municipal reference metadata and aggregate counts; no company identifiers.
-- Source capture SHA-256: 7c690fc2e56117195a4bcc84a12016e9f1b8c647f100b303135b33842ba117e4
-- The independent full-export comparator uses a five-field MD5 solely for equality,
-- not security/authentication. Source authenticity is pinned separately by SHA-256.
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
) AS plan
FROM checks CROSS JOIN related_counts;
