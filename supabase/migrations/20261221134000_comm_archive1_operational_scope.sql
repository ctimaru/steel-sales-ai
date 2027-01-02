-- Reversible removal from commercial workflows. No business record, state or
-- audit event is changed. The archive index deliberately contains no customer
-- names, text or Network identifiers. Applying this migration archives nothing.
create table public.commercial_archived_records (
  organization_id uuid not null references public.organizations(id) on delete restrict,
  entity_kind text not null check (entity_kind in (
    'companies','contacts','conversations','messages','rfqs','offers','orders',
    'rfq_lines','offer_lines','order_lines','commercial_threads','commercial_observations',
    'commercial_review_queue','comm_deal_events'
  )),
  entity_id text not null check (
    case when entity_kind in ('commercial_observations','commercial_review_queue')
      then entity_id ~ '^[1-9][0-9]{0,18}$'
      else entity_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
    end
  ),
  archive_group uuid not null,
  archived_at timestamptz not null default now(),
  primary key (organization_id, entity_kind, entity_id)
);

alter table public.commercial_archived_records enable row level security;
revoke all on table public.commercial_archived_records from public, anon, authenticated;
grant select (organization_id, entity_kind, entity_id)
  on table public.commercial_archived_records to authenticated;
grant select, insert, delete on table public.commercial_archived_records to service_role;
create policy commercial_archive_index_own_workspace on public.commercial_archived_records
  for select to authenticated using (public.is_organization_member(organization_id, false));
create index commercial_archive_restore_group
  on public.commercial_archived_records(organization_id, archive_group);

-- Existing permissive policies still apply and continue to establish membership.
-- Restrictive policies remove marked records before joins, counts or paging,
-- including the invoker-only commercial index and normalized explorer.
do $archive$
declare target text;
begin
  foreach target in array array[
    'companies','contacts','conversations','messages','rfqs','offers','orders',
    'rfq_lines','offer_lines','order_lines','commercial_threads','commercial_observations',
    'commercial_review_queue','comm_deal_events'
  ] loop
    execute format(
      'create policy commercial_archive_active on public.%1$I as restrictive for all to authenticated
         using (not exists (select 1 from public.commercial_archived_records a
           where a.organization_id=%1$I.organization_id and a.entity_kind=%2$L and a.entity_id=%1$I.id::text))
         with check (not exists (select 1 from public.commercial_archived_records a
           where a.organization_id=%1$I.organization_id and a.entity_kind=%2$L and a.entity_id=%1$I.id::text))',
      target,target
    );
  end loop;

  -- Protect new Sales entry points even when a client submits a retained UUID.
  -- A null, unarchived, or independently retained customer is unaffected.
  foreach target in array array['rfqs','offers','orders'] loop
    execute format(
      'create policy commercial_archive_active_customer_write on public.%1$I as restrictive for all to authenticated
         using (true)
         with check (not exists (select 1 from public.commercial_archived_records a
           where a.organization_id=%1$I.organization_id and a.entity_kind=''companies'' and a.entity_id=%1$I.company_id::text))',
      target
    );
  end loop;
end
$archive$;

comment on table public.commercial_archived_records is
  'Owner-operated reversible visibility overlay; retain canonical rows and immutable audit. Restore an archive by removing only its approved group from this index.';
