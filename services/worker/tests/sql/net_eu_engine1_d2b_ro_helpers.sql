-- Synthetic, disposable PG17 acceptance; real DE reconciler and C1 SQL.
CREATE FUNCTION pg_temp.eu_pointer(d text,n integer,c text,p integer DEFAULT 0,r text DEFAULT '2026-11-18.0')
RETURNS jsonb LANGUAGE sql AS $$
 SELECT jsonb_build_object('domain',d,'website','https://'||d||'/',
  'gers_id','00000000-0000-4000-8000-'||lpad(n::text,12,'0'),
  'country_hint',c,'category_hint','metal_fabricator','source_primary_taxonomy','metal_fabricator',
  'source_dataset','meta','source_license','CDLA-Permissive-2.0',
  'source_release',r,'source_window',p,'search_tile','1-2','discovery_confidence',0.95,
  'status','research_only')
$$;
CREATE FUNCTION pg_temp.eu_report(items jsonb,c text,p integer DEFAULT 0,r text DEFAULT '2026-11-18.0', conflicts jsonb DEFAULT '[]'::jsonb)
RETURNS jsonb LANGUAGE sql AS $$
 SELECT jsonb_build_object('contract','net-eu-overture-complete-v1','country',c,'release',r,'page',p,
  'checkpoint_key',jsonb_build_array('net-eu-discovery-plan-v1',c,r,p),
  'observed_places',jsonb_array_length(items)+jsonb_array_length(conflicts),
  'valid_pointers',jsonb_array_length(items)+jsonb_array_length(conflicts),
  'held_conflicting_pairs',jsonb_array_length(conflicts),'eligible_unique_pointers',jsonb_array_length(items),
  'returned_candidates',jsonb_array_length(items),'staged',0,'published',0,
  'first_party_required',true,'cross_catalog_dedup_required',true,'candidates',items,'conflicting_pointers',conflicts)
$$;
-- Run after C1 acceptance in the same disposable PostgreSQL session.
CREATE FUNCTION pg_temp.eu_native(p jsonb,label text DEFAULT 'Synthetic industrial company')
RETURNS jsonb LANGUAGE sql AS $$
 SELECT jsonb_build_object('gers_id',p->'gers_id','domain',p->'domain',
   'website',p->'website','source_dataset',p->'source_dataset') ||
 CASE p->>'country_hint' WHEN 'DE' THEN jsonb_build_object(
   'category_hint',private.net_eu_engine1_native_category(p->>'category_hint'),
   'source_license',p->'source_license','source_release',p->'source_release','country_hint','DE',
   'discovery_longitude',11.1,'discovery_latitude',50.1,
   'discovery_confidence',p->'discovery_confidence','status','research_only')
 ELSE jsonb_build_object('label',label,'category',private.net_eu_engine1_native_category(p->>'category_hint'),
   'license',p->'source_license','country','RO','longitude',26.1,'latitude',46.1,
   'confidence',p->'discovery_confidence') END
$$;
CREATE FUNCTION pg_temp.eu_prepared(p jsonb,payload jsonb)
RETURNS jsonb LANGUAGE sql AS $$
 SELECT jsonb_build_object('pointer',p,'national_payload',payload,'source_taxonomy',p->'category_hint',
   'target_contract',CASE p->>'country_hint' WHEN 'DE' THEN 'net-de-auto1-b-review-v1' ELSE 'net-ro-overture1-v1' END)
$$;
CREATE FUNCTION pg_temp.eu_held(p jsonb)
RETURNS jsonb LANGUAGE sql AS $$
 SELECT jsonb_build_object('domain',p->'domain','gers_id',p->'gers_id',
   'reason','missing_or_conflicting_source_evidence')
$$;
CREATE FUNCTION pg_temp.eu_bundle(r jsonb,prepared jsonb,held jsonb DEFAULT '[]'::jsonb)
RETURNS jsonb LANGUAGE sql AS $$
 SELECT jsonb_build_object('contract','net-eu-national-adapter-evidence-v1',
   'checkpoint_key',r->'checkpoint_key','country',r->'country','release',r->'release',
   'c1_report',r,'prepared',prepared,'held_for_adapter',held,'national_writes',0,
   'published',0,'requires_atomic_handoff',true)
$$;

