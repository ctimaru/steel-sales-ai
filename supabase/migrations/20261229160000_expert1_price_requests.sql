-- EXPERT1 — Private price requests to authorized Smart Steel Sales experts.
-- Additive. Module is OFF by default. No supplier dispatch, no public prices.

alter table public.platform_permissions
  drop constraint platform_permissions_area_check;

alter table public.platform_permissions
  add constraint platform_permissions_area_check
  check (area in (
    'platform','registrations','discovery','claims','knowledge',
    'network_trust','tenant_access','price_requests'
  ));

insert into public.platform_permissions (
  permission_key, area, action, risk_level, description, is_root_only
) values
  ('price_requests.queue','price_requests','queue','medium',
   'Open the private expert price-request queue for authorized cases.', false),
  ('price_requests.work','price_requests','work','high',
   'Take, clarify and answer assigned expert price requests.', false),
  ('price_requests.assign','price_requests','assign','high',
   'Assign or reassign expert price requests to authorized staff.', true)
on conflict (permission_key) do update
set area=excluded.area, action=excluded.action, risk_level=excluded.risk_level,
    description=excluded.description, is_root_only=excluded.is_root_only;

insert into public.platform_roles(role_key,label,description,status,is_system_role)
values (
  'price_expert',
  'Price Expert',
  'Answers assigned private price requests. No general customer, tenant or staff-admin privileges.',
  'active',
  true
)
on conflict (role_key) do update
set label=excluded.label, description=excluded.description, status='active', is_system_role=true;

insert into public.platform_role_permissions(role_key, permission_key) values
  ('price_expert','platform.console.access'),
  ('price_expert','price_requests.queue'),
  ('price_expert','price_requests.work')
on conflict do nothing;

create table public.expert1_module_settings (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid null references auth.users(id) on delete set null
);

insert into public.expert1_module_settings(singleton, enabled) values (true, false);

create table public.expert1_price_requests (
  id uuid primary key default gen_random_uuid(),
  public_code text not null unique,
  organization_id uuid not null references public.organizations(id) on delete restrict,
  requester_user_id uuid not null references auth.users(id) on delete restrict,
  status text not null default 'new',
  destination_mode text not null,
  destination_place text not null,
  purpose text null,
  notes text null,
  needed_by date null,
  source_kind text not null default 'manual',
  source_distinta_id uuid null,
  source_label text null,
  assigned_user_id uuid null references auth.users(id) on delete set null,
  assignment_version integer not null default 0,
  row_version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  closed_at timestamptz null,
  constraint expert1_price_requests_status_check
    check (status in ('new','in_progress','waiting_info','answered','closed')),
  constraint expert1_price_requests_destination_mode_check
    check (destination_mode in ('delivery','pickup')),
  constraint expert1_price_requests_destination_place_check
    check (char_length(btrim(destination_place)) between 2 and 160),
  constraint expert1_price_requests_source_kind_check
    check (source_kind in ('manual','calculator','distinta','super_ai1','direct')),
  constraint expert1_price_requests_purpose_check
    check (purpose is null or char_length(purpose) <= 500),
  constraint expert1_price_requests_notes_check
    check (notes is null or char_length(notes) <= 2000)
);

create index expert1_price_requests_queue_idx
  on public.expert1_price_requests (status, created_at);
create index expert1_price_requests_assignee_idx
  on public.expert1_price_requests (assigned_user_id, status, created_at);
create index expert1_price_requests_requester_idx
  on public.expert1_price_requests (requester_user_id, organization_id, created_at desc);
create index expert1_price_requests_org_idx
  on public.expert1_price_requests (organization_id, created_at desc);

create table public.expert1_price_request_lines (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.expert1_price_requests(id) on delete restrict,
  line_no integer not null,
  product_description text not null,
  geometry text null,
  dimensions text null,
  thickness text null,
  standard_code text null,
  grade_code text null,
  finish_code text null,
  length_m numeric(12,4) null,
  quantity numeric(14,4) not null,
  quantity_unit text not null,
  weight_kg_m numeric(14,6) null,
  ambiguities text[] not null default '{}',
  source_line_id text null,
  snapshot jsonb not null,
  created_at timestamptz not null default now(),
  constraint expert1_lines_line_no_check check (line_no between 1 and 200),
  constraint expert1_lines_product_check
    check (char_length(btrim(product_description)) between 2 and 400),
  constraint expert1_lines_quantity_check check (quantity > 0),
  constraint expert1_lines_unit_check
    check (quantity_unit in ('kg','t','m','bars','pcs')),
  constraint expert1_lines_unique unique (request_id, line_no)
);

create table public.expert1_assignments (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.expert1_price_requests(id) on delete restrict,
  assignee_user_id uuid not null references auth.users(id) on delete restrict,
  assigned_by uuid not null references auth.users(id) on delete restrict,
  assigned_at timestamptz not null default now(),
  revoked_at timestamptz null,
  reason text null
);

create unique index expert1_assignments_one_active_idx
  on public.expert1_assignments (request_id)
  where revoked_at is null;

create table public.expert1_messages (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.expert1_price_requests(id) on delete restrict,
  author_user_id uuid not null references auth.users(id) on delete restrict,
  author_kind text not null,
  visibility text not null,
  body text not null,
  created_at timestamptz not null default now(),
  constraint expert1_messages_author_kind_check
    check (author_kind in ('requester','owner','expert','system')),
  constraint expert1_messages_visibility_check
    check (visibility in ('requester','internal')),
  constraint expert1_messages_body_check
    check (char_length(btrim(body)) between 1 and 4000)
);

create index expert1_messages_request_idx
  on public.expert1_messages (request_id, created_at);

create table public.expert1_drafts (
  request_id uuid not null references public.expert1_price_requests(id) on delete restrict,
  author_user_id uuid not null references auth.users(id) on delete restrict,
  payload jsonb not null,
  preview_hash text null,
  updated_at timestamptz not null default now(),
  primary key (request_id, author_user_id)
);

create table public.expert1_response_versions (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.expert1_price_requests(id) on delete restrict,
  version_no integer not null,
  author_user_id uuid not null references auth.users(id) on delete restrict,
  preview_hash text not null,
  sent_at timestamptz not null default now(),
  disclaimer text not null,
  constraint expert1_response_versions_unique unique (request_id, version_no)
);

