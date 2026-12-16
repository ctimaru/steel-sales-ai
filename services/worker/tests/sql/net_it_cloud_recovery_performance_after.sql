-- Compare the exact ordered response, including synthetic IDs, no VAT and all fields.
SET LOCAL statement_timeout='6s';
DO $$
DECLARE previous jsonb := (SELECT manifest FROM recovery_before);
        current_value jsonb := public.net_it_auto2_cloud_recovery_manifest();
BEGIN
 IF current_value IS DISTINCT FROM previous
 THEN RAISE EXCEPTION 'optimized reader changes the canonical manifest'; END IF;
 IF EXISTS (
   (SELECT oid,proowner,proacl,proconfig,provolatile,prosecdef,prolang,prorettype,proretset
    FROM pg_proc WHERE oid IN (
      to_regprocedure('private.net_it_auto2_cloud_recovery_manifest()'),
      to_regprocedure('public.net_it_auto2_cloud_recovery_manifest()'))
   EXCEPT SELECT * FROM recovery_catalog_before
   )
 ) OR (SELECT count(*) FROM recovery_catalog_before)<>2
 THEN RAISE EXCEPTION 'optimized reader changes routine metadata'; END IF;
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('public.net_it_auto2_cloud_recovery_manifest()'))
       IS DISTINCT FROM '38dfcdff283cc9ad41628c07475ae070'
 THEN RAISE EXCEPTION 'public reader changed'; END IF;
END $$;
ROLLBACK;
SELECT 'cloud reader performance equivalence and unchanged metadata passed' AS result;
-- The existing acceptance script then exercises the replacement against the
-- original fixture, in read-only transactions, all holds and negative cases.
