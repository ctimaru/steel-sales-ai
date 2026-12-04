-- Two independent psql sessions submit one complete window each, remaining cap one.
SELECT private.net_eu_engine1_stage_window(jsonb_build_object(
 'contract','net-eu-overture-complete-v1','country',:'country','release','2026-11-18.0','page',2,
 'checkpoint_key',jsonb_build_array('net-eu-discovery-plan-v1',:'country','2026-11-18.0',2),
 'observed_places',1,'valid_pointers',1,'held_conflicting_pairs',0,
 'eligible_unique_pointers',1,'returned_candidates',1,'staged',0,'published',0,
 'first_party_required',true,'cross_catalog_dedup_required',true,'conflicting_pointers','[]'::jsonb,
 'candidates',jsonb_build_array(jsonb_build_object('domain',:'domain',
 'website','https://'||:'domain'||'/','gers_id',:'gers',
 'country_hint',:'country','category_hint','metal_fabricator',
 'source_primary_taxonomy','metal_fabricator','source_dataset','meta',
 'source_license','CDLA-Permissive-2.0','source_release','2026-11-18.0',
 'source_window',2,'search_tile','1-2','discovery_confidence',0.95,'status','research_only'))),true);
