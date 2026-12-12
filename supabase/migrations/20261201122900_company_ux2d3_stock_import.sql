-- COMPANY-UX2.D.3 — governed CSV/XLSX imports into private drafts only.
-- No data migration. Existing stock writer and claim/admin authorization are reused.
-- Each RPC call is one transaction; duplicates anywhere in the company are skipped.
create or replace function private.company_ux2d3_import_drafts_impl(
  p_org uuid, p_company uuid, p_rows jsonb
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $d3$
declare
  v_row jsonb;
  v_kind text;
  v_product text;
  v_standard text;
  v_grade text;
  v_dimensions text;
  v_location text;
  v_unit text;
  v_available date;
  v_quantity numeric;
  v_created integer := 0;
  v_skipped integer := 0;
  v_row_count integer;
  v_keys text[] := array[
    'kind','product_name','quantity','unit','standard','grade','dimensions','location','available_on'
  ];
begin
  if (select auth.uid()) is null
     or not private.netprofile_ux1b_can_manage(p_org, p_company) then
    raise exception 'Approved company claim and active admin membership required'
      using errcode = '42501';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'Invalid stock import batch' using errcode = '22023';
  end if;
  v_row_count := jsonb_array_length(p_rows);
  if v_row_count not between 1 and 50 then
    raise exception 'Stock import batch must contain 1 to 50 records' using errcode = '22023';
  end if;

  -- Prevent two imports of the same company from creating the same draft concurrently.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_org::text || ':' || p_company::text, 0)
  );
  for v_row in select value from jsonb_array_elements(p_rows) as entry(value) loop
    if jsonb_typeof(v_row) <> 'object'
       or not (v_row ?& v_keys)
       or v_row - v_keys <> '{}'::jsonb
       or jsonb_typeof(v_row->'kind') <> 'string'
       or jsonb_typeof(v_row->'product_name') <> 'string'
       or jsonb_typeof(v_row->'unit') <> 'string'
       or jsonb_typeof(v_row->'quantity') <> 'number'
       or jsonb_typeof(v_row->'standard') not in ('string','null')
       or jsonb_typeof(v_row->'grade') not in ('string','null')
       or jsonb_typeof(v_row->'dimensions') not in ('string','null')
       or jsonb_typeof(v_row->'location') not in ('string','null')
       or jsonb_typeof(v_row->'available_on') not in ('string','null') then
      raise exception 'Invalid stock import fields' using errcode = '22023';
    end if;

    v_kind := btrim(v_row->>'kind');
    v_product := btrim(v_row->>'product_name');
    v_standard := nullif(btrim(coalesce(v_row->>'standard', '')), '');
    v_grade := nullif(btrim(coalesce(v_row->>'grade', '')), '');
    v_dimensions := nullif(btrim(coalesce(v_row->>'dimensions', '')), '');
    v_location := nullif(btrim(coalesce(v_row->>'location', '')), '');
    v_unit := btrim(v_row->>'unit');
    v_quantity := (v_row->>'quantity')::numeric;

    if v_kind not in ('stock','incoming','production')
       or v_unit not in ('t','kg','m','bars','pcs')
       or char_length(v_product) not between 2 and 180
       or char_length(coalesce(v_standard, '')) > 90
       or char_length(coalesce(v_grade, '')) > 90
       or char_length(coalesce(v_dimensions, '')) > 160
       or char_length(coalesce(v_location, '')) > 180
       or v_quantity <= 0 or v_quantity > 1000000000
       or v_quantity <> round(v_quantity, 3) then
      raise exception 'Invalid stock import data' using errcode = '22023';
    end if;

    v_available := null;
    if v_kind <> 'stock' and v_row->>'available_on' is not null then
      if (v_row->>'available_on') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
        raise exception 'Invalid stock import date' using errcode = '22023';
      end if;
      v_available := (v_row->>'available_on')::date;
    end if;
    if v_kind = 'stock' and v_row->>'available_on' is not null then
      raise exception 'Stock cannot have a future availability date' using errcode = '22023';
    end if;

    -- Identity deliberately excludes quantity. Re-imports never overwrite old
    -- declarations, even when their quantity changed; an admin must edit that row.
    if exists (
      select 1 from private.netprofile_ux1b_inventory i
      where i.organization_id = p_org and i.company_id = p_company
        and i.publication_status in ('draft','published')
        and i.kind = v_kind and i.unit = v_unit
        and regexp_replace(lower(btrim(i.product_name)), '[[:space:]]+', ' ', 'g')
          = regexp_replace(lower(v_product), '[[:space:]]+', ' ', 'g')
        and regexp_replace(lower(btrim(coalesce(i.standard,''))), '[[:space:]]+', ' ', 'g')
          = regexp_replace(lower(coalesce(v_standard,'')), '[[:space:]]+', ' ', 'g')
        and regexp_replace(lower(btrim(coalesce(i.grade,''))), '[[:space:]]+', ' ', 'g')
          = regexp_replace(lower(coalesce(v_grade,'')), '[[:space:]]+', ' ', 'g')
        and regexp_replace(lower(btrim(coalesce(i.dimensions,''))), '[[:space:]]+', ' ', 'g')
          = regexp_replace(lower(coalesce(v_dimensions,'')), '[[:space:]]+', ' ', 'g')
        and regexp_replace(lower(btrim(coalesce(i.location,''))), '[[:space:]]+', ' ', 'g')
          = regexp_replace(lower(coalesce(v_location,'')), '[[:space:]]+', ' ', 'g')
        and i.available_on is not distinct from v_available
    ) then
      v_skipped := v_skipped + 1;
      continue;
    end if;

    -- Reuse the governed writer, event audit and publication guards.
    perform private.netprofile_ux1b_upsert_impl(
      p_org, p_company, null, v_kind, v_product, v_standard, v_grade,
      v_dimensions, v_quantity, v_unit, v_location, v_available, 'draft'
    );
    v_created := v_created + 1;
  end loop;

  return jsonb_build_object(
    'status', 'saved', 'created', v_created, 'skipped_existing', v_skipped,
    'requested', v_row_count, 'publication_status', 'draft'
  );
end;
$d3$;

create or replace function public.company_ux2d3_import_drafts(
  p_organization_id uuid, p_company_id uuid, p_rows jsonb
) returns jsonb
language sql
security invoker
set search_path = ''
as $d3$
  select private.company_ux2d3_import_drafts_impl(
    p_organization_id, p_company_id, p_rows
  );
$d3$;

revoke all on function private.company_ux2d3_import_drafts_impl(uuid,uuid,jsonb) from public, anon;
grant execute on function private.company_ux2d3_import_drafts_impl(uuid,uuid,jsonb) to authenticated;
revoke all on function public.company_ux2d3_import_drafts(uuid,uuid,jsonb) from public, anon;
grant execute on function public.company_ux2d3_import_drafts(uuid,uuid,jsonb) to authenticated;

comment on function public.company_ux2d3_import_drafts(uuid,uuid,jsonb) is
  'COMPANY-UX2.D.3: approved admin CSV/XLSX inventory import, private drafts only, transactional batches and company-wide deduplication.';
