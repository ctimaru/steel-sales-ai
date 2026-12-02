-- Access must be closed first, in a separate committed transaction.
DO $clean$
DECLARE bu uuid:=(SELECT id FROM auth.users WHERE email='ags-b53-qa-buyer@smartsteelsales.test' AND raw_app_meta_data->>'ags_b53_qa'='B53_HOSTED_V1');
BEGIN
 IF EXISTS(SELECT 1 FROM industrial_service_private.pilot_admissions) OR EXISTS(SELECT 1 FROM public.organization_memberships WHERE status='active') THEN RAISE EXCEPTION 'Close access first'; END IF;
 IF EXISTS(SELECT 1 FROM industrial_service_private.requests WHERE NOT coalesce(buyer_org_id='00000000-0000-4000-8000-000000053301' AND buyer_user_id=bu AND source_snapshot_id='00000000-0000-4000-8000-000000053311',false))
 OR EXISTS(SELECT 1 FROM industrial_service_private.recipients WHERE processor_org_id<>'00000000-0000-4000-8000-000000053302' OR company_id<>'00000000-0000-4000-8000-000000053303')
 OR EXISTS(SELECT 1 FROM public.buyer_distintas WHERE (id='00000000-0000-4000-8000-000000053311' OR organization_id IN ('00000000-0000-4000-8000-000000053301','00000000-0000-4000-8000-000000053302')) AND NOT coalesce(id='00000000-0000-4000-8000-000000053311' AND organization_id='00000000-0000-4000-8000-000000053301' AND owner_user_id=bu,false))
 OR EXISTS(SELECT 1 FROM public.network_saved_companies WHERE organization_id IN ('00000000-0000-4000-8000-000000053301','00000000-0000-4000-8000-000000053302') AND NOT coalesce(organization_id='00000000-0000-4000-8000-000000053301' AND user_id=bu AND network_company_id='00000000-0000-4000-8000-000000053303',false))
 OR EXISTS(SELECT 1 FROM public.buyer_rfq_campaigns WHERE source_distinta_id='00000000-0000-4000-8000-000000053311')
 THEN RAISE EXCEPTION 'Foreign/unexpected test work; preserve for investigation'; END IF;
 DELETE FROM industrial_service_private.offer_revisions v USING industrial_service_private.recipients r,industrial_service_private.requests q WHERE v.recipient_id=r.id AND r.request_id=q.id AND q.buyer_org_id='00000000-0000-4000-8000-000000053301' AND q.source_snapshot_id='00000000-0000-4000-8000-000000053311' AND r.processor_org_id='00000000-0000-4000-8000-000000053302' AND r.company_id='00000000-0000-4000-8000-000000053303';
 DELETE FROM industrial_service_private.source_links l USING industrial_service_private.requests q WHERE l.request_id=q.id AND q.buyer_org_id='00000000-0000-4000-8000-000000053301' AND q.source_snapshot_id='00000000-0000-4000-8000-000000053311';
 DELETE FROM industrial_service_private.request_lines l USING industrial_service_private.requests q WHERE l.request_id=q.id AND q.buyer_org_id='00000000-0000-4000-8000-000000053301' AND q.source_snapshot_id='00000000-0000-4000-8000-000000053311';
 DELETE FROM industrial_service_private.recipients r USING industrial_service_private.requests q WHERE r.request_id=q.id AND q.buyer_org_id='00000000-0000-4000-8000-000000053301' AND q.source_snapshot_id='00000000-0000-4000-8000-000000053311' AND r.processor_org_id='00000000-0000-4000-8000-000000053302' AND r.company_id='00000000-0000-4000-8000-000000053303';
 DELETE FROM industrial_service_private.requests WHERE buyer_org_id='00000000-0000-4000-8000-000000053301' AND buyer_user_id=bu AND source_snapshot_id='00000000-0000-4000-8000-000000053311';
 DELETE FROM public.network_saved_companies WHERE organization_id='00000000-0000-4000-8000-000000053301' AND user_id=bu AND network_company_id='00000000-0000-4000-8000-000000053303';
 DELETE FROM public.buyer_distinta_lines WHERE distinta_id='00000000-0000-4000-8000-000000053311' AND EXISTS(SELECT 1 FROM public.buyer_distintas WHERE id='00000000-0000-4000-8000-000000053311' AND organization_id='00000000-0000-4000-8000-000000053301' AND owner_user_id=bu);
 DELETE FROM public.buyer_distintas WHERE id='00000000-0000-4000-8000-000000053311' AND organization_id='00000000-0000-4000-8000-000000053301' AND owner_user_id=bu;
END $clean$;
