-- COMPANY-UX2.D.3 — disposable, rollback-only, authenticated import contract.
\set ON_ERROR_STOP on
begin;

create function pg_temp.d3_assert(ok boolean, why text) returns void language plpgsql as $$
begin
  if not coalesce(ok,false) then raise exception 'D.3 acceptance: %', why; end if;
end $$;

select pg_temp.d3_assert(
  to_regprocedure('public.company_ux2d3_import_drafts(uuid,uuid,jsonb)') is not null,
  'public RPC exists');
select pg_temp.d3_assert(
  not has_function_privilege('anon','public.company_ux2d3_import_drafts(uuid,uuid,jsonb)','EXECUTE') and
  has_function_privilege('authenticated','public.company_ux2d3_import_drafts(uuid,uuid,jsonb)','EXECUTE'),
  'only authenticated access to RPC');
select pg_temp.d3_assert(
  not has_function_privilege('anon','private.company_ux2d3_import_drafts_impl(uuid,uuid,jsonb)','EXECUTE')
  and has_function_privilege('authenticated','private.company_ux2d3_import_drafts_impl(uuid,uuid,jsonb)','EXECUTE'),
  'private implementation grants match existing stock');
select pg_temp.d3_assert(
  not (select prosecdef from pg_proc where oid = 'public.company_ux2d3_import_drafts(uuid,uuid,jsonb)'::regprocedure),
  'browser RPC uses SECURITY INVOKER');
select pg_temp.d3_assert(
  position('private.netprofile_ux1b_can_manage' in
    pg_get_functiondef('private.company_ux2d3_import_drafts_impl(uuid,uuid,jsonb)'::regprocedure)) > 0
  and position('private.netprofile_ux1b_upsert_impl' in
    pg_get_functiondef('private.company_ux2d3_import_drafts_impl(uuid,uuid,jsonb)'::regprocedure)) > 0,
  'import checks claims and uses event-producing stock writer');

\set owner '00000000-0000-4000-8000-00000002d301'
\set outsider '00000000-0000-4000-8000-00000002d302'
\set org '00000000-0000-4000-8000-00000002d311'
\set other_org '00000000-0000-4000-8000-00000002d312'
\set company '00000000-0000-4000-8000-00000002d321'
\set other_company '00000000-0000-4000-8000-00000002d322'
insert into auth.users(id,email,email_confirmed_at) values
  (:'owner','ux2d3-owner@example.test',now()),
  (:'outsider','ux2d3-outsider@example.test',now());
insert into public.organizations(id,name,slug,created_by,country_code,industry) values
  (:'org','D3 synthetic distributor','ux2d3-owner-fixture',:'owner','IT','steel'),
  (:'other_org','D3 other distributor','ux2d3-other-fixture',:'outsider','IT','steel');
insert into public.organization_memberships(organization_id,user_id,role,status,is_default) values
  (:'org',:'owner','admin','active',true),
  (:'other_org',:'outsider','admin','active',true);
insert into public.network_companies(id,legal_name,country_code,website_url,
  publication_status,claimed_status,verification_status) values
  (:'company','D3 synthetic company','IT','https://ux2d3.example.test',
   'published','claimed','unverified'),
  (:'other_company','D3 another company','IT','https://other-ux2d3.example.test',
   'published','claimed','unverified');
insert into public.network_company_claims(network_company_id,organization_id,requested_by,status,
  reviewed_by,reviewed_at,proof_method,proof_status,proof_verified_by,proof_verified_at) values
  (:'company',:'org',:'owner','approved',:'owner',now(),'manual_review','verified',:'owner',now()),
  (:'other_company',:'other_org',:'outsider','approved',:'outsider',now(),'manual_review','verified',:'outsider',now());
insert into public.organization_network_company_links(organization_id,network_company_id,claim_id,linked_by,link_status)
select organization_id,network_company_id,id,requested_by,'active' from public.network_company_claims
where network_company_id in (:'company',:'other_company');

set local role authenticated;
select set_config('request.jwt.claim.sub',:'owner',true);
select set_config('request.jwt.claim.role','authenticated',true);

-- Exact draft payload; no item ID or publication status accepted from file.
select pg_temp.d3_assert(
  (public.company_ux2d3_import_drafts(:'org', :'company', jsonb_build_array(
    jsonb_build_object('kind','stock','product_name','D3 synthetic tubes','quantity',12.500,
      'unit','t','standard','EN 10219','grade','S355J2H','dimensions','100x100x6',
      'location','Brescia','available_on',null))))->>'created' = '1',
  'first import creates a draft');

-- A re-upload with changed quantity must not change an existing draft.
select pg_temp.d3_assert(
  (public.company_ux2d3_import_drafts(:'org', :'company', jsonb_build_array(
    jsonb_build_object('kind','stock','product_name',' d3 synthetic tubes ','quantity',99,
      'unit','t','standard','EN 10219','grade','S355J2H','dimensions','100x100x6',
      'location','Brescia','available_on',null))))->>'skipped_existing' = '1',
  'company-wide deduplication excludes quantities');

-- Invalid field injections and malformed rows fail atomically.
do $test$
begin
  begin
    perform public.company_ux2d3_import_drafts(
      '00000000-0000-4000-8000-00000002d311',
      '00000000-0000-4000-8000-00000002d321',
      jsonb_build_array(
        jsonb_build_object('kind','stock','product_name','D3 atomic new','quantity',2,
          'unit','kg','standard',null,'grade',null,'dimensions',null,'location',null,'available_on',null),
        jsonb_build_object('kind','stock','product_name','D3 bad unit','quantity',2,
          'unit','boxes','standard',null,'grade',null,'dimensions',null,'location',null,'available_on',null)
      )
    );
    raise exception 'D.3 invalid batch unexpectedly succeeded';
  exception when sqlstate '22023' then null;
  end;

  begin
    perform public.company_ux2d3_import_drafts(
      '00000000-0000-4000-8000-00000002d311',
      '00000000-0000-4000-8000-00000002d321',
      jsonb_build_array(
        jsonb_build_object('kind','stock','product_name','D3 injected','quantity',1,'unit','t',
          'standard',null,'grade',null,'dimensions',null,'location',null,'available_on',null,
          'publication_status','published')));
    raise exception 'D.3 unauthorized publication unexpectedly succeeded';
  exception when sqlstate '22023' then null;
  end;
end;
$test$;

-- SQL account switch: no cross-tenant read/write privilege.
select set_config('request.jwt.claim.sub',:'outsider',true);
do $test$
begin
  begin
    perform public.company_ux2d3_import_drafts(
      '00000000-0000-4000-8000-00000002d311',
      '00000000-0000-4000-8000-00000002d321', '[]'::jsonb);
    raise exception 'D.3 outsider unexpectedly allowed';
  exception when sqlstate '42501' then null;
  end;
end;
$test$;
reset role;

select pg_temp.d3_assert(
  (select count(*)=1 and min(quantity)=12.500 and max(publication_status)='draft'
   from private.netprofile_ux1b_inventory where company_id=:'company'),
  'one unchanged private draft after duplicate and atomic failure');
select pg_temp.d3_assert(
  (select count(*)=1 from private.netprofile_ux1b_events
   where company_id=:'company' and action='create'),
  'existing audit trail records one new private draft');

rollback;
