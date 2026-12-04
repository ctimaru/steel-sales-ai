-- Ephemeral PostgreSQL test bootstrap only, never run in a hosted project.
-- Real legacy research migrations are loaded by the isolated workflow.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN;
CREATE SCHEMA auth;
CREATE SCHEMA private;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE
AS $$ SELECT nullif(current_setting('request.jwt.claim.role', true), '') $$;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE
AS $$ SELECT NULL::uuid $$;
CREATE FUNCTION private.is_platform_superadmin() RETURNS boolean LANGUAGE sql STABLE
AS $$ SELECT false $$;
CREATE FUNCTION private.net_vat1_host(p_url text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path TO ''
AS $fn$
  SELECT nullif(regexp_replace(lower(split_part(split_part(split_part(
    coalesce(p_url, ''), '://', 2), '/', 1), ':', 1)), '^www\.', ''), '');
$fn$;
CREATE TABLE public.network_companies (
  id uuid PRIMARY KEY,
  country_code text NOT NULL,
  legal_name text NOT NULL,
  trading_name text,
  website_url text,
  website_domain text,
  publication_status text NOT NULL DEFAULT 'published',
  archived_at timestamptz
);
