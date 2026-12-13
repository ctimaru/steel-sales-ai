-- TCI.E.2.C.1 — private candidate; not an installed migration or exposed RPC.
-- The projection helper is owner-only and never authorizes or reads live data.
-- The reader reuses the canonical session, scope and material checks.
-- Existing C1 synthetic admission, prepare, confirm and transport are untouched.
create function private.super_ai1_tci_preview_payload(
  p_rfq uuid, p_expected_supplier_ids uuid[], p_projection jsonb
) returns jsonb
language plpgsql immutable security invoker set search_path = ''
as $preview_payload$
declare
  actual uuid[];
  expected uuid[];
  recipients jsonb;
  lines jsonb;
begin
  if p_rfq is null or p_expected_supplier_ids is null
    or cardinality(p_expected_supplier_ids) not between 1 and 100
    or array_ndims(p_expected_supplier_ids) is distinct from 1
    or array_position(p_expected_supplier_ids,null::uuid) is not null
  then raise exception 'TCI_PREVIEW_INPUT' using errcode='22023'; end if;
  select array_agg(distinct v order by v) into expected
    from unnest(p_expected_supplier_ids) v;
  if cardinality(expected)<>cardinality(p_expected_supplier_ids)
  then raise exception 'TCI_PREVIEW_INPUT' using errcode='22023'; end if;
  if jsonb_typeof(p_projection) is distinct from 'object'
    or p_projection->>'rfqId' is distinct from p_rfq::text
    or jsonb_typeof(p_projection->'title') is distinct from 'string'
    or jsonb_typeof(p_projection->'buyerOrganizationName') is distinct from 'string'
    or length(p_projection->>'title') not between 1 and 400
    or length(p_projection->>'buyerOrganizationName') not between 1 and 400
    or jsonb_typeof(p_projection->'recipients') is distinct from 'array'
    or jsonb_typeof(p_projection->'lines') is distinct from 'array'
  then raise exception 'TCI_PREVIEW_PROJECTION' using errcode='42501'; end if;
  if jsonb_array_length(p_projection->'recipients') not between 1 and 100
    or jsonb_array_length(p_projection->'lines') not between 1 and 200
  then raise exception 'TCI_PREVIEW_PROJECTION' using errcode='42501'; end if;
  if exists(select 1 from jsonb_array_elements(p_projection->'recipients') r
    where jsonb_typeof(r) is distinct from 'object'
      or coalesce(r->>'id','') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
      or jsonb_typeof(r->'email') is distinct from 'string'
      or length(r->>'email') not between 3 and 254
      or coalesce(r->>'email','') !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
      or jsonb_typeof(r->'name') is null
      or jsonb_typeof(r->'name') not in ('string','null')
      or coalesce(length(r->>'name'),0)>400)
  then raise exception 'TCI_PREVIEW_PROJECTION' using errcode='42501'; end if;
  select array_agg((r->>'id')::uuid order by (r->>'id')::uuid),
    jsonb_agg(jsonb_build_object('id',r->'id','name',r->'name','email',r->'email') order by r->>'id')
    into actual,recipients from jsonb_array_elements(p_projection->'recipients') r;
  if actual is distinct from expected
  then raise exception 'TCI_PREVIEW_RECIPIENTS_CHANGED' using errcode='42501'; end if;
  if exists(select 1 from jsonb_array_elements(p_projection->'lines') l
    where jsonb_typeof(l) is distinct from 'object'
      or jsonb_typeof(l->'position') is distinct from 'number'
      or jsonb_typeof(l->'description') is distinct from 'string'
      or length(l->>'description') not between 1 and 4000
      or jsonb_typeof(l->'quantityMode') is distinct from 'string'
      or coalesce(l->>'quantityMode','') not in ('bars','meters','tonnes')
      or jsonb_typeof(l->'quantity') is distinct from 'number'
      or jsonb_typeof(l->'weightKgM') is distinct from 'number'
      or jsonb_typeof(l->'lineMeters') is distinct from 'number'
      or jsonb_typeof(l->'lineTonnes') is distinct from 'number'
      or jsonb_typeof(l->'barLengthM') is null
      or jsonb_typeof(l->'barLengthM') not in ('number','null')
      or exists(select 1 from unnest(array['standardCode','gradeCode','finishCode','note']) k
        where jsonb_typeof(l->k) is null or jsonb_typeof(l->k) not in ('string','null')
        or coalesce(length(l->>k),0)>case when k='note' then 4000 else 400 end))
  then raise exception 'TCI_PREVIEW_PROJECTION' using errcode='42501'; end if;
  select jsonb_agg(jsonb_build_object('position',l->'position','description',l->'description',
    'standardCode',l->'standardCode','gradeCode',l->'gradeCode','finishCode',l->'finishCode',
    'quantityMode',l->'quantityMode','quantity',l->'quantity','barLengthM',l->'barLengthM',
    'weightKgM',l->'weightKgM','lineMeters',l->'lineMeters','lineTonnes',l->'lineTonnes','note',l->'note')
    order by ord)
    into lines from jsonb_array_elements(p_projection->'lines') with ordinality v(l,ord);
  return jsonb_build_object('contract','tci-commercial-preview-v1','mode','read_only_preview',
    'sendAllowed',false,'confirmationAllowed',false,'rfqId',p_rfq,
    'title',p_projection->'title','buyerOrganizationName',p_projection->'buyerOrganizationName',
    'recipients',recipients,'lines',lines);
end;
$preview_payload$;
revoke all on function private.super_ai1_tci_preview_payload(uuid,uuid[],jsonb)
  from public,anon,authenticated,service_role;

create function private.super_ai1_tci_commercial_preview(
  p_rfq uuid, p_expected_supplier_ids uuid[]
) returns jsonb
language plpgsql volatile security invoker set search_path = ''
as $commercial_preview$
declare
  projection jsonb;
begin
  if auth.uid() is null or p_rfq is null or p_expected_supplier_ids is null
    or cardinality(p_expected_supplier_ids) not between 1 and 100
  then raise exception 'TCI_PREVIEW_SCOPE' using errcode='42501'; end if;
  -- Same canonical reader checks the actual session, owner, organization,
  -- purchasing role, legal state, licence, exact current contact and suppression.
  -- It acquires locks but does not insert, update, queue or issue capabilities.
  projection := private.super_ai1_e1b2_review_projection(p_rfq);
  return private.super_ai1_tci_preview_payload(p_rfq,p_expected_supplier_ids,projection);
end;
$commercial_preview$;
revoke all on function private.super_ai1_tci_commercial_preview(uuid,uuid[])
  from public,anon,authenticated,service_role;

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
