-- Staging only, after B53 provenance and closed-access guard.
DO $seed$
DECLARE
 bu uuid:=(SELECT id FROM auth.users WHERE email='ags-b53-qa-buyer@smartsteelsales.test' AND raw_app_meta_data->>'ags_b53_qa'='B53_HOSTED_V1');
 pu uuid:=(SELECT id FROM auth.users WHERE email='ags-b53-qa-processor@smartsteelsales.test' AND raw_app_meta_data->>'ags_b53_qa'='B53_HOSTED_V1');
 facility uuid; result jsonb;
BEGIN
 IF bu IS NULL OR pu IS NULL OR bu=pu OR EXISTS(SELECT 1 FROM industrial_service_private.pilot_admissions) OR EXISTS(SELECT 1 FROM industrial_service_private.requests) THEN RAISE EXCEPTION 'Unsafe fixture baseline'; END IF;
 INSERT INTO public.organizations(id,name,slug,created_by,industry,country_code,onboarding_status,guided_setup_completed_at,onboarding_completed_at)
 VALUES ('00000000-0000-4000-8000-000000053301','B53 QA Buyer','ags-b53-qa-buyer',bu,'steel','IT','completed',now(),now()),('00000000-0000-4000-8000-000000053302','B53 QA Processor','ags-b53-qa-processor',pu,'steel','IT','completed',now(),now()) ON CONFLICT(id) DO NOTHING;
 INSERT INTO public.organization_memberships(organization_id,user_id,role,business_role,status,is_default)
 VALUES ('00000000-0000-4000-8000-000000053301',bu,'admin','sales_director','active',true),('00000000-0000-4000-8000-000000053302',pu,'admin','operations','active',true)
 ON CONFLICT(organization_id,user_id) DO UPDATE SET role=excluded.role,business_role=excluded.business_role,status='active',is_default=true;
 INSERT INTO public.user_legal_acceptances(user_id,subject_user_ref,privacy_notice_version,privacy_acknowledged_at,terms_version,terms_accepted_at,acceptance_source)
 SELECT u,u,'2026-10-04-lr5-v1',now(),'2026-10-04-lr5-v1',now(),'account' FROM (VALUES(bu),(pu)) qa(u)
 ON CONFLICT(subject_user_ref,privacy_notice_version,terms_version) DO NOTHING;
 INSERT INTO public.buyer_distintas(id,owner_user_id,organization_id,title,line_count,total_meters,total_tonnes)
 VALUES ('00000000-0000-4000-8000-000000053311',bu,'00000000-0000-4000-8000-000000053301','B53 QA Distinta mista EN10219 EN10210',2,240,6);
 INSERT INTO public.buyer_distinta_lines(id,distinta_id,line_position,description,standard_code,grade_code,quantity_mode,quantity,bar_length_m,weight_kg_m,line_meters,line_tonnes,target_total_eur,note)
 VALUES ('00000000-0000-4000-8000-000000053331','00000000-0000-4000-8000-000000053311',1,'RHS 200x100x6','EN 10219','S355J2H','bars',20,6,25,120,3,1111,'B53_PRIVATE_NOTE'),
 ('00000000-0000-4000-8000-000000053332','00000000-0000-4000-8000-000000053311',2,'CHS 168.3x6.3','EN 10210','S355J2H','bars',20,6,25,120,3,2222,'B53_PRIVATE_NOTE');
 INSERT INTO public.network_companies(id,legal_name,country_code,website_domain,website_url,publication_status,claimed_status,verification_status)
 VALUES ('00000000-0000-4000-8000-000000053303','B53 QA Processor','IT','ags-b53-qa-processor.example.test','https://ags-b53-qa-processor.example.test','published','claimed','unverified')
 ON CONFLICT(id) DO UPDATE SET publication_status='published',archived_at=NULL;
 INSERT INTO public.network_company_claims(id,network_company_id,organization_id,requested_by,status,reviewed_by,reviewed_at,proof_method,proof_status,proof_verified_by,proof_verified_at)
 VALUES ('00000000-0000-4000-8000-000000053304','00000000-0000-4000-8000-000000053303','00000000-0000-4000-8000-000000053302',pu,'approved',pu,now(),'manual_review','verified',pu,now()) ON CONFLICT(id) DO NOTHING;
 INSERT INTO public.organization_network_company_links(id,organization_id,network_company_id,claim_id,linked_by,link_status)
 VALUES ('00000000-0000-4000-8000-000000053305','00000000-0000-4000-8000-000000053302','00000000-0000-4000-8000-000000053303','00000000-0000-4000-8000-000000053304',pu,'active') ON CONFLICT(id) DO UPDATE SET link_status='active',linked_at=now();
 INSERT INTO public.organization_product_entitlement_events(organization_id,product_key,event_type,source_kind,source_reference,idempotency_key,actor_authority_type,expires_at,metadata)
 VALUES ('00000000-0000-4000-8000-000000053301','network_access','granted','pilot','ags-b53-qa:__RUN__','ags-b53-qa:__RUN__:grant','system',now()+interval '1 hour','{"synthetic":true}'::jsonb);
 PERFORM set_config('request.jwt.claim.sub',pu::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',pu,'role','authenticated','is_anonymous',false)::text,true);
 EXECUTE 'SET LOCAL ROLE authenticated';
 PERFORM public.p3_7b_set_role('00000000-0000-4000-8000-000000053303','processor_service_provider',true,true);
 EXECUTE 'RESET ROLE';
 SELECT id INTO facility FROM public.network_facilities WHERE company_id='00000000-0000-4000-8000-000000053303' AND name='B53 QA cutting';
 IF (SELECT count(*) FROM public.network_facilities WHERE company_id='00000000-0000-4000-8000-000000053303')>1 OR (facility IS NULL AND EXISTS(SELECT 1 FROM public.network_facilities WHERE company_id='00000000-0000-4000-8000-000000053303')) THEN RAISE EXCEPTION 'Unexpected QA facilities'; END IF;
 EXECUTE 'SET LOCAL ROLE authenticated';
 IF facility IS NULL THEN
  result:=public.p3_7b_upsert_facility('00000000-0000-4000-8000-000000053303',NULL,'{"name":"B53 QA cutting","facility_type":"processing","country_code":"IT","publication_status":"published"}'::jsonb);
  facility:=(result->>'facility_id')::uuid;
 END IF;
 IF facility IS NULL THEN RAISE EXCEPTION 'QA facility missing'; END IF;
 PERFORM public.p3_7b_set_facility_capability('00000000-0000-4000-8000-000000053303',facility,'cut_to_length',true);
 EXECUTE 'RESET ROLE';
 INSERT INTO public.network_saved_companies(organization_id,user_id,network_company_id) VALUES ('00000000-0000-4000-8000-000000053301',bu,'00000000-0000-4000-8000-000000053303');
 INSERT INTO industrial_service_private.pilot_admissions(organization_id,area,approval_ref,approved_at,expires_at)
 VALUES ('00000000-0000-4000-8000-000000053301','purchasing','ags-b53-qa:__RUN__',statement_timestamp(),statement_timestamp()+interval '1 hour'),('00000000-0000-4000-8000-000000053302','commercial','ags-b53-qa:__RUN__',statement_timestamp(),statement_timestamp()+interval '1 hour');
 IF (SELECT count(*) FROM industrial_service_private.pilot_admissions)<>2 THEN RAISE EXCEPTION 'Expected two QA admissions'; END IF;
END $seed$;
