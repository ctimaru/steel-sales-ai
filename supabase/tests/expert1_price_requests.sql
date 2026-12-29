-- EXPERT1 acceptance. Disposable local transaction only. Synthetic identities.
begin;

create or replace function pg_temp.expert1_assert(ok boolean, message text)
returns void language plpgsql as $$
begin
  if not coalesce(ok,false) then
    raise exception 'EXPERT1 assertion failed: %', message;
  end if;
end;
$$;

select pg_temp.expert1_assert(
  (select enabled = false from public.expert1_module_settings where singleton),
  'module must be disabled by default'
);
select pg_temp.expert1_assert(
  not has_table_privilege('authenticated','public.expert1_price_requests','SELECT'),
  'authenticated must not read request tables directly'
);
select pg_temp.expert1_assert(
  not exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname like 'expert1%'
      and p.prosecdef
      and has_function_privilege('anon', p.oid, 'EXECUTE')
  ),
  'no expert1 SECURITY DEFINER is executable by anon'
);
select pg_temp.expert1_assert(
  not (select prosecdef from pg_proc where oid = 'public.expert1_module_status()'::regprocedure),
  'module status reader stays SECURITY INVOKER'
);
select pg_temp.expert1_assert(
  not has_column_privilege('anon', 'public.expert1_module_settings', 'updated_by', 'SELECT'),
  'anonymous callers cannot read who changed the module flag'
);
select pg_temp.expert1_assert(
  exists(select 1 from public.platform_roles where role_key='price_expert' and status='active'),
  'price_expert role must exist'
);
select pg_temp.expert1_assert(
  not exists(
    select 1 from public.platform_role_permissions
    where role_key='price_expert' and permission_key in ('registrations.read','platform.staff.read')
  ),
  'price_expert must not receive general staff privileges'
);