create table public.expert1_response_lines (
  id uuid primary key default gen_random_uuid(),
  response_version_id uuid not null references public.expert1_response_versions(id) on delete restrict,
  request_line_id uuid not null references public.expert1_price_request_lines(id) on delete restrict,
  valuation_kind text not null,
  price_min numeric(14,4) null,
  price_max numeric(14,4) null,
  currency text not null default 'EUR',
  price_unit text null,
  yield_place text null,
  transport_term text null,
  vat_treatment text null,
  valuation_date date null,
  valid_until date null,
  availability_note text null,
  comment text null,
  deepen_reason text null,
  weight_kg numeric(16,4) null,
  amount_min numeric(16,4) null,
  amount_max numeric(16,4) null,
  conversion_note text null,
  constraint expert1_response_lines_kind_check
    check (valuation_kind in ('point','range','deepen')),
  constraint expert1_response_lines_currency_check check (currency = 'EUR'),
  constraint expert1_response_lines_unit_check
    check (price_unit is null or price_unit in ('eur_t','eur_m')),
  constraint expert1_response_lines_transport_check
    check (transport_term is null or transport_term in ('included','excluded','tbd')),
  constraint expert1_response_lines_vat_check
    check (vat_treatment is null or vat_treatment in ('excluded','included','tbd')),
  constraint expert1_response_lines_unique unique (response_version_id, request_line_id)
);

create table public.expert1_recommendations (
  id uuid primary key default gen_random_uuid(),
  response_version_id uuid not null references public.expert1_response_versions(id) on delete restrict,
  request_line_id uuid null references public.expert1_price_request_lines(id) on delete restrict,
  network_company_id uuid null references public.network_companies(id) on delete restrict,
  company_name_snapshot text null,
  motivation text not null,
  commercial_relationship text null,
  general_channel_note text null,
  sort_no integer not null default 1,
  constraint expert1_recommendations_motivation_check
    check (char_length(btrim(motivation)) between 3 and 1000),
  constraint expert1_recommendations_target_check
    check (network_company_id is not null or nullif(btrim(coalesce(general_channel_note,'')),'') is not null)
);

create table public.expert1_events (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.expert1_price_requests(id) on delete restrict,
  event_type text not null,
  actor_user_id uuid null references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb
);

create index expert1_events_request_idx on public.expert1_events (request_id, created_at);

create table public.expert1_idempotency (
  actor_user_id uuid not null references auth.users(id) on delete cascade,
  action_key text not null,
  request_id uuid null,
  result jsonb not null,
  created_at timestamptz not null default now(),
  primary key (actor_user_id, action_key)
);

create table public.expert1_notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_user_id uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null references public.expert1_price_requests(id) on delete restrict,
  event_type text not null,
  title text not null,
  body text not null,
  href text not null,
  idempotency_key text not null unique,
  created_at timestamptz not null default now(),
  read_at timestamptz null
);

create index expert1_notifications_recipient_idx
  on public.expert1_notifications (recipient_user_id, created_at desc);

alter table public.expert1_module_settings enable row level security;
alter table public.expert1_price_requests enable row level security;
alter table public.expert1_price_request_lines enable row level security;
alter table public.expert1_assignments enable row level security;
alter table public.expert1_messages enable row level security;
alter table public.expert1_drafts enable row level security;
alter table public.expert1_response_versions enable row level security;
alter table public.expert1_response_lines enable row level security;
alter table public.expert1_recommendations enable row level security;
alter table public.expert1_events enable row level security;
alter table public.expert1_idempotency enable row level security;
alter table public.expert1_notifications enable row level security;

revoke all on table
  public.expert1_module_settings,
  public.expert1_price_requests,
  public.expert1_price_request_lines,
  public.expert1_assignments,
  public.expert1_messages,
  public.expert1_drafts,
  public.expert1_response_versions,
  public.expert1_response_lines,
  public.expert1_recommendations,
  public.expert1_events,
  public.expert1_idempotency,
  public.expert1_notifications
from public, anon, authenticated;

-- Direct table reads stay closed. All access goes through SECURITY DEFINER RPCs.
-- The module flag is the only browser-readable column set: public.expert1_module_status()
-- is SECURITY INVOKER so anonymous callers never receive a public SECURITY DEFINER.

create or replace function private.expert1_module_enabled()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select enabled from public.expert1_module_settings where singleton), false);
$$;

create or replace function private.expert1_require_module()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.expert1_module_enabled() then
    raise exception 'EXPERT1 module disabled' using errcode = 'P0001';
  end if;
end;
$$;

create or replace function private.expert1_is_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_platform_superadmin();
$$;

create or replace function private.expert1_is_active_expert(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.platform_staff ps
    join public.platform_staff_roles psr
      on psr.user_id = ps.user_id and psr.status = 'active' and psr.role_key = 'price_expert'
    join public.platform_roles pr
      on pr.role_key = psr.role_key and pr.status = 'active'
    where ps.user_id = p_user and ps.status = 'active'
  );
$$;

