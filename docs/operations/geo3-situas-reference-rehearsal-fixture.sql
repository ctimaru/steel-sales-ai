CREATE SCHEMA private;
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role;
CREATE TABLE public.network_it_municipalities(
  istat_code text PRIMARY KEY CHECK(istat_code ~ '^[0-9]{6}$'),
  municipality_name text NOT NULL,
  municipality_normalized text NOT NULL,
  province_code text NOT NULL CHECK(province_code ~ '^[A-Z]{2}$'),
  province_name text NOT NULL,
  region_code text NOT NULL CHECK(region_code ~ '^[0-9]{2}$'),
  region_name text NOT NULL,
  reference_date date NOT NULL DEFAULT '2026-02-21',
  source_url text NOT NULL DEFAULT 'https://www.istat.it/storage/codici-unita-amministrative/Elenco-comuni-italiani.xlsx',
  created_at timestamptz NOT NULL DEFAULT '2026-02-21 00:00:00+00',
  is_current boolean NOT NULL DEFAULT true
);
CREATE TABLE public.network_it_istat_import_batches (
  id uuid primary key default gen_random_uuid(),
  source_url text not null check(source_url='https://www.istat.it/storage/codici-unita-amministrative/Elenco-comuni-italiani.xlsx'),
  file_sha256 text not null check(file_sha256 ~ '^[0-9a-f]{64}$'),
  reference_date date not null check(reference_date >= '2026-02-21'),
  expected_count integer not null check(expected_count=7894),
  status text not null default 'staging' check(status in ('staging','activated')),
  created_at timestamptz not null default now(), activated_at timestamptz,
  unique(file_sha256,reference_date)
);
CREATE TABLE public.network_it_istat_import_staging (
  batch_id uuid not null references public.network_it_istat_import_batches(id) on delete restrict,
  istat_code text not null check(istat_code ~ '^[0-9]{6}$'),
  municipality_name text not null,municipality_normalized text not null,
  province_code text not null check(province_code ~ '^[A-Z]{2}$'),
  province_name text not null,region_code text not null check(region_code ~ '^(0[1-9]|1[0-9]|20)$'),
  region_name text not null,PRIMARY KEY(batch_id,istat_code)
);
ALTER TABLE public.network_it_istat_import_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.network_it_istat_import_staging ENABLE ROW LEVEL SECURITY;
GRANT SELECT,INSERT,UPDATE ON public.network_it_istat_import_batches,public.network_it_istat_import_staging TO service_role;
CREATE TABLE public.network_company_discovery_candidates(id uuid PRIMARY KEY,country_code text,facility_candidates jsonb);
CREATE TABLE public.network_facilities(id uuid PRIMARY KEY,company_id uuid,city text,region text,country_code text,archived_at timestamptz,created_at timestamptz DEFAULT '2026-12-18',updated_at timestamptz DEFAULT '2026-12-18');
CREATE TABLE public.network_it_facility_geo_reviews(proposed_istat_code text);
CREATE TABLE public.network_it_geo_evidence_candidates(istat_code text);
CREATE TABLE public.network_neteima2_provisional_geo(istat_code text);
CREATE TABLE private.net_it_region_official_locality_observations(id uuid PRIMARY KEY,company_id uuid,city text,province_code text,created_at timestamptz DEFAULT '2026-12-18');
CREATE TABLE private.net_it_region_geo_auto_ledger(company_id uuid,facility_id uuid,istat_code text,city text,province_code text);
INSERT INTO public.network_facilities(id,company_id,city,region,country_code) VALUES('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000001','Masainas','Sardegna','IT');
INSERT INTO private.net_it_region_official_locality_observations VALUES('00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000001','Masainas','CI','2026-12-18');
INSERT INTO private.net_it_region_geo_auto_ledger VALUES('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002','119010','Masainas','CI');
