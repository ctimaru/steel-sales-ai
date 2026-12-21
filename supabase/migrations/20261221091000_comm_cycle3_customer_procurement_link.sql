-- COMM-CYCLE3.A.2: private durable origin for a buyer campaign.
-- Install only via the authorized OPS1 production procedure.
create table public.comm_cycle3_customer_procurement_links (
  campaign_id uuid primary key references public.buyer_rfq_campaigns(id) on delete cascade,
  organization_id uuid not null,
  customer_rfq_id uuid not null,
  created_at timestamptz not null default now(),
  foreign key (organization_id, customer_rfq_id)
    references public.rfqs(organization_id, id) on delete cascade
);
create index comm_cycle3_customer_procurement_origin_idx
  on public.comm_cycle3_customer_procurement_links(organization_id, customer_rfq_id, created_at desc);

alter table public.comm_cycle3_customer_procurement_links enable row level security;
revoke all on public.comm_cycle3_customer_procurement_links from public, anon, authenticated;
grant select on public.comm_cycle3_customer_procurement_links to authenticated;
grant insert (campaign_id, organization_id, customer_rfq_id)
  on public.comm_cycle3_customer_procurement_links to authenticated;

-- Both endpoints remain subject to their existing policies; membership alone
-- must not expose a private campaign to unrelated colleagues or suppliers.
create policy comm_cycle3_link_read on public.comm_cycle3_customer_procurement_links
for select to authenticated using (
  public.is_organization_member(organization_id, false)
  and exists (select 1 from public.rfqs r
    where r.id=customer_rfq_id and r.organization_id=comm_cycle3_customer_procurement_links.organization_id)
  and exists (select 1 from public.buyer_rfq_campaigns c
    where c.id=campaign_id and c.organization_id=comm_cycle3_customer_procurement_links.organization_id)
);
create policy comm_cycle3_link_create on public.comm_cycle3_customer_procurement_links
for insert to authenticated with check (
  public.is_organization_member(organization_id, true)
  and not private.office_write_denied(organization_id, 'purchasing')
  and exists (select 1 from public.rfqs r
    where r.id=customer_rfq_id and r.organization_id=comm_cycle3_customer_procurement_links.organization_id)
  and exists (select 1 from public.buyer_rfq_campaigns c
    where c.id=campaign_id and c.organization_id=comm_cycle3_customer_procurement_links.organization_id
      and c.owner_user_id=(select auth.uid()) and c.status='draft')
);

create function public.comm_cycle3_create_linked_campaign(
  p_distinta_id uuid,
  p_customer_rfq_id uuid,
  p_buyer_message text
)
returns uuid language plpgsql security invoker set search_path='' as $$
declare
  v_actor uuid := (select auth.uid());
  v_org uuid;
  v_campaign uuid;
begin
  if v_actor is null or p_customer_rfq_id is null then
    raise exception 'Customer request not accessible' using errcode='42501';
  end if;
  -- Serialize retries for this exact private snapshot, under existing owner RLS.
  select d.organization_id into v_org from public.buyer_distintas d
  where d.id=p_distinta_id and d.owner_user_id=v_actor and d.archived_at is null
  for update;
  if v_org is null or not public.is_organization_member(v_org, true)
     or private.office_write_denied(v_org, 'purchasing')
     or not exists(select 1 from public.rfqs r where r.id=p_customer_rfq_id and r.organization_id=v_org) then
    raise exception 'Customer request not accessible' using errcode='42501';
  end if;

  select c.id into v_campaign from public.buyer_rfq_campaigns c
  where c.source_distinta_id=p_distinta_id and c.organization_id=v_org and c.owner_user_id=v_actor
  order by c.created_at, c.id limit 1;
  if v_campaign is not null then
    if not exists(select 1 from public.comm_cycle3_customer_procurement_links l
      where l.campaign_id=v_campaign and l.customer_rfq_id=p_customer_rfq_id and l.organization_id=v_org) then
      raise exception 'Distinta already used by another request' using errcode='23505';
    end if;
    return v_campaign;
  end if;

  v_campaign := public.rfqh1_create_campaign_from_distinta(p_distinta_id, null, p_buyer_message);
  insert into public.comm_cycle3_customer_procurement_links(campaign_id, organization_id, customer_rfq_id)
  values(v_campaign, v_org, p_customer_rfq_id);
  return v_campaign;
end;
$$;
revoke all on function public.comm_cycle3_create_linked_campaign(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.comm_cycle3_create_linked_campaign(uuid, uuid, text) to authenticated;

-- COMM-CYCLE3.A.5: reuse the existing audited order-link RPC; no issuance.
create or replace function private.rfqh7_link_commercial_order_impl(
  p_po_draft_id uuid,
  p_order_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_user_id uuid:=auth.uid();
  v_po public.buyer_purchase_order_drafts%rowtype;
  v_order public.orders%rowtype;
  v_customer_rfq_id uuid;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode='42501';
  end if;

  select * into v_po
  from public.buyer_purchase_order_drafts p
  where p.id=p_po_draft_id
    and p.owner_user_id=v_user_id
  for update;

  if not found then
    raise exception 'PO draft not found or not accessible' using errcode='42501';
  end if;

  select * into v_order
  from public.orders o
  where o.id=p_order_id
    and o.organization_id=v_po.organization_id
  for share;

  if not found then
    raise exception 'Commercial order not found in the same organization';
  end if;

  if not public.is_organization_member(v_po.organization_id,false) then
    raise exception 'Organization access required' using errcode='42501';
  end if;

  select l.customer_rfq_id into v_customer_rfq_id
  from public.comm_cycle3_customer_procurement_links l
  where l.campaign_id=v_po.rfq_id and l.organization_id=v_po.organization_id;

  -- Only campaigns in the new linked customer flow get the stricter contract.
  -- Existing standalone purchase flows keep their original behavior.
  if v_customer_rfq_id is not null then
    if not public.is_organization_member(v_po.organization_id,true)
       or private.office_write_denied(v_po.organization_id,'purchasing')
       or v_order.rfq_id is distinct from v_customer_rfq_id
       or coalesce(v_order.status::text,'') not in ('confirmed','in_production','ready','shipped','delivered') then
      raise exception 'Customer order not eligible for this linked purchase draft' using errcode='42501';
    end if;
    if v_po.commercial_order_id=p_order_id and v_po.status<>'cancelled' then
      return jsonb_build_object('po_draft_id',v_po.id,'commercial_order_id',p_order_id);
    end if;
    if v_po.status<>'draft' or v_po.commercial_order_id is not null then
      raise exception 'Purchase draft already linked or not editable' using errcode='23505';
    end if;
  end if;

  update public.buyer_purchase_order_drafts
  set commercial_order_id=p_order_id,updated_at=now()
  where id=v_po.id;

  perform private.rfqh3_log_event(
    v_po.rfq_id,v_po.supplier_id,v_user_id,v_po.organization_id,
    'purchase_order_commercial_order_linked',
    jsonb_build_object(
      'po_draft_id',v_po.id,
      'commercial_order_id',p_order_id
    ),
    v_user_id
  );

  return jsonb_build_object(
    'po_draft_id',v_po.id,
    'commercial_order_id',p_order_id
  );
end;
$$;