create or replace function private.expert1_active_org(p_user uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.organization_id
  from public.organization_memberships m
  where m.user_id = p_user and m.status = 'active'
  order by m.is_default desc, m.created_at asc
  limit 1;
$$;

create or replace function private.expert1_can_read_request(p_request public.expert1_price_requests)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
begin
  if v_user is null then
    return false;
  end if;
  if p_request.requester_user_id = v_user
     and p_request.organization_id = private.expert1_active_org(v_user) then
    return true;
  end if;
  if private.expert1_is_owner() then
    return true;
  end if;
  if private.expert1_is_active_expert(v_user)
     and p_request.assigned_user_id = v_user then
    return true;
  end if;
  return false;
end;
$$;

create or replace function private.expert1_line_amount(
  p_quantity numeric,
  p_unit text,
  p_length_m numeric,
  p_weight_kg_m numeric,
  p_price numeric,
  p_price_unit text
) returns table(weight_kg numeric, amount numeric, conversion_note text)
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_kg numeric;
  v_note text;
begin
  if p_price is null or p_price <= 0 then
    return query select null::numeric, null::numeric, 'Prezzo assente: nessun importo';
    return;
  end if;
  if p_unit = 'kg' then
    v_kg := p_quantity; v_note := 'Quantità già in kg';
  elsif p_unit = 't' then
    v_kg := p_quantity * 1000; v_note := 'Conversione t → kg (×1000)';
  elsif p_weight_kg_m is not null and p_weight_kg_m > 0 and p_unit = 'm' then
    v_kg := p_quantity * p_weight_kg_m; v_note := 'Metri × kg/m teorico';
  elsif p_weight_kg_m is not null and p_weight_kg_m > 0 and p_unit = 'bars' and p_length_m is not null and p_length_m > 0 then
    v_kg := p_quantity * p_length_m * p_weight_kg_m; v_note := 'Barre × lunghezza × kg/m teorico';
  else
    v_kg := null; v_note := 'Peso non calcolabile con i dati disponibili';
  end if;

  if p_price_unit = 'eur_t' then
    if v_kg is null then
      return query select null::numeric, null::numeric, v_note;
    else
      return query select round(v_kg, 4), round((v_kg / 1000) * p_price, 4), v_note || '; importo = t × €/t';
    end if;
    return;
  end if;
  if p_price_unit = 'eur_m' then
    if p_unit = 'm' then
      return query select v_kg, round(p_quantity * p_price, 4), 'Metri × €/m';
    elsif p_unit = 'bars' and p_length_m is not null and p_length_m > 0 then
      return query select v_kg, round(p_quantity * p_length_m * p_price, 4), 'Barre × lunghezza × €/m';
    elsif v_kg is not null and p_weight_kg_m is not null and p_weight_kg_m > 0 then
      return query select round(v_kg, 4), round((v_kg / p_weight_kg_m) * p_price, 4), 'Peso → metri tramite kg/m, poi × €/m';
    else
      return query select v_kg, null::numeric, 'Conversione €/m richiede metri o kg/m';
    end if;
    return;
  end if;
  return query select v_kg, null::numeric, 'Unità di prezzo assente';
end;
$$;

create or replace function private.expert1_can_work_request(p_request public.expert1_price_requests)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
begin
  if v_user is null or p_request.status = 'closed' then
    return false;
  end if;
  if private.expert1_is_owner() then
    return true;
  end if;
  return private.expert1_is_active_expert(v_user)
     and p_request.assigned_user_id = v_user;
end;
$$;

create or replace function private.expert1_notify(
  p_recipient uuid,
  p_request uuid,
  p_event text,
  p_title text,
  p_body text,
  p_href text,
  p_key text
) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_recipient is null then
    return;
  end if;
  insert into public.expert1_notifications(
    recipient_user_id, request_id, event_type, title, body, href, idempotency_key
  ) values (
    p_recipient, p_request, p_event, p_title, p_body, p_href, p_key
  )
  on conflict (idempotency_key) do nothing;
end;
$$;

create or replace function private.expert1_event(
  p_request uuid, p_type text, p_actor uuid, p_metadata jsonb default '{}'::jsonb
) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.expert1_events(request_id, event_type, actor_user_id, metadata)
  values (p_request, p_type, p_actor, coalesce(p_metadata, '{}'::jsonb));
end;
$$;

create or replace function private.expert1_owner_user_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select user_id from public.platform_user_roles
  where role = 'platform_superadmin' and status = 'active'
  limit 1;
$$;

create policy expert1_module_settings_flag_read
  on public.expert1_module_settings
  for select
  to anon, authenticated
  using (singleton);

grant select (singleton, enabled) on table public.expert1_module_settings to anon, authenticated;

create or replace function public.expert1_module_status()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'enabled',
    coalesce((select s.enabled from public.expert1_module_settings s where s.singleton), false)
  );
$$;

revoke all on function public.expert1_module_status() from public;
grant execute on function public.expert1_module_status() to anon, authenticated;

create or replace function public.expert1_set_module_enabled(p_enabled boolean, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_platform_permission('platform.settings.manage');
  if nullif(btrim(coalesce(p_reason,'')), '') is null then
    raise exception 'Reason required' using errcode = '22023';
  end if;
  update public.expert1_module_settings
     set enabled = coalesce(p_enabled,false),
         updated_at = now(),
         updated_by = (select auth.uid())
   where singleton;
  return public.expert1_module_status();
end;
$$;

revoke all on function public.expert1_set_module_enabled(boolean, text) from public, anon;
grant execute on function public.expert1_set_module_enabled(boolean, text) to authenticated;

create or replace function public.expert1_create_request(
  p_payload jsonb,
  p_idempotency_key text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_org uuid;
  v_existing jsonb;
  v_id uuid;
  v_code text;
  v_line jsonb;
  v_no integer := 0;
  v_dest_mode text;
  v_dest_place text;
  v_product text;
  v_qty numeric;
  v_unit text;
begin
  perform private.expert1_require_module();
  if v_user is null then
    raise exception 'Authenticated user required' using errcode = '42501';
  end if;
  if p_idempotency_key is null or char_length(p_idempotency_key) < 8 then
    raise exception 'Idempotency key required' using errcode = '22023';
  end if;

  select result into v_existing
  from public.expert1_idempotency
  where actor_user_id = v_user and action_key = 'create:' || p_idempotency_key;
  if v_existing is not null then
    return v_existing;
  end if;

  v_org := private.expert1_active_org(v_user);
  if v_org is null then
    raise exception 'Active organization required' using errcode = '42501';
  end if;

  if jsonb_typeof(p_payload->'lines') <> 'array' or jsonb_array_length(p_payload->'lines') < 1 then
    raise exception 'At least one line required' using errcode = '22023';
  end if;

  v_dest_mode := coalesce(p_payload->>'destination_mode','');
  v_dest_place := btrim(coalesce(p_payload->>'destination_place',''));
  if v_dest_mode not in ('delivery','pickup') or char_length(v_dest_place) < 2 then
    raise exception 'Delivery or pickup place required' using errcode = '22023';
  end if;
  if nullif(p_payload->>'source_distinta_id','') is not null and not exists (
    select 1 from public.buyer_distintas d
    where d.id = (p_payload->>'source_distinta_id')::uuid
      and (d.organization_id = v_org or d.owner_user_id = v_user)
  ) then
    raise exception 'Distinta not available' using errcode = '42501';
  end if;

  v_id := gen_random_uuid();
  v_code := 'EXP-' || to_char(now() at time zone 'utc', 'YYYYMMDD') || '-' || upper(substr(replace(v_id::text,'-',''), 1, 6));

  insert into public.expert1_price_requests(
    id, public_code, organization_id, requester_user_id, status,
    destination_mode, destination_place, purpose, notes, needed_by,
    source_kind, source_distinta_id, source_label
  ) values (
    v_id, v_code, v_org, v_user, 'new',
    v_dest_mode, v_dest_place,
    nullif(btrim(coalesce(p_payload->>'purpose','')), ''),
    nullif(btrim(coalesce(p_payload->>'notes','')), ''),
    nullif(p_payload->>'needed_by','')::date,
    coalesce(nullif(p_payload->>'source_kind',''), 'manual'),
    nullif(p_payload->>'source_distinta_id','')::uuid,
    nullif(btrim(coalesce(p_payload->>'source_label','')), '')
  );

  for v_line in select value from jsonb_array_elements(p_payload->'lines')
  loop
    v_no := v_no + 1;
    v_product := btrim(coalesce(v_line->>'product_description',''));
    v_qty := nullif(v_line->>'quantity','')::numeric;
    v_unit := coalesce(v_line->>'quantity_unit','');
    if char_length(v_product) < 2 or v_qty is null or v_qty <= 0
       or v_unit not in ('kg','t','m','bars','pcs') then
      raise exception 'Each line needs a product, positive quantity and unit' using errcode = '22023';
    end if;
    insert into public.expert1_price_request_lines(
      request_id, line_no, product_description, geometry, dimensions, thickness,
      standard_code, grade_code, finish_code, length_m, quantity, quantity_unit,
      weight_kg_m, ambiguities, source_line_id, snapshot
    ) values (
      v_id, v_no, v_product,
      nullif(btrim(coalesce(v_line->>'geometry','')), ''),
      nullif(btrim(coalesce(v_line->>'dimensions','')), ''),
      nullif(btrim(coalesce(v_line->>'thickness','')), ''),
      nullif(btrim(coalesce(v_line->>'standard_code','')), ''),
      nullif(btrim(coalesce(v_line->>'grade_code','')), ''),
      nullif(btrim(coalesce(v_line->>'finish_code','')), ''),
      nullif(v_line->>'length_m','')::numeric,
      v_qty, v_unit,
      nullif(v_line->>'weight_kg_m','')::numeric,
      coalesce(array(select jsonb_array_elements_text(coalesce(v_line->'ambiguities','[]'::jsonb))), '{}'),
      nullif(v_line->>'source_line_id',''),
      v_line
    );
  end loop;

  perform private.expert1_event(v_id, 'created', v_user, jsonb_build_object('line_count', v_no));
  perform private.expert1_notify(
    private.expert1_owner_user_id(), v_id, 'new_request',
    'Nuova richiesta di prezzo',
    'Una carpenteria ha inviato una richiesta privata agli esperti.',
    '/platform/price-requests/' || v_id::text,
    'new:' || v_id::text
  );

  v_existing := jsonb_build_object('id', v_id, 'public_code', v_code, 'status', 'new');
  insert into public.expert1_idempotency(actor_user_id, action_key, request_id, result)
  values (v_user, 'create:' || p_idempotency_key, v_id, v_existing);
  return v_existing;
end;
$$;

revoke all on function public.expert1_create_request(jsonb, text) from public, anon;
grant execute on function public.expert1_create_request(jsonb, text) to authenticated;

create or replace function public.expert1_list_my_requests()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_org uuid;
begin
  perform private.expert1_require_module();
  if v_user is null then
    raise exception 'Authenticated user required' using errcode = '42501';
  end if;
  v_org := private.expert1_active_org(v_user);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', r.id,
      'public_code', r.public_code,
      'status', r.status,
      'destination_place', r.destination_place,
      'created_at', r.created_at,
      'updated_at', r.updated_at,
      'line_count', (select count(*) from public.expert1_price_request_lines l where l.request_id = r.id)
    ) order by r.created_at desc)
    from public.expert1_price_requests r
    where r.requester_user_id = v_user and r.organization_id = v_org
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.expert1_list_my_requests() from public, anon;
grant execute on function public.expert1_list_my_requests() to authenticated;

