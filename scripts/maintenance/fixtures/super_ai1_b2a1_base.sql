-- Disposable PostgreSQL fixture only; synthetic base relations.

CREATE SCHEMA auth;

CREATE SCHEMA private;

CREATE ROLE anon NOLOGIN;

CREATE ROLE authenticated NOLOGIN;

CREATE ROLE service_role NOLOGIN;

GRANT USAGE ON SCHEMA public, private, auth TO authenticated;

GRANT USAGE ON SCHEMA public, auth TO anon;

CREATE TABLE public.organizations (
  "id" uuid NOT NULL,
  "onboarding_status" text NOT NULL,
  PRIMARY KEY (id)
);

ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.organization_memberships (
  "organization_id" uuid NOT NULL,
  "status" text NOT NULL,
  "user_id" uuid NOT NULL
);

ALTER TABLE public.organization_memberships ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.organization_product_entitlement_events (
  "effective_at" timestamp with time zone NOT NULL,
  "event_order" bigint NOT NULL,
  "event_type" text NOT NULL,
  "expires_at" timestamp with time zone,
  "organization_id" uuid NOT NULL,
  "product_key" text NOT NULL
);

ALTER TABLE public.organization_product_entitlement_events ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.platform_user_roles (
  "role" text NOT NULL,
  "status" text NOT NULL,
  "user_id" uuid NOT NULL
);

ALTER TABLE public.platform_user_roles ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.network_companies (
  "archived_at" timestamp with time zone,
  "country_code" text NOT NULL,
  "id" uuid NOT NULL,
  "legal_name" text NOT NULL,
  "publication_status" text NOT NULL,
  "trading_name" text,
  "website_domain" text,
  "website_url" text,
  PRIMARY KEY (id)
);

ALTER TABLE public.network_companies ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.network_facilities (
  "archived_at" timestamp with time zone,
  "company_id" uuid NOT NULL,
  "country_code" text NOT NULL,
  "publication_status" text NOT NULL,
  "region" text
);

ALTER TABLE public.network_facilities ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.network_company_role_assignments (
  "company_id" uuid NOT NULL,
  "role_id" uuid NOT NULL
);

ALTER TABLE public.network_company_role_assignments ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.network_company_roles (
  "canonical_key" text NOT NULL,
  "id" uuid NOT NULL,
  "status" text NOT NULL,
  PRIMARY KEY (id)
);

ALTER TABLE public.network_company_roles ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.network_company_products (
  "company_id" uuid NOT NULL,
  "product_family_id" uuid NOT NULL,
  "relationship_type" text NOT NULL
);

ALTER TABLE public.network_company_products ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.network_product_families (
  "canonical_key" text NOT NULL,
  "id" uuid NOT NULL,
  "status" text NOT NULL,
  PRIMARY KEY (id)
);

ALTER TABLE public.network_product_families ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.network_data_assertions (
  "asserted_value" jsonb NOT NULL,
  "captured_at" timestamp with time zone NOT NULL,
  "entity_id" uuid NOT NULL,
  "entity_type" text NOT NULL,
  "field_path" text NOT NULL,
  "id" uuid NOT NULL,
  "ownership_type" text NOT NULL,
  "review_state" text NOT NULL,
  "source_reference" text NOT NULL,
  "source_type" text NOT NULL,
  PRIMARY KEY (id)
);

ALTER TABLE public.network_data_assertions ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.network_company_discovery_candidates (
  "id" uuid NOT NULL,
  PRIMARY KEY (id)
);

ALTER TABLE public.network_company_discovery_candidates ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.network_company_discovery_runs (
  "id" uuid NOT NULL,
  PRIMARY KEY (id)
);

ALTER TABLE public.network_company_discovery_runs ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION auth.uid()
 RETURNS uuid
 LANGUAGE sql
 STABLE
AS $function$
  select 
  coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  )::uuid
$function$;

CREATE FUNCTION private.is_platform_superadmin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select
    (select auth.uid()) is not null
    and exists (
      select 1
      from public.platform_user_roles pur
      where pur.user_id = (select auth.uid())
        and pur.role = 'platform_superadmin'
        and pur.status = 'active'
    );
$function$;

CREATE FUNCTION private.pa1_3_network_access_allowed_for(p_organization_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user uuid := (select auth.uid());
  v_event public.organization_product_entitlement_events%rowtype;
begin
  if v_user is null then
    return false;
  end if;

  if private.is_platform_superadmin() then
    return true;
  end if;

  if not exists(
    select 1
    from public.organization_memberships om
    where om.organization_id=p_organization_id
      and om.user_id=v_user
      and om.status='active'
  ) then
    return false;
  end if;

  select *
  into v_event
  from public.organization_product_entitlement_events e
  where e.organization_id=p_organization_id
    and e.product_key='network_access'
    and e.effective_at<=now()
  order by e.effective_at desc,e.event_order desc
  limit 1;

  return found
    and v_event.event_type='granted'
    and (v_event.expires_at is null or v_event.expires_at>now());
end;
$function$;

GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon;

REVOKE ALL ON FUNCTION private.is_platform_superadmin(), private.pa1_3_network_access_allowed_for(uuid) FROM PUBLIC, anon, authenticated, service_role;