-- Direct RPC is blocked while the module is off.
insert into auth.users(id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-00000000e101','buyer-a@expert1.example', now()),
  ('00000000-0000-0000-0000-00000000e102','buyer-a2@expert1.example', now()),
  ('00000000-0000-0000-0000-00000000e103','buyer-b@expert1.example', now()),
  ('00000000-0000-0000-0000-00000000e201','expert-1@expert1.example', now()),
  ('00000000-0000-0000-0000-00000000e202','expert-2@expert1.example', now()),
  ('00000000-0000-0000-0000-00000000e301','staff-plain@expert1.example', now())
on conflict (id) do nothing;

do $owner$
begin
  if not exists (
    select 1 from public.platform_user_roles
    where role='platform_superadmin' and status='active'
  ) then
    insert into auth.users(id,email,email_confirmed_at)
    values ('00000000-0000-0000-0000-00000000e200','owner@expert1.example', now())
    on conflict (id) do nothing;
    insert into public.platform_user_roles(user_id,role,status,granted_by,reason)
    values ('00000000-0000-0000-0000-00000000e200','platform_superadmin','active',null,'EXPERT1 fixture owner');
  end if;
end
$owner$;

select user_id as owner_id
from public.platform_user_roles
where role='platform_superadmin' and status='active'
limit 1 \gset

insert into public.organizations(id,name,slug,created_by) values
  ('00000000-0000-0000-0000-00000000e001','Carpenteria Test A','expert1-org-a','00000000-0000-0000-0000-00000000e101'),
  ('00000000-0000-0000-0000-00000000e002','Carpenteria Test B','expert1-org-b','00000000-0000-0000-0000-00000000e103')
on conflict (id) do nothing;

insert into public.organization_memberships(organization_id, user_id, role, status, is_default) values
  ('00000000-0000-0000-0000-00000000e001','00000000-0000-0000-0000-00000000e101','admin','active', true),
  ('00000000-0000-0000-0000-00000000e001','00000000-0000-0000-0000-00000000e102','member','active', true),
  ('00000000-0000-0000-0000-00000000e002','00000000-0000-0000-0000-00000000e103','admin','active', true)
on conflict do nothing;

insert into public.platform_staff(user_id, status, activated_at) values
  ('00000000-0000-0000-0000-00000000e201','active', now()),
  ('00000000-0000-0000-0000-00000000e202','active', now()),
  ('00000000-0000-0000-0000-00000000e301','active', now())
on conflict (user_id) do update set status='active', suspended_at=null, revoked_at=null;

insert into public.platform_staff_roles(user_id,role_key,status,assigned_by,reason) values
  ('00000000-0000-0000-0000-00000000e201','price_expert','active', :'owner_id'::uuid, 'EXPERT1 fixture'),
  ('00000000-0000-0000-0000-00000000e202','price_expert','active', :'owner_id'::uuid, 'EXPERT1 fixture'),
  ('00000000-0000-0000-0000-00000000e301','platform_auditor','active', :'owner_id'::uuid, 'EXPERT1 fixture');

insert into public.network_companies(id, legal_name, country_code, publication_status)
values
  ('00000000-0000-0000-0000-00000000e401','Fittizia Acciai Nord','IT','published'),
  ('00000000-0000-0000-0000-00000000e402','Fittizia Tubi Est','IT','published'),
  ('00000000-0000-0000-0000-00000000e403','Bozza Nascosta','IT','draft')
on conflict (id) do nothing;

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000e101', true);
select set_config('request.jwt.claim.role','authenticated', true);

do $$
begin
  begin
    perform public.expert1_create_request('{"destination_mode":"delivery","destination_place":"Verona","lines":[{"product_description":"x","quantity":"1","quantity_unit":"kg"}]}'::jsonb, 'off-key-1');
    raise exception 'disabled module must block create';
  exception when others then
    if sqlerrm not like '%disabled%' then raise; end if;
  end;
end $$;

reset role;
update public.expert1_module_settings set enabled = true where singleton;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000e101', true);
select set_config('request.jwt.claim.role','authenticated', true);

select public.expert1_create_request(
  jsonb_build_object(
    'destination_mode','delivery',
    'destination_place','Verona',
    'source_kind','manual',
    'lines', jsonb_build_array(jsonb_build_object(
      'product_description','Rettangolare 120x60x4 S355J2H EN 10219',
      'dimensions','120x60','thickness','4','standard_code','EN 10219','grade_code','S355J2H',
      'length_m','6','quantity','5000','quantity_unit','kg'
    ))
  ),
  'idem-create-1'
) ->> 'id' as request_id \gset

select pg_temp.expert1_assert(:'request_id' <> '', 'buyer can create a request');
select pg_temp.expert1_assert(
  (public.expert1_create_request(
    jsonb_build_object(
      'destination_mode','delivery','destination_place','Verona','source_kind','manual',
      'lines', jsonb_build_array(jsonb_build_object(
        'product_description','Rettangolare 120x60x4 S355J2H EN 10219','quantity','5000','quantity_unit','kg'
      ))
    ),
    'idem-create-1'
  ) ->> 'id') = :'request_id',
  'create retry must not duplicate the case'
);

-- Colleague in the same company cannot read.
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000e102', true);
do $$
declare v_id uuid := current_setting('expert1.rid', true)::uuid;
begin
  -- request id is passed via a temp table to avoid GUC issues
  null;
end $$;

create temp table expert1_ids(request_id uuid);
insert into expert1_ids values (:'request_id'::uuid);
grant select on expert1_ids to authenticated;

do $$
declare v_id uuid;
begin
  select request_id into v_id from expert1_ids;
  begin
    perform public.expert1_get_my_request(v_id);
    raise exception 'colleague must not read another user request';
  exception when insufficient_privilege or no_data_found then
    null;
  when others then
    if sqlerrm not like '%not found%' then raise; end if;
  end;
end $$;

-- Other company cannot read.
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000e103', true);
do $$
declare v_id uuid;
begin
  select request_id into v_id from expert1_ids;
  begin
    perform public.expert1_get_my_request(v_id);
    raise exception 'other company must not read';
  exception when others then
    if sqlerrm not like '%not found%' then raise; end if;
  end;
end $$;

-- Unassigned expert cannot read.
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000e201', true);
do $$
declare v_id uuid;
begin
  select request_id into v_id from expert1_ids;
  begin
    perform public.expert1_staff_get(v_id);
    raise exception 'unassigned expert must not read';
  exception when others then
    if sqlerrm not like '%not found%' then raise; end if;
  end;
end $$;

-- Auditor cannot open the queue.
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000e301', true);
do $$
begin
  begin
    perform public.expert1_staff_queue(null,null,null);
    raise exception 'auditor must not open the expert queue';
  exception when others then
    if sqlerrm not like '%Not authorized%' and sqlerrm not like '%authorized%' then raise; end if;
  end;
end $$;

-- Owner assigns expert 1.
select set_config('request.jwt.claim.sub', :'owner_id', true);
select public.expert1_assign_request(
  (select request_id from expert1_ids),
  '00000000-0000-0000-0000-00000000e201',
  0,
  'assign-1'
);

select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000e201', true);
select pg_temp.expert1_assert(
  public.expert1_staff_get((select request_id from expert1_ids)) ->> 'destination_place' = 'Verona',
  'assigned expert can read the case'
);

select public.expert1_staff_message(
  (select request_id from expert1_ids),
  'Confermare se la consegna e a Verona citta.',
  'requester',
  'ask-1'
);

select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000e101', true);
select public.expert1_add_clarification(
  (select request_id from expert1_ids),
  'Si, consegna a Verona.',
  'clarify-1'
);
select pg_temp.expert1_assert(
  public.expert1_get_my_request((select request_id from expert1_ids)) ->> 'status' = 'in_progress',
  'customer clarification returns the case to in_progress'
);

-- Internal note must stay hidden from the requester.
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000e201', true);
select public.expert1_staff_message(
  (select request_id from expert1_ids),
  'Nota interna riservata',
  'internal',
  'note-1'
);
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000e101', true);
select pg_temp.expert1_assert(
  public.expert1_get_my_request((select request_id from expert1_ids))::text not like '%Nota interna riservata%',
  'internal notes stay hidden from the requester'
);

select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000e201', true);
select public.expert1_send_response(
  (select request_id from expert1_ids),
  jsonb_build_object(
    'preview_hash','abcd1234',
    'lines', jsonb_build_array(jsonb_build_object(
      'request_line_id', (public.expert1_staff_get((select request_id from expert1_ids)) -> 'lines' -> 0 ->> 'id'),
      'valuation_kind','range',
      'price_min','850','price_max','890','price_unit','eur_t',
      'transport_term','included','vat_treatment','excluded',
      'valid_until', (current_date + 14)::text,
      'weight_kg','5000','amount_min','4250','amount_max','4450',
      'conversion_note','5000 kg = 5 t; 5 x 850/890'
    )),
    'recommendations', jsonb_build_array(
      jsonb_build_object('network_company_id','00000000-0000-0000-0000-00000000e401','company_name_snapshot','Fittizia Acciai Nord','motivation','Gamma tubi strutturali, stock da verificare'),
      jsonb_build_object('network_company_id','00000000-0000-0000-0000-00000000e402','company_name_snapshot','Fittizia Tubi Est','motivation','Copertura territoriale Veneto, stock da verificare')
    )
  ),
  'abcd1234',
  (public.expert1_staff_get((select request_id from expert1_ids)) ->> 'row_version')::integer,
  'send-1'
);

select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000e101', true);
select pg_temp.expert1_assert(
  (public.expert1_get_my_request((select request_id from expert1_ids)) -> 'responses' -> 0 -> 'lines' -> 0 ->> 'amount_min')::numeric = 4250,
  'customer reads 4250 after the expert response'
);
select pg_temp.expert1_assert(
  (public.expert1_get_my_request((select request_id from expert1_ids)) -> 'responses' -> 0 -> 'lines' -> 0 ->> 'amount_max')::numeric = 4450,
  'customer reads 4450 after the expert response'
);

-- Reassignment revokes the previous expert immediately.
select set_config('request.jwt.claim.sub', :'owner_id', true);
select public.expert1_assign_request(
  (select request_id from expert1_ids),
  '00000000-0000-0000-0000-00000000e202',
  1,
  'assign-2'
);
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000e201', true);
do $$
declare v_id uuid;
begin
  select request_id into v_id from expert1_ids;
  begin
    perform public.expert1_staff_get(v_id);
    raise exception 'revoked expert must lose read access';
  exception when others then
    if sqlerrm not like '%not found%' then raise; end if;
  end;
  begin
    perform public.expert1_send_response(v_id, '{"preview_hash":"x","lines":[]}'::jsonb, 'x', 1, 'send-revoked');
    raise exception 'revoked expert must lose send access';
  exception when others then
    if sqlerrm not like '%not found%' then raise; end if;
  end;
end $$;

-- Direct table access remains closed.
do $$
begin
  begin
    perform count(*) from public.expert1_price_requests;
    raise exception 'direct table read must fail';
  exception when insufficient_privilege then
    null;
  end;
end $$;

-- Case 2: three source lines, only two submitted; snapshot stays independent.
reset role;
insert into public.buyer_distintas(id, owner_user_id, organization_id, title, line_count)
values ('00000000-0000-0000-0000-00000000e501','00000000-0000-0000-0000-00000000e101','00000000-0000-0000-0000-00000000e001','Distinta EXPERT1',3);
insert into public.buyer_distinta_lines(
  id, distinta_id, line_position, description, quantity_mode, quantity, bar_length_m, weight_kg_m,
  line_meters, line_tonnes, target_eur_t, target_eur_m, target_total_eur
) values
  ('00000000-0000-0000-0000-00000000e511','00000000-0000-0000-0000-00000000e501',1,'Riga A valutabile','tonnes',5,null,10,500,5,800,8,4000),
  ('00000000-0000-0000-0000-00000000e512','00000000-0000-0000-0000-00000000e501',2,'Riga B incompleta','meters',10,null,10,10,0.1,800,8,80),
  ('00000000-0000-0000-0000-00000000e513','00000000-0000-0000-0000-00000000e501',3,'Riga C esclusa','tonnes',2,null,10,200,2,800,8,1600);

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000e101', true);
select set_config('request.jwt.claim.role','authenticated', true);
select public.expert1_create_request(
  jsonb_build_object(
    'destination_mode','delivery','destination_place','Verona','source_kind','distinta',
    'source_distinta_id','00000000-0000-0000-0000-00000000e501',
    'lines', jsonb_build_array(
      jsonb_build_object('product_description','Riga A valutabile','quantity','5','quantity_unit','t','source_line_id','00000000-0000-0000-0000-00000000e511'),
      jsonb_build_object('product_description','Riga B incompleta','quantity','10','quantity_unit','m','source_line_id','00000000-0000-0000-0000-00000000e512')
    )
  ),
  'idem-create-2'
) ->> 'id' as request2_id \gset

select pg_temp.expert1_assert(
  jsonb_array_length(public.expert1_get_my_request(:'request2_id'::uuid) -> 'lines') = 2,
  'only selected lines are stored'
);
select pg_temp.expert1_assert(
  public.expert1_get_my_request(:'request2_id'::uuid)::text not like '%Riga C esclusa%',
  'unselected third line stays out of the request'
);

reset role;
update public.buyer_distinta_lines set description = 'Riga A modificata dopo invio' where id = '00000000-0000-0000-0000-00000000e511';
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000e101', true);
select pg_temp.expert1_assert(
  public.expert1_get_my_request(:'request2_id'::uuid) -> 'lines' -> 0 ->> 'product_description' = 'Riga A valutabile',
  'submitted snapshot stays unchanged after Distinta edits'
);

select set_config('request.jwt.claim.sub', :'owner_id', true);
select public.expert1_assign_request(:'request2_id'::uuid, '00000000-0000-0000-0000-00000000e201', 0, 'assign-case2');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000e201', true);
select public.expert1_send_response(
  :'request2_id'::uuid,
  jsonb_build_object(
    'preview_hash','case2hash',
    'lines', jsonb_build_array(
      jsonb_build_object(
        'request_line_id', (public.expert1_staff_get(:'request2_id'::uuid) -> 'lines' -> 0 ->> 'id'),
        'valuation_kind','point','price_min','800','price_unit','eur_t',
        'transport_term','excluded','vat_treatment','excluded','valid_until',(current_date + 7)::text
      ),
      jsonb_build_object(
        'request_line_id', (public.expert1_staff_get(:'request2_id'::uuid) -> 'lines' -> 1 ->> 'id'),
        'valuation_kind','deepen','deepen_reason','Manca kg/m teorico'
      )
    ),
    'recommendations', '[]'::jsonb
  ),
  'case2hash',
  (public.expert1_staff_get(:'request2_id'::uuid) ->> 'row_version')::integer,
  'send-case2'
);

select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000e101', true);
select pg_temp.expert1_assert(
  exists (
    select 1
    from jsonb_array_elements(public.expert1_get_my_request(:'request2_id'::uuid) -> 'responses' -> 0 -> 'lines') line
    where line ->> 'valuation_kind' = 'point' and (line ->> 'amount_min')::numeric = 4000
  ),
  '5 t at 800 EUR/t is 4000 EUR'
);
select pg_temp.expert1_assert(
  exists (
    select 1
    from jsonb_array_elements(public.expert1_get_my_request(:'request2_id'::uuid) -> 'responses' -> 0 -> 'lines') line
    where line ->> 'valuation_kind' = 'deepen' and line ->> 'amount_min' is null
  ),
  'incomplete line has no fictitious amount'
);

-- Inverted range is rejected.
create temp table expert1_ids2(request_id uuid);
insert into expert1_ids2 values (:'request2_id'::uuid);
grant select on expert1_ids2 to authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000e201', true);
do $$
declare
  v_id uuid;
  v_line uuid;
  v_version integer;
begin
  select request_id into v_id from expert1_ids2;
  select (public.expert1_staff_get(v_id) -> 'lines' -> 0 ->> 'id')::uuid into v_line;
  select (public.expert1_staff_get(v_id) ->> 'row_version')::integer into v_version;
  begin
    perform public.expert1_send_response(
      v_id,
      jsonb_build_object(
        'preview_hash','bad',
        'lines', jsonb_build_array(jsonb_build_object(
          'request_line_id', v_line, 'valuation_kind','range',
          'price_min','900','price_max','800','price_unit','eur_t'
        ))
      ),
      'bad', v_version, 'send-bad-range'
    );
    raise exception 'inverted range must fail';
  exception when others then
    if sqlerrm like '%inverted range must fail%' then raise; end if;
    if sqlerrm not like '%Invalid price range%' then raise; end if;
  end;
end $$;

-- Correction creates a second visible version.
select public.expert1_send_response(
  :'request2_id'::uuid,
  jsonb_build_object(
    'preview_hash','case2corr',
    'lines', jsonb_build_array(
      jsonb_build_object(
        'request_line_id', (public.expert1_staff_get(:'request2_id'::uuid) -> 'lines' -> 0 ->> 'id'),
        'valuation_kind','point','price_min','810','price_unit','eur_t',
        'transport_term','excluded','vat_treatment','excluded'
      ),
      jsonb_build_object(
        'request_line_id', (public.expert1_staff_get(:'request2_id'::uuid) -> 'lines' -> 1 ->> 'id'),
        'valuation_kind','deepen','deepen_reason','Ancora incompleta'
      )
    )
  ),
  'case2corr',
  (public.expert1_staff_get(:'request2_id'::uuid) ->> 'row_version')::integer,
  'send-case2-corr'
);
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000e101', true);
select pg_temp.expert1_assert(
  jsonb_array_length(public.expert1_get_my_request(:'request2_id'::uuid) -> 'responses') = 2,
  'correction keeps the previous version'
);

-- Unpublished company cannot be recommended. Removed publication hides the profile on read.
reset role;
update public.network_companies set publication_status = 'draft' where id = '00000000-0000-0000-0000-00000000e401';
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000e101', true);
select pg_temp.expert1_assert(
  (public.expert1_get_my_request((select request_id from expert1_ids)) -> 'responses' -> 0 -> 'recommendations' -> 0 ->> 'visible') = 'false',
  'unpublished company is hidden on read'
);

-- Anonymous cannot execute customer RPCs.
reset role;
set local role anon;
do $$
begin
  begin
    perform public.expert1_list_my_requests();
    raise exception 'anon must not list requests';
  exception when insufficient_privilege then
    null;
  when others then
    if sqlerrm not like '%permission%' and sqlerrm not like '%Authenticated%' then raise; end if;
  end;
end $$;

rollback;