create or replace function private.expert1_request_projection(p_id uuid, p_for_staff boolean)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_req public.expert1_price_requests;
  v_user uuid := (select auth.uid());
begin
  select * into v_req from public.expert1_price_requests where id = p_id;
  if v_req.id is null or not private.expert1_can_read_request(v_req) then
    raise exception 'Request not found' using errcode = 'P0002';
  end if;

  return jsonb_build_object(
    'id', v_req.id,
    'public_code', v_req.public_code,
    'status', v_req.status,
    'destination_mode', v_req.destination_mode,
    'destination_place', v_req.destination_place,
    'purpose', v_req.purpose,
    'notes', v_req.notes,
    'needed_by', v_req.needed_by,
    'source_kind', v_req.source_kind,
    'source_distinta_id', v_req.source_distinta_id,
    'assigned_user_id', case when p_for_staff then v_req.assigned_user_id else null end,
    'assignment_version', v_req.assignment_version,
    'row_version', v_req.row_version,
    'created_at', v_req.created_at,
    'updated_at', v_req.updated_at,
    'closed_at', v_req.closed_at,
    'requester_user_id', case when p_for_staff then v_req.requester_user_id else null end,
    'organization_id', case when private.expert1_is_owner() then v_req.organization_id else null end,
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', l.id, 'line_no', l.line_no, 'product_description', l.product_description,
        'geometry', l.geometry, 'dimensions', l.dimensions, 'thickness', l.thickness,
        'standard_code', l.standard_code, 'grade_code', l.grade_code, 'finish_code', l.finish_code,
        'length_m', l.length_m, 'quantity', l.quantity, 'quantity_unit', l.quantity_unit,
        'weight_kg_m', l.weight_kg_m, 'ambiguities', to_jsonb(l.ambiguities),
        'source_line_id', l.source_line_id, 'snapshot', l.snapshot
      ) order by l.line_no)
      from public.expert1_price_request_lines l where l.request_id = v_req.id
    ), '[]'::jsonb),
    'messages', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', m.id, 'author_kind', m.author_kind, 'visibility', m.visibility,
        'body', m.body, 'created_at', m.created_at,
        'mine', m.author_user_id = v_user
      ) order by m.created_at)
      from public.expert1_messages m
      where m.request_id = v_req.id
        and (p_for_staff or m.visibility = 'requester')
    ), '[]'::jsonb),
    'responses', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', rv.id, 'version_no', rv.version_no, 'sent_at', rv.sent_at,
        'disclaimer', rv.disclaimer,
        'lines', coalesce((
          select jsonb_agg(jsonb_build_object(
            'request_line_id', rl.request_line_id,
            'valuation_kind', rl.valuation_kind,
            'price_min', rl.price_min, 'price_max', rl.price_max,
            'currency', rl.currency, 'price_unit', rl.price_unit,
            'yield_place', rl.yield_place, 'transport_term', rl.transport_term,
            'vat_treatment', rl.vat_treatment, 'valuation_date', rl.valuation_date,
            'valid_until', rl.valid_until, 'availability_note', rl.availability_note,
            'comment', rl.comment, 'deepen_reason', rl.deepen_reason,
            'weight_kg', rl.weight_kg, 'amount_min', rl.amount_min, 'amount_max', rl.amount_max,
            'conversion_note', rl.conversion_note
          ) order by rl.request_line_id)
          from public.expert1_response_lines rl where rl.response_version_id = rv.id
        ), '[]'::jsonb),
        'recommendations', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', rec.id,
            'request_line_id', rec.request_line_id,
            'network_company_id', rec.network_company_id,
            'company_name', case
              when rec.network_company_id is null then rec.company_name_snapshot
              when exists (
                select 1 from public.network_companies c
                where c.id = rec.network_company_id and c.publication_status = 'published'
              ) then coalesce(rec.company_name_snapshot, (
                select coalesce(c.trading_name, c.legal_name)
                from public.network_companies c where c.id = rec.network_company_id
              ))
              else null
            end,
            'visible', rec.network_company_id is null or exists (
              select 1 from public.network_companies c
              where c.id = rec.network_company_id and c.publication_status = 'published'
            ),
            'motivation', rec.motivation,
            'commercial_relationship', rec.commercial_relationship,
            'general_channel_note', rec.general_channel_note
          ) order by rec.sort_no)
          from public.expert1_recommendations rec where rec.response_version_id = rv.id
        ), '[]'::jsonb)
      ) order by rv.version_no)
      from public.expert1_response_versions rv where rv.request_id = v_req.id
    ), '[]'::jsonb),
    'draft', case when p_for_staff then (
      select payload from public.expert1_drafts d
      where d.request_id = v_req.id and d.author_user_id = v_user
    ) else null end,
    'events', case when p_for_staff then coalesce((
      select jsonb_agg(jsonb_build_object(
        'event_type', e.event_type, 'created_at', e.created_at, 'actor_user_id', e.actor_user_id
      ) order by e.created_at)
      from public.expert1_events e where e.request_id = v_req.id
    ), '[]'::jsonb) else '[]'::jsonb end
  );
