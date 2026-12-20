-- COMM-CYCLE2.D — negotiation notes on comm_deal_events (tenant isolation).
begin;

create or replace function pg_temp.c2d_assert(ok boolean, msg text)
returns void language plpgsql as $$
begin
  if not coalesce(ok, false) then raise exception 'COMM-CYCLE2.D: %', msg; end if;
end;
$$;

create or replace function pg_temp.c2d_as(uid text)
returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', uid, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
end;
$$;

create or replace function pg_temp.c2d_denied(p_org uuid, p_rfq uuid, p_kind text, p_note text, p_fu timestamptz)
returns text language plpgsql as $$
begin
  perform public.comm_cycle2d_log(p_org, p_rfq, p_kind, p_note, p_fu);
  return 'ACCEPTED';
exception when others then
  return sqlerrm;
end;
$$;

insert into auth.users(id, email) values
('00000000-0000-0000-0000-00000000d2a1', 'c2d-sales@example.com'),
('00000000-0000-0000-0000-00000000d2b1', 'c2d-other@example.com')
on conflict (id) do nothing;

insert into public.organizations(id, name, slug, created_by, onboarding_status) values
('00000000-0000-0000-0000-00000000d201', 'C2D Org A', 'c2d-org-a', '00000000-0000-0000-0000-00000000d2a1', 'completed'),
('00000000-0000-0000-0000-00000000d202', 'C2D Org B', 'c2d-org-b', '00000000-0000-0000-0000-00000000d2b1', 'completed')
on conflict (id) do nothing;

insert into public.organization_memberships(organization_id, user_id, role, business_role, status, is_default) values
('00000000-0000-0000-0000-00000000d201', '00000000-0000-0000-0000-00000000d2a1', 'admin', 'sales_director', 'active', true),
('00000000-0000-0000-0000-00000000d202', '00000000-0000-0000-0000-00000000d2b1', 'admin', 'sales_director', 'active', true)
on conflict do nothing;

insert into public.rfqs(id, owner_id, organization_id, requested_at, status, priority, created_at) values
('00000000-0000-0000-0000-00000000d211', '00000000-0000-0000-0000-00000000d2a1', '00000000-0000-0000-0000-00000000d201', now(), 'in_progress', 'normal', now());

set local role authenticated;
select pg_temp.c2d_as('00000000-0000-0000-0000-00000000d2a1');
select public.comm_cycle2d_log(
  '00000000-0000-0000-0000-00000000d201',
  '00000000-0000-0000-0000-00000000d211',
  'note',
  'Cliente chiede sconto del 3%',
  (current_timestamp + interval '2 days')::timestamptz
);
select public.comm_cycle2d_log(
  '00000000-0000-0000-0000-00000000d201',
  '00000000-0000-0000-0000-00000000d211',
  'counter',
  'Controproposta €/t aggiornata in revisione bozza'
);

select pg_temp.c2d_assert(
  (select count(*) = 2 from public.comm_deal_events
    where organization_id = '00000000-0000-0000-0000-00000000d201'
      and deal_id = '00000000-0000-0000-0000-00000000d211'
      and action in ('negotiation_note', 'negotiation_counter')),
  'two negotiation events logged'
);

select pg_temp.c2d_as('00000000-0000-0000-0000-00000000d2b1');
select pg_temp.c2d_assert(
  coalesce(pg_temp.c2d_denied('00000000-0000-0000-0000-00000000d201', '00000000-0000-0000-0000-00000000d211', 'note', 'cross-tenant', null), '')
    not in ('ACCEPTED', ''),
  'cross-tenant denied'
);

rollback;