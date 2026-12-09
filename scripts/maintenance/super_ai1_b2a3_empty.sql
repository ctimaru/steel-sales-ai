-- Only after the installed catalog check succeeds; booleans only, no row contents.
SELECT jsonb_build_object('contract','super-ai1-b2a3-empty-v1','empty',
 NOT EXISTS(SELECT 1 FROM private.network_producer_catalog_links)
 AND NOT EXISTS(SELECT 1 FROM private.network_producer_technical_claims)
 AND NOT EXISTS(SELECT 1 FROM private.network_producer_auto1_sources)
 AND NOT EXISTS(SELECT 1 FROM private.network_producer_auto1_candidates)
 AND NOT EXISTS(SELECT 1 FROM private.network_producer_auto1_product_pages)
 AND NOT EXISTS(SELECT 1 FROM private.network_producer_structured_facts)
 AND NOT EXISTS(SELECT 1 FROM private.network_producer_structured_fact_events)
 AND NOT EXISTS(SELECT 1 FROM private.network_producer_pdf_size_rows)
 AND NOT EXISTS(SELECT 1 FROM private.net_eu_tubifici1_identity_evidence)
 AND NOT EXISTS(SELECT 1 FROM private.net_eu_tubifici1_manufacturing_proofs)
 AND NOT EXISTS(SELECT 1 FROM private.net_eu_tubifici1_publication_ledger)
 AND NOT EXISTS(SELECT 1 FROM private.net_eu_tubifici1_d5_operator_sources)) AS state;