end;
$$;

create or replace function public.expert1_get_my_request(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.expert1_require_module();
  return private.expert1_request_projection(p_id, false);
end;
$$;

revoke all on function public.expert1_get_my_request(uuid) from public, anon;
grant execute on function public.expert1_get_my_request(uuid) to authenticated;

create or replace function public.expert1_add_clarification(
  p_id uuid, p_body text, p_idempotency_key text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_req public.expert1_price_requests;
  v_existing jsonb;
begin
  perform private.expert1_require_module();
  select result into v_existing from public.expert1_idempotency
   where actor_user_id = v_user and action_key = 'clarify:' || p_idempotency_key;
  if v_existing is not null then return v_existing; end if;

  select * into v_req from public.expert1_price_requests where id = p_id for update;
  if v_req.id is null or v_req.requester_user_id <> v_user
     or v_req.organization_id <> private.expert1_active_org(v_user) then
    raise exception 'Request not found' using errcode = 'P0002';
  end if;
  if v_req.status = 'closed' then
    raise exception 'Closed request' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_body,''))) < 1 then
    raise exception 'Clarification required' using errcode = '22023';
  end if;

  insert into public.expert1_messages(request_id, author_user_id, author_kind, visibility, body)
  values (p_id, v_user, 'requester', 'requester', btrim(p_body));

  if v_req.status in ('waiting_info','answered') then
    update public.expert1_price_requests
       set status = 'in_progress', row_version = row_version + 1, updated_at = now()
     where id = p_id;
  else
    update public.expert1_price_requests
       set row_version = row_version + 1, updated_at = now()
     where id = p_id;
  end if;

  perform private.expert1_event(p_id, 'clarification', v_user, '{}'::jsonb);
  perform private.expert1_notify(
    coalesce(v_req.assigned_user_id, private.expert1_owner_user_id()),
    p_id, 'clarification',
    'Chiarimento su richiesta di prezzo',
    'Il richiedente ha inviato un chiarimento privato.',
    '/platform/price-requests/' || p_id::text,
    'clarify:' || p_id::text || ':' || p_idempotency_key
  );

  v_existing := jsonb_build_object(
    'ok', true,
    'status', (select status from public.expert1_price_requests where id = p_id)
  );
  insert into public.expert1_idempotency(actor_user_id, action_key, request_id, result)
  values (v_user, 'clarify:' || p_idempotency_key, p_id, v_existing);
  return v_existing;
end;
$$;

revoke all on function public.expert1_add_clarification(uuid, text, text) from public, anon;
grant execute on function public.expert1_add_clarification(uuid, text, text) to authenticated;

create or replace function public.expert1_close_request(p_id uuid, p_idempotency_key text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_req public.expert1_price_requests;
  v_existing jsonb;
begin
  perform private.expert1_require_module();
  select result into v_existing from public.expert1_idempotency
   where actor_user_id = v_user and action_key = 'close:' || p_idempotency_key;
  if v_existing is not null then return v_existing; end if;

  select * into v_req from public.expert1_price_requests where id = p_id for update;
  if v_req.id is null or not (
    (v_req.requester_user_id = v_user and v_req.organization_id = private.expert1_active_org(v_user))
    or private.expert1_is_owner()
  ) then
    raise exception 'Request not found' using errcode = 'P0002';
  end if;

  update public.expert1_price_requests
     set status = 'closed', closed_at = now(), row_version = row_version + 1, updated_at = now()
   where id = p_id;
  perform private.expert1_event(p_id, 'closed', v_user, '{}'::jsonb);
  v_existing := jsonb_build_object('ok', true, 'status', 'closed');
  insert into public.expert1_idempotency(actor_user_id, action_key, request_id, result)
  values (v_user, 'close:' || p_idempotency_key, p_id, v_existing);
  return v_existing;
end;
$$;

revoke all on function public.expert1_close_request(uuid, text) from public, anon;
grant execute on function public.expert1_close_request(uuid, text) to authenticated;

create or replace function public.expert1_staff_queue(
  p_status text default null,
  p_assignee uuid default null,
  p_query text default null,
  p_destination text default null,
  p_from date default null,
  p_to date default null
) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_owner boolean;
begin
  perform private.expert1_require_module();
  if v_user is null then
    raise exception 'Authenticated user required' using errcode = '42501';
  end if;
  v_owner := private.expert1_is_owner();
  if not v_owner and not (
    public.has_platform_permission('price_requests.queue')
    and private.expert1_is_active_expert(v_user)
  ) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'counts', (
      select jsonb_build_object(
        'new', count(*) filter (where status = 'new'),
        'in_progress', count(*) filter (where status = 'in_progress'),
        'waiting_info', count(*) filter (where status = 'waiting_info'),
        'answered', count(*) filter (where status = 'answered'),
        'closed', count(*) filter (where status = 'closed'),
        'open', count(*) filter (where status <> 'closed')
      )
      from public.expert1_price_requests r
      where v_owner or r.assigned_user_id = v_user
    ),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id,
        'public_code', r.public_code,
        'status', r.status,
        'destination_place', r.destination_place,
        'assigned_user_id', r.assigned_user_id,
        'created_at', r.created_at,
        'product', (
          select l.product_description from public.expert1_price_request_lines l
          where l.request_id = r.id order by l.line_no limit 1
        ),
        'quantity', (
          select l.quantity from public.expert1_price_request_lines l
          where l.request_id = r.id order by l.line_no limit 1
        ),
        'quantity_unit', (
          select l.quantity_unit from public.expert1_price_request_lines l
          where l.request_id = r.id order by l.line_no limit 1
        )
      ) order by
        case r.status when 'new' then 0 when 'waiting_info' then 1 when 'in_progress' then 2 when 'answered' then 3 else 4 end,
        r.created_at)
      from public.expert1_price_requests r
      where (v_owner or r.assigned_user_id = v_user)
        and (p_status is null or r.status = p_status)
        and (p_assignee is null or r.assigned_user_id = p_assignee)
        and (p_destination is null or p_destination = '' or r.destination_place ilike '%' || p_destination || '%')
        and (p_from is null or r.created_at::date >= p_from)
        and (p_to is null or r.created_at::date <= p_to)
        and (
          p_query is null or p_query = '' or
          r.public_code ilike '%' || p_query || '%' or
          r.destination_place ilike '%' || p_query || '%' or
          exists (
            select 1 from public.expert1_price_request_lines l
            where l.request_id = r.id and l.product_description ilike '%' || p_query || '%'
          )
        )
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.expert1_staff_queue(text, uuid, text, text, date, date) from public, anon;
grant execute on function public.expert1_staff_queue(text, uuid, text, text, date, date) to authenticated;

