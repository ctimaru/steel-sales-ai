-- TCI.E.2.C.2 candidate only; apply in a disposable DB, not migration trees.
-- Separate read bridge. Existing C1 synthetic guard, prepare/confirm and ACLs unchanged.
-- No service/admin client, caller-supplied actor/org, write, queue or capability issuance.
create function private.super_ai1_tci_commercial_preview_impl(
  p_secret text, p_rfq uuid, p_expected_supplier_ids uuid[]
) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $preview_impl$
declare
  a private.super_ai1_c1_admissions%rowtype;
  payload jsonb;
begin
  perform private.super_ai1_e1b2_session();
  if p_rfq is null or p_secret is null or p_secret !~ '^[0-9a-f]{64}$'
    or p_expected_supplier_ids is null or cardinality(p_expected_supplier_ids) not between 1 and 100
    or array_ndims(p_expected_supplier_ids) is distinct from 1
    or array_position(p_expected_supplier_ids,null::uuid) is not null
  then raise exception 'TCI_PREVIEW_ADMISSION' using errcode='42501'; end if;
  select * into a from private.super_ai1_c1_admissions
    where rfq_id=p_rfq and actor_id=auth.uid() for share nowait;
  if not found or a.revoked_at is not null or a.expires_at<=clock_timestamp()
    or a.secret_sha256 is distinct from private.super_ai1_e1b2_hash(p_secret)
  then raise exception 'TCI_PREVIEW_ADMISSION' using errcode='42501'; end if;
  perform 1 from public.buyer_rfq_campaigns c where c.id=p_rfq
    and c.organization_id=a.organization_id and c.owner_user_id=a.actor_id for update nowait;
  if not found or private.super_ai1_e1b2_owner_scope_at(p_rfq,false) is distinct from a.organization_id
  then raise exception 'TCI_PREVIEW_SCOPE' using errcode='42501'; end if;
  -- Owner-only canonical projection revalidates the live session, legal state,
  -- purchasing membership, licence, country, suppression and exact contacts.
  payload:=private.super_ai1_tci_commercial_preview(p_rfq,p_expected_supplier_ids);
  if a.expires_at<=clock_timestamp() or payload->'sendAllowed' is distinct from 'false'::jsonb
    or payload->'confirmationAllowed' is distinct from 'false'::jsonb
  then raise exception 'TCI_PREVIEW_ADMISSION' using errcode='42501'; end if;
  return payload;
end;
$preview_impl$;
revoke all on function private.super_ai1_tci_commercial_preview_impl(text,uuid,uuid[])
  from public,anon,authenticated,service_role;
grant execute on function private.super_ai1_tci_commercial_preview_impl(text,uuid,uuid[]) to authenticated;

create function public.super_ai1_tci_commercial_preview(
  p_secret text, p_rfq uuid, p_expected_supplier_ids uuid[]
) returns jsonb
language sql volatile security invoker set search_path = ''
as $preview$
  select private.super_ai1_tci_commercial_preview_impl(p_secret,p_rfq,p_expected_supplier_ids);
$preview$;
revoke all on function public.super_ai1_tci_commercial_preview(text,uuid,uuid[])
  from public,anon,authenticated,service_role;
grant execute on function public.super_ai1_tci_commercial_preview(text,uuid,uuid[]) to authenticated;
