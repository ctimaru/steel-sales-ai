-- Only run in the disposable recovery-contract fixture; the whole test rolls back.
BEGIN;
SET LOCAL request.jwt.claims = '{"role":"service_role"}';
UPDATE public.network_company_discovery_candidates SET vat_id='FixtureVatCollision'
 WHERE canonical_domain='fixture13.example';
UPDATE public.network_company_discovery_candidates SET vat_id='FixtureVatPriority'
 WHERE canonical_domain='fixture10.example';
INSERT INTO public.network_companies(website_domain,vat_id,country_code,legal_name) VALUES
 ('  FIXTURE14.EXAMPLE  ',NULL,'DE','Different domain collision'),
 (NULL,'FixtureVatCollision','DE','Different VAT collision'),
 (NULL,NULL,'IT','  fIxTuRe 12 sRl  '),
 (NULL,NULL,'DE','Fixture 11 Srl'),
 (NULL,NULL,NULL,NULL);
CREATE TEMP TABLE recovery_before AS
 SELECT public.net_it_auto2_cloud_recovery_manifest() AS manifest;
CREATE TEMP TABLE recovery_catalog_before AS
 SELECT oid,proowner,proacl,proconfig,provolatile,prosecdef,prolang,prorettype,proretset
 FROM pg_proc WHERE oid IN (
   to_regprocedure('private.net_it_auto2_cloud_recovery_manifest()'),
   to_regprocedure('public.net_it_auto2_cloud_recovery_manifest()'));
DO $$
DECLARE v jsonb := (SELECT manifest FROM recovery_before);
BEGIN
 IF v->>'status' IS DISTINCT FROM 'ready'
    OR jsonb_array_length(v->'items')<>11
    OR v->'items'->0->>'domain' IS DISTINCT FROM 'fixture10.example'
    OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(v->'items') x WHERE x->>'domain'='fixture11.example')
    OR EXISTS(SELECT 1 FROM jsonb_array_elements(v->'items') x
       WHERE x->>'domain' IN ('fixture14.example','fixture13.example','fixture12.example')
          OR x->>'vat' IS NOT NULL)
 THEN RAISE EXCEPTION 'invalid baseline collision fixture'; END IF;
END $$;