create or replace function public.expert1_staff_get(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
begin
  perform private.expert1_require_module();
  if not private.expert1_is_owner() and not private.expert1_is_active_expert(v_user) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  return private.expert1_request_projection(p_id, true);
end;
$$;

revoke all on function public.expert1_staff_get(uuid) from public, anon;
grant execute on function public.expert1_staff_get(uuid) to authenticated;

create or replace function public.expert1_take_request(
  p_id uuid, p_expected_version integer, p_idempotency_key text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_req public.expert1_price_requests;
  v_existing jsonb;
begin
  perform private.expert1_require_module();
  select result into v_existing from public.expert1_idempotency
   where actor_user_id = v_user and action_key = 'take:' || p_idempotency_key;
  if v_existing is not null then return v_existing; end if;
  if not private.expert1_is_owner() then
    raise exception 'Only the platform owner can take unassigned requests' using errcode = '42501';
  end if;

  select * into v_req from public.expert1_price_requests where id = p_id for update;
  if v_req.id is null then
    raise exception 'Request not found' using errcode = 'P0002';
  end if;
  if v_req.row_version <> p_expected_version then
    raise exception 'Version conflict' using errcode = '40001';
  end if;

  update public.expert1_assignments set revoked_at = now()
   where request_id = p_id and revoked_at is null;
  insert into public.expert1_assignments(request_id, assignee_user_id, assigned_by, reason)
  values (p_id, v_user, v_user, 'take');

  update public.expert1_price_requests
     set assigned_user_id = v_user,
         assignment_version = assignment_version + 1,
         status = case when status = 'new' then 'in_progress' else status end,
         row_version = row_version + 1,
         updated_at = now()
   where id = p_id;
  perform private.expert1_event(p_id, 'taken', v_user, '{}'::jsonb);
  v_existing := jsonb_build_object('ok', true);
  insert into public.expert1_idempotency(actor_user_id, action_key, request_id, result)
  values (v_user, 'take:' || p_idempotency_key, p_id, v_existing);
  return v_existing;
end;
$$;

revoke all on function public.expert1_take_request(uuid, integer, text) from public, anon;
grant execute on function public.expert1_take_request(uuid, integer, text) to authenticated;

create or replace function public.expert1_assign_request(
  p_id uuid, p_assignee uuid, p_expected_assignment_version integer, p_idempotency_key text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_req public.expert1_price_requests;
  v_existing jsonb;
  v_prev uuid;
begin
  perform private.expert1_require_module();
  perform private.require_platform_permission('price_requests.assign');
  select result into v_existing from public.expert1_idempotency
   where actor_user_id = v_user and action_key = 'assign:' || p_idempotency_key;
  if v_existing is not null then return v_existing; end if;

  if p_assignee <> v_user and not private.expert1_is_active_expert(p_assignee) then
    raise exception 'Assignee must be an active price expert' using errcode = '42501';
  end if;

  select * into v_req from public.expert1_price_requests where id = p_id for update;
  if v_req.id is null then
    raise exception 'Request not found' using errcode = 'P0002';
  end if;
  if v_req.assignment_version <> p_expected_assignment_version then
    raise exception 'Version conflict' using errcode = '40001';
  end if;

  v_prev := v_req.assigned_user_id;
  update public.expert1_assignments set revoked_at = now()
   where request_id = p_id and revoked_at is null;
  insert into public.expert1_assignments(request_id, assignee_user_id, assigned_by, reason)
  values (p_id, p_assignee, v_user, 'assign');

  update public.expert1_price_requests
     set assigned_user_id = p_assignee,
         assignment_version = assignment_version + 1,
         status = case when status = 'new' then 'in_progress' else status end,
         row_version = row_version + 1,
         updated_at = now()
   where id = p_id;

  perform private.expert1_event(p_id, 'assigned', v_user, jsonb_build_object('assignee', p_assignee));
  perform private.expert1_notify(
    p_assignee, p_id, 'assigned',
    'Pratica di prezzo assegnata',
    'Ti è stata assegnata una richiesta di prezzo privata.',
    '/platform/price-requests/' || p_id::text,
    'assign:' || p_id::text || ':' || p_assignee::text || ':' || (v_req.assignment_version + 1)::text
  );

  v_existing := jsonb_build_object('ok', true, 'previous', v_prev);
  insert into public.expert1_idempotency(actor_user_id, action_key, request_id, result)
  values (v_user, 'assign:' || p_idempotency_key, p_id, v_existing);
  return v_existing;
end;
$$;

revoke all on function public.expert1_assign_request(uuid, uuid, integer, text) from public, anon;
grant execute on function public.expert1_assign_request(uuid, uuid, integer, text) to authenticated;

create or replace function public.expert1_staff_message(
  p_id uuid, p_body text, p_visibility text, p_idempotency_key text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_req public.expert1_price_requests;
  v_existing jsonb;
  v_kind text;
begin
  perform private.expert1_require_module();
  select result into v_existing from public.expert1_idempotency
   where actor_user_id = v_user and action_key = 'staffmsg:' || p_idempotency_key;
  if v_existing is not null then return v_existing; end if;

  select * into v_req from public.expert1_price_requests where id = p_id for update;
  if v_req.id is null or not private.expert1_can_work_request(v_req) then
    raise exception 'Request not found' using errcode = 'P0002';
  end if;
  if p_visibility not in ('requester','internal') then
    raise exception 'Invalid visibility' using errcode = '22023';
  end if;
  v_kind := case when private.expert1_is_owner() then 'owner' else 'expert' end;

  insert into public.expert1_messages(request_id, author_user_id, author_kind, visibility, body)
  values (p_id, v_user, v_kind, p_visibility, btrim(p_body));

  if p_visibility = 'requester' then
    update public.expert1_price_requests
       set status = 'waiting_info', row_version = row_version + 1, updated_at = now()
     where id = p_id;
    perform private.expert1_notify(
      v_req.requester_user_id, p_id, 'need_info',
      'Chiarimento richiesto',
      'Gli esperti hanno chiesto un chiarimento sulla tua richiesta di prezzo.',
      '/rfq-hub/price-requests/' || p_id::text,
      'needinfo:' || p_id::text || ':' || p_idempotency_key
    );
  else
    update public.expert1_price_requests
       set row_version = row_version + 1, updated_at = now()
     where id = p_id;
  end if;

  perform private.expert1_event(p_id, 'staff_message', v_user, jsonb_build_object('visibility', p_visibility));
  v_existing := jsonb_build_object('ok', true);
  insert into public.expert1_idempotency(actor_user_id, action_key, request_id, result)
  values (v_user, 'staffmsg:' || p_idempotency_key, p_id, v_existing);
  return v_existing;
end;
$$;

revoke all on function public.expert1_staff_message(uuid, text, text, text) from public, anon;
grant execute on function public.expert1_staff_message(uuid, text, text, text) to authenticated;

create or replace function public.expert1_save_draft(p_id uuid, p_payload jsonb, p_preview_hash text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_req public.expert1_price_requests;
begin
  perform private.expert1_require_module();
  select * into v_req from public.expert1_price_requests where id = p_id;
  if v_req.id is null or not private.expert1_can_work_request(v_req) then
    raise exception 'Request not found' using errcode = 'P0002';
  end if;
  insert into public.expert1_drafts(request_id, author_user_id, payload, preview_hash, updated_at)
  values (p_id, v_user, p_payload, p_preview_hash, now())
  on conflict (request_id, author_user_id) do update
    set payload = excluded.payload, preview_hash = excluded.preview_hash, updated_at = now();
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.expert1_save_draft(uuid, jsonb, text) from public, anon;
grant execute on function public.expert1_save_draft(uuid, jsonb, text) to authenticated;

create or replace function public.expert1_send_response(
  p_id uuid,
  p_payload jsonb,
  p_preview_hash text,
  p_expected_version integer,
  p_idempotency_key text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_req public.expert1_price_requests;
  v_existing jsonb;
  v_version integer;
  v_resp uuid;
  v_line jsonb;
  v_kind text;
  v_min numeric;
  v_max numeric;
  v_valid date;
  v_rec jsonb;
  v_company uuid;
  v_published integer;
  v_count integer := 0;
  v_line_id uuid;
begin
  perform private.expert1_require_module();
  select result into v_existing from public.expert1_idempotency
   where actor_user_id = v_user and action_key = 'send:' || p_idempotency_key;
  if v_existing is not null then return v_existing; end if;

  select * into v_req from public.expert1_price_requests where id = p_id for update;
  if v_req.id is null or not private.expert1_can_work_request(v_req) then
    raise exception 'Request not found' using errcode = 'P0002';
  end if;
  if v_req.row_version <> p_expected_version then
    raise exception 'Version conflict' using errcode = '40001';
  end if;
  if p_preview_hash is null or p_preview_hash <> coalesce(p_payload->>'preview_hash', p_preview_hash) then
    raise exception 'Preview required' using errcode = '22023';
  end if;
  if jsonb_typeof(p_payload->'lines') <> 'array' then
    raise exception 'Response lines required' using errcode = '22023';
  end if;

  select coalesce(max(version_no),0) + 1 into v_version
  from public.expert1_response_versions where request_id = p_id;

  insert into public.expert1_response_versions(request_id, version_no, author_user_id, preview_hash, disclaimer)
  values (
    p_id, v_version, v_user, p_preview_hash,
    'Indicazione orientativa dell’esperto. Prezzo definitivo, disponibilità e tempi sono da confermare con il fornitore.'
  ) returning id into v_resp;

  for v_line in select value from jsonb_array_elements(p_payload->'lines')
  loop
    v_line_id := (v_line->>'request_line_id')::uuid;
    if not exists (
      select 1 from public.expert1_price_request_lines l
      where l.id = v_line_id and l.request_id = p_id
    ) then
      raise exception 'Unknown request line' using errcode = '22023';
    end if;
    v_kind := v_line->>'valuation_kind';
    v_min := nullif(v_line->>'price_min','')::numeric;
    v_max := nullif(v_line->>'price_max','')::numeric;
    v_valid := nullif(v_line->>'valid_until','')::date;
    if v_kind = 'deepen' then
      if nullif(btrim(coalesce(v_line->>'deepen_reason','')), '') is null then
        raise exception 'Deepen reason required' using errcode = '22023';
      end if;
      if v_min is not null or v_max is not null then
        raise exception 'Deepen cannot include a fictitious price' using errcode = '22023';
      end if;
    elsif v_kind = 'point' then
      if v_min is null or v_min <= 0 then
        raise exception 'Positive price required' using errcode = '22023';
      end if;
      v_max := v_min;
    elsif v_kind = 'range' then
      if v_min is null or v_max is null or v_min <= 0 or v_max <= 0 or v_max < v_min then
        raise exception 'Invalid price range' using errcode = '22023';
      end if;
    else
      raise exception 'Invalid valuation kind' using errcode = '22023';
    end if;
    if v_valid is not null and v_valid < (now() at time zone 'utc')::date then
      raise exception 'Validity already expired' using errcode = '22023';
    end if;
    if v_kind <> 'deepen' and coalesce(v_line->>'price_unit','') not in ('eur_t','eur_m') then
      raise exception 'Price unit required' using errcode = '22023';
    end if;

    declare
      v_src public.expert1_price_request_lines;
      v_amt_min record;
      v_amt_max record;
      v_weight numeric;
      v_amount_min numeric;
      v_amount_max numeric;
      v_conversion text;
    begin
      select * into v_src from public.expert1_price_request_lines where id = v_line_id;
      if v_kind = 'deepen' then
        v_weight := null; v_amount_min := null; v_amount_max := null;
        v_conversion := 'Da approfondire: nessun importo';
      else
        select * into v_amt_min from private.expert1_line_amount(
          v_src.quantity, v_src.quantity_unit, v_src.length_m, v_src.weight_kg_m, v_min, v_line->>'price_unit'
        );
        select * into v_amt_max from private.expert1_line_amount(
          v_src.quantity, v_src.quantity_unit, v_src.length_m, v_src.weight_kg_m, v_max, v_line->>'price_unit'
        );
        v_weight := v_amt_min.weight_kg;
        v_amount_min := v_amt_min.amount;
        v_amount_max := v_amt_max.amount;
        v_conversion := v_amt_min.conversion_note;
      end if;

      insert into public.expert1_response_lines(
        response_version_id, request_line_id, valuation_kind, price_min, price_max,
        price_unit, yield_place, transport_term, vat_treatment, valuation_date, valid_until,
        availability_note, comment, deepen_reason, weight_kg, amount_min, amount_max, conversion_note
      ) values (
        v_resp, v_line_id, v_kind, v_min, v_max,
        nullif(v_line->>'price_unit',''),
        nullif(v_line->>'yield_place',''),
        nullif(v_line->>'transport_term',''),
        nullif(v_line->>'vat_treatment',''),
        nullif(v_line->>'valuation_date','')::date,
        v_valid,
        nullif(v_line->>'availability_note',''),
        nullif(v_line->>'comment',''),
        nullif(v_line->>'deepen_reason',''),
        v_weight,
        v_amount_min,
        v_amount_max,
        v_conversion
      );
    end;
  end loop;

  if jsonb_typeof(p_payload->'recommendations') = 'array' then
    for v_rec in select value from jsonb_array_elements(p_payload->'recommendations')
    loop
      v_count := v_count + 1;
      v_company := nullif(v_rec->>'network_company_id','')::uuid;
      if v_company is not null then
        select count(*) into v_published
        from public.network_companies c
        where c.id = v_company and c.publication_status = 'published';
        if v_published <> 1 then
          raise exception 'Recommended company is not published' using errcode = '22023';
        end if;
      end if;
      insert into public.expert1_recommendations(
        response_version_id, request_line_id, network_company_id, company_name_snapshot,
        motivation, commercial_relationship, general_channel_note, sort_no
      ) values (
        v_resp,
        nullif(v_rec->>'request_line_id','')::uuid,
        v_company,
        nullif(v_rec->>'company_name_snapshot',''),
        btrim(v_rec->>'motivation'),
        nullif(v_rec->>'commercial_relationship',''),
        nullif(v_rec->>'general_channel_note',''),
        v_count
      );
    end loop;
  end if;

  if exists (
    select 1
    from public.expert1_recommendations
    where response_version_id = v_resp and network_company_id is not null
    group by coalesce(request_line_id, '00000000-0000-0000-0000-000000000000'::uuid)
    having count(*) > 3
  ) then
    raise exception 'Too many recommendations' using errcode = '22023';
  end if;

  update public.expert1_price_requests
     set status = 'answered', row_version = row_version + 1, updated_at = now()
   where id = p_id;
  delete from public.expert1_drafts where request_id = p_id and author_user_id = v_user;
  perform private.expert1_event(p_id, 'response_sent', v_user, jsonb_build_object('version', v_version));
  perform private.expert1_notify(
    v_req.requester_user_id, p_id, 'response',
    'Risposta esperti disponibile',
    'È disponibile una risposta privata alla tua richiesta di prezzo.',
    '/rfq-hub/price-requests/' || p_id::text,
    'response:' || p_id::text || ':' || v_version::text
  );

  v_existing := jsonb_build_object('ok', true, 'version_no', v_version, 'response_id', v_resp);
  insert into public.expert1_idempotency(actor_user_id, action_key, request_id, result)
  values (v_user, 'send:' || p_idempotency_key, p_id, v_existing);
  return v_existing;
end;
$$;

revoke all on function public.expert1_send_response(uuid, jsonb, text, integer, text) from public, anon;
grant execute on function public.expert1_send_response(uuid, jsonb, text, integer, text) to authenticated;

create or replace function public.expert1_search_published_companies(p_query text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
begin
  perform private.expert1_require_module();
  if not private.expert1_is_owner() and not private.expert1_is_active_expert(v_user) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', c.id,
      'name', coalesce(c.trading_name, c.legal_name),
      'country_code', c.country_code
    ) order by coalesce(c.trading_name, c.legal_name))
    from public.network_companies c
    where c.publication_status = 'published'
      and (
        p_query is null or p_query = '' or
        c.legal_name ilike '%' || p_query || '%' or
        coalesce(c.trading_name,'') ilike '%' || p_query || '%'
      )
    limit 20
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.expert1_search_published_companies(text) from public, anon;
grant execute on function public.expert1_search_published_companies(text) to authenticated;

create or replace function public.expert1_list_experts()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_platform_permission('price_requests.assign');
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'user_id', ps.user_id,
      'email', u.email,
      'status', ps.status
    ) order by ps.user_id)
    from public.platform_staff ps
    join public.platform_staff_roles psr
      on psr.user_id = ps.user_id and psr.role_key = 'price_expert' and psr.status = 'active'
    join auth.users u on u.id = ps.user_id
    where ps.status = 'active'
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.expert1_list_experts() from public, anon;
grant execute on function public.expert1_list_experts() to authenticated;

create or replace function public.expert1_my_notifications()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
begin
  if v_user is null then
    raise exception 'Authenticated user required' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', n.id, 'request_id', n.request_id, 'event_type', n.event_type,
      'title', n.title, 'body', n.body, 'href', n.href,
      'created_at', n.created_at, 'read_at', n.read_at
    ) order by n.created_at desc)
    from public.expert1_notifications n
    where n.recipient_user_id = v_user
    limit 50
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.expert1_my_notifications() from public, anon;
grant execute on function public.expert1_my_notifications() to authenticated;

create or replace function public.expert1_open_notification(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_note public.expert1_notifications;
  v_req public.expert1_price_requests;
begin
  perform private.expert1_require_module();
  select * into v_note from public.expert1_notifications
   where id = p_id and recipient_user_id = v_user;
  if v_note.id is null then
    raise exception 'Notification not found' using errcode = 'P0002';
  end if;
  select * into v_req from public.expert1_price_requests where id = v_note.request_id;
  if v_req.id is null or not private.expert1_can_read_request(v_req) then
    raise exception 'Request not found' using errcode = 'P0002';
  end if;
  update public.expert1_notifications set read_at = coalesce(read_at, now()) where id = p_id;
  return jsonb_build_object('href', v_note.href, 'request_id', v_note.request_id);
end;
$$;

revoke all on function public.expert1_open_notification(uuid) from public, anon;
grant execute on function public.expert1_open_notification(uuid) to authenticated;

revoke all on function private.expert1_module_enabled() from public, anon, authenticated;
revoke all on function private.expert1_require_module() from public, anon, authenticated;
revoke all on function private.expert1_is_owner() from public, anon, authenticated;
revoke all on function private.expert1_is_active_expert(uuid) from public, anon, authenticated;
revoke all on function private.expert1_active_org(uuid) from public, anon, authenticated;
revoke all on function private.expert1_can_read_request(public.expert1_price_requests) from public, anon, authenticated;
revoke all on function private.expert1_can_work_request(public.expert1_price_requests) from public, anon, authenticated;
revoke all on function private.expert1_line_amount(numeric, text, numeric, numeric, numeric, text) from public, anon, authenticated;
revoke all on function private.expert1_notify(uuid, uuid, text, text, text, text, text) from public, anon, authenticated;
revoke all on function private.expert1_event(uuid, text, uuid, jsonb) from public, anon, authenticated;
revoke all on function private.expert1_owner_user_id() from public, anon, authenticated;
revoke all on function private.expert1_request_projection(uuid, boolean) from public, anon, authenticated;
