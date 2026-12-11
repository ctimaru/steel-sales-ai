-- CRAWLER-RECOVERY1.B.2: admit only the exact MASS13 phase-2 audit.
-- Preserve phase 1, all other definitions, caps, owner, ACL and deduplication.
-- Fail closed on any unrecognized source definition or unexpected change.
BEGIN;
DO $guard$
DECLARE
 old_def text := pg_get_functiondef('private.net_it_seed1_stage_impl(uuid,jsonb)'::regprocedure);
 old_clause constant text := $old$AND ((i->>'taxonomy') IN ('metal_fabricator','iron_fabricator','steel_fabricator','welder','laser_cutting_service','sheet_metal_contractor','sheet_metal_fabricator','machine_shop','industrial_equipment_manufacturer','machinery_and_tool_manufacturer','turnery','metal_supplier') OR ((i->>'taxonomy') IN ('b2b_industrial_and_machine_service','metal_material_expert','metal_plating_service','welding_supply_store','industrial_spares_and_products_wholesaler','iron_and_steel_store','hardware_and_fastener_manufacturer','vehicle_parts_manufacturer') AND (i->>'release') = '2026-11-18.0' AND (i->>'evidence') = 'https://github.com/ctimaru/steel-sales-ai/blob/1d814e0adc9723b5bcf49e6f992da7824068ca31/services/worker/audits/net_it_mass13_phase1_20261205_gers.csv')),false)$old$;
 new_clause constant text := $new$AND ((i->>'taxonomy') IN ('metal_fabricator','iron_fabricator','steel_fabricator','welder','laser_cutting_service','sheet_metal_contractor','sheet_metal_fabricator','machine_shop','industrial_equipment_manufacturer','machinery_and_tool_manufacturer','turnery','metal_supplier') OR ((i->>'taxonomy') IN ('b2b_industrial_and_machine_service','metal_material_expert','metal_plating_service','welding_supply_store','industrial_spares_and_products_wholesaler','iron_and_steel_store','hardware_and_fastener_manufacturer','vehicle_parts_manufacturer') AND (i->>'release') = '2026-11-18.0' AND (i->>'evidence') = 'https://github.com/ctimaru/steel-sales-ai/blob/1d814e0adc9723b5bcf49e6f992da7824068ca31/services/worker/audits/net_it_mass13_phase1_20261205_gers.csv') OR ((i->>'taxonomy') IN ('auto_manufacturer','hydraulic_equipment_supplier','aircraft_manufacturer','hydraulic_repair_service','b2b_equipment_maintenance_and_repair','boat_and_ship_manufacturer','vehicle_manufacturer') AND (i->>'release') = '2026-11-18.0' AND (i->>'evidence') = 'https://github.com/ctimaru/steel-sales-ai/blob/cd4bb60b33ebf289ffe81c16333051c6e791c8f1/services/worker/audits/net_it_mass13_phase2_20261211_gers.csv')),false)$new$;
 new_def text;
 old_acl aclitem[];
 old_owner oid;
BEGIN
 IF md5(old_def) NOT IN ('ae629ffdaa6f2dd763b7fcef4b7b4bf7','ffb607a3c0edf4e09a7c689861e41931')
    OR (length(old_def)-length(replace(old_def,old_clause,'')))/length(old_clause) <> 1 THEN
   RAISE EXCEPTION 'MASS13 phase2 stage contract drift; review before migration';
 END IF;
 SELECT proacl,proowner INTO old_acl,old_owner FROM pg_proc WHERE oid='private.net_it_seed1_stage_impl(uuid,jsonb)'::regprocedure;
 new_def := replace(old_def,old_clause,new_clause);
 EXECUTE new_def;
 IF pg_get_functiondef('private.net_it_seed1_stage_impl(uuid,jsonb)'::regprocedure) IS DISTINCT FROM new_def
    OR NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid='private.net_it_seed1_stage_impl(uuid,jsonb)'::regprocedure AND proacl IS NOT DISTINCT FROM old_acl AND proowner=old_owner) THEN
   RAISE EXCEPTION 'MASS13 phase2 unexpected definition or privilege change';
 END IF;
END $guard$;
COMMIT;
