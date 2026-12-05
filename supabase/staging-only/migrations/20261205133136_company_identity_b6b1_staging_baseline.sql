-- REVIEW ONLY: not an active migration, not an authorized hosted APPLY.
-- Production catalog extraction 2026-12-05; staging-only recovery.
-- No data copy, writer replacement, scheduling, or public RPC.
-- Execute only on an isolated rehearsal database via approved tooling.
DO $guard$
BEGIN
 IF to_regclass('private.net_pipeline1b2_publication_ledger') IS NOT NULL
 OR to_regclass('private.net_it_auto2_discards') IS NOT NULL
 OR to_regprocedure('private.company_ux2c1_decision_immutable_guard()') IS NOT NULL
 OR to_regprocedure('private.company_ux2c1_require_owner(uuid,uuid)') IS NOT NULL
 OR to_regprocedure('private.net_it_legal_name_quality_ok(text)') IS NOT NULL
 OR to_regprocedure('private.net_vat1_it_vat_ok(text)') IS NOT NULL
 THEN RAISE EXCEPTION 'baseline changed; reconcile instead of overwriting'; END IF;
END
$guard$;
CREATE TABLE private.net_pipeline1b2_publication_ledger (
 candidate_id uuid PRIMARY KEY REFERENCES public.network_company_discovery_candidates(id),
 company_id uuid NOT NULL REFERENCES public.network_companies(id),
 source_url text NOT NULL,
 source_domain text NOT NULL,
 classification text NOT NULL CHECK (classification = 'minimal_unverified'),
 executed_by uuid,
 published_at timestamptz NOT NULL DEFAULT now()
);
-- Deliberate defense-in-depth delta from historical production.
ALTER TABLE private.net_pipeline1b2_publication_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.net_pipeline1b2_publication_ledger OWNER TO postgres;
REVOKE ALL ON TABLE private.net_pipeline1b2_publication_ledger FROM PUBLIC, anon, authenticated, service_role;
CREATE TABLE private.net_it_auto2_discards (
 candidate_id uuid PRIMARY KEY REFERENCES public.network_company_discovery_candidates(id),
 reason text NOT NULL CHECK (reason IN ('already_in_network','personal_data','not_https','sole_trader','reuse_restricted','invalid_domain','no_company_on_site','person_name_in_company_name','site_unreachable_3x')),
 evidence_id uuid REFERENCES private.net_it_auto2_evidence(id),
 discarded_at timestamptz NOT NULL DEFAULT now(),
 actor_type text NOT NULL DEFAULT 'delegated_agent' CHECK (actor_type = 'delegated_agent')
);
CREATE INDEX net_it_auto2_discards_reason ON private.net_it_auto2_discards(reason);
ALTER TABLE private.net_it_auto2_discards ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.net_it_auto2_discards OWNER TO postgres;
REVOKE ALL ON TABLE private.net_it_auto2_discards FROM PUBLIC, anon, authenticated, service_role;
CREATE FUNCTION private.company_ux2c1_decision_immutable_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if tg_op='UPDATE' and pg_trigger_depth()>1
     and old.actor_user_id is not null and new.actor_user_id is null
     and (to_jsonb(new)-'actor_user_id') is not distinct from (to_jsonb(old)-'actor_user_id')
     and not exists (select 1 from auth.users where id=old.actor_user_id) then
    return new;
  end if;
  raise exception 'company description decisions are immutable' using errcode='55000';
end;
$function$;
ALTER FUNCTION private.company_ux2c1_decision_immutable_guard() OWNER TO postgres;
REVOKE ALL ON FUNCTION private.company_ux2c1_decision_immutable_guard() FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.company_ux2c1_require_owner(p_organization_id uuid, p_network_company_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_user uuid := (select auth.uid());
begin
  if v_user is null then
    raise exception 'authentication required' using errcode='42501';
  end if;
  if p_organization_id is null or p_network_company_id is null then
    raise exception 'organization and company required' using errcode='22023';
  end if;
  if not private.m7_user_can_manage_network_company(p_network_company_id,v_user)
     or not exists (
       select 1 from public.organization_memberships m
       join public.organization_network_company_links l on l.organization_id=m.organization_id
       join public.network_company_claims cl on cl.organization_id=l.organization_id
         and cl.network_company_id=l.network_company_id
       join public.network_companies c on c.id=l.network_company_id
       where m.organization_id=p_organization_id and m.user_id=v_user
         and m.role='admin' and m.status='active'
         and l.network_company_id=p_network_company_id and l.link_status='active'
         and cl.status='approved' and c.publication_status<>'archived' and c.archived_at is null
     ) then
    raise exception 'approved company claim and active organization admin membership required' using errcode='42501';
  end if;
  return v_user;
end;
$function$;
ALTER FUNCTION private.company_ux2c1_require_owner(uuid,uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION private.company_ux2c1_require_owner(uuid,uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.net_it_legal_name_quality_ok(p_name text)
 RETURNS boolean
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
DECLARE
 v_name text := btrim(coalesce(p_name,''));
 v_core text;
BEGIN
 v_core := btrim(regexp_replace(v_name,
   '(^|[^[:alnum:]])(s[.]?[[:space:]]*r[.]?[[:space:]]*l[.]?([[:space:]]*s[.]?)?|s[.]?[[:space:]]*p[.]?[[:space:]]*a[.]?|s[.]?[[:space:]]*n[.]?[[:space:]]*c[.]?|s[.]?[[:space:]]*a[.]?[[:space:]]*s[.]?)([^[:alnum:]]|$).*$',
   '', 'i'));
 RETURN v_name <> '' AND v_core <> ''
  -- Reject a street address whose SNC means senza numero civico.
  AND lower(v_name) !~ '^(c[.]?[[:space:]]*da|contrada|via|viale|piazza|corso|strada|localit[aà])[[:space:]]+.+[[:space:]]+s[.]?[[:space:]]*n[.]?[[:space:]]*c[.]?$'
  -- Credits is a flattened page-navigation label, not part of a multiword company name.
  -- A legitimate one-word brand 'Credits S.r.l.' is not rejected.
  AND lower(v_name) !~ '^credits?[[:space:]]+.+[[:space:]]+(s[.]?[[:space:]]*r[.]?[[:space:]]*l[.]?|s[.]?[[:space:]]*p[.]?[[:space:]]*a[.]?|s[.]?[[:space:]]*n[.]?[[:space:]]*c[.]?|s[.]?[[:space:]]*a[.]?[[:space:]]*s[.]?)[[:space:]]*$'
  -- Reject flattened CTA 'CONTATTACI ORA VITAL SRL' without banning true ORA Srl.
  AND lower(v_name) !~ '^ora[[:space:]]+.+[[:space:]]+s[.]?[[:space:]]*r[.]?[[:space:]]*l[.]?$'
  -- A first-party call-to-action is not part of an industrial company's name.
  AND lower(v_name) !~ '^(chiama[[:space:]]+ora|call[[:space:]]+now|richiedi[[:space:]]+(un[[:space:]]+)?preventivo)([[:space:]]|$)'
  -- starts with a letter in upper case (no phone numbers, years, lowercase prose)
  AND (v_name ~ '^[[:upper:]]' OR v_name ~ '^[0-9][[:upper:]]')
  -- no web domain or e-mail inside the name
  AND v_name !~* '[[:alnum:]-]+[.](it|com|net|eu|biz|org|info|srl)([^[:alnum:]]|$)'
  AND v_name !~ '@'
  -- Names copied from flattened UI widgets are not legal entities.
  -- Do not confuse a website's "Immagini" or "Dom Chiuso" controls
  -- with the company owning that website.
  AND lower(v_name) !~ '^(dom[[:space:]]+chiuso|immagini|images|fotografie|gallery|galleria|foto|visualizza)[[:space:]]+'
  -- A salesperson byline is never the legal company name.
  AND lower(v_name) !~ '(^|[^[:alpha:]])responsabile([^[:alpha:]]|$)'

  -- NET-IT-AUTO4-NAME2: no question/exclamation marks ("M.G. Srl? M.G. Srl")
  AND v_name !~ '[?!]'
  -- no phone-like or date-like digit groups
  AND v_name !~ '[0-9]{3,}[ ./-]+[0-9]{3,}'
  AND v_name !~ '^[[:space:]]*(19|20)[0-9]{2}([^[:alnum:]]|$)'
  -- no sentence end inside the name ("... gratuiti. VIBEL")
  AND v_name !~ '[[:alpha:]]{4,}[.][[:space:]]'
  -- no navigation, contact, privacy or marketing words
  AND lower(v_name) !~ '(^|[^[:alpha:]])(home|homepage|contatti|contattaci|news|privacy|cookie|cookies|gdpr|titolare|trattamento|informativa|copyright|messaggio|politica|ditta|azienda|località|localita|scegli|preventivi|preventivo|fornirvi|qualità|qualita|benvenuti|telefono|tel|fax|email|pec|sede|menu|info|pulsante|button|clicca|click|scarica|download|vai|torna)([^[:alpha:]]|$)'
  -- GROWTH8: no flattened page controls, editorial prefixes or addresses.
  AND lower(v_name) !~ '^(continua|leggere[[:space:]]+di[[:space:]]+pi[uù]|rivista|dal[[:space:]]+(19|20)[0-9]{2})([^[:alpha:]]|$)'
  AND lower(v_name) !~ '(^|[[:space:]])(zona[[:space:]]+artigianale|zona[[:space:]]+industriale|contrada|c[.]?[[:space:]]*da|via[[:space:]]+[[:alpha:]]{3,}|viale[[:space:]]+[[:alpha:]]{3,})([[:space:]]|$)'
  AND lower(v_name) !~ '^(abruzzo|piemonte|lombardia|veneto|lazio|puglia|calabria|campania|toscana|sicilia|sardegna)[[:space:]]+(la|il|lo|le|i|gli)[[:space:]]+'
  -- GROWTH8.C: a service menu prefix is not part of a company name.
  -- Observed false-positive: 'Installazione Servizio GRU Carpenteria Luca Piccinini Srl'.
  AND lower(v_name) !~ '^installazione[[:space:]]+servizio[[:space:]]+gru[[:space:]]+'
  -- CARP-MASS1: flattened About Us / Chi siamo heading is not legal identity.
  -- Keep a legitimate company named "About Us S.r.l." eligible: this
  -- predicate needs a third name token followed by a corporate suffix.
  AND lower(v_name) !~ '^(about[[:space:]]+us|chi[[:space:]]+siamo)[[:space:]]+.+[[:space:]]+(s[.]?[[:space:]]*r[.]?[[:space:]]*l[.]?|s[.]?[[:space:]]*p[.]?[[:space:]]*a[.]?|s[.]?[[:space:]]*n[.]?[[:space:]]*c[.]?|s[.]?[[:space:]]*a[.]?[[:space:]]*s[.]?)([^[:alnum:]]|$)'
  -- MASS2B: extracted site menu "Mission In" is not part of the company name.
  -- Preserve a legitimate short legal entity "Mission In Srl".
  AND lower(v_name) !~ '^mission[[:space:]]+in[[:space:]]+.+[[:space:]]+(s[.]?[[:space:]]*r[.]?[[:space:]]*l[.]?|s[.]?[[:space:]]*p[.]?[[:space:]]*a[.]?|s[.]?[[:space:]]*n[.]?[[:space:]]*c[.]?)([^[:alnum:]]|$)'
  -- MASS2B: "Realizzazione e Allestimenti La ..." is a flattened page heading.
  AND lower(v_name) !~ '^realizzazione[[:space:]]+e[[:space:]]+allestimenti[[:space:]]+la[[:space:]]+.+[[:space:]]+(s[.]?[[:space:]]*r[.]?[[:space:]]*l[.]?|s[.]?[[:space:]]*p[.]?[[:space:]]*a[.]?|s[.]?[[:space:]]*n[.]?[[:space:]]*c[.]?)([^[:alnum:]]|$)'
  -- at most 6 words before the legal form
  AND coalesce(array_length(regexp_split_to_array(v_core,'[[:space:]]+'),1),0) <= 6;
END
$function$;
ALTER FUNCTION private.net_it_legal_name_quality_ok(text) OWNER TO postgres;
REVOKE ALL ON FUNCTION private.net_it_legal_name_quality_ok(text) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.net_vat1_it_vat_ok(p_vat text)
 RETURNS boolean
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
DECLARE
  v_sum integer := 0;
  v_digit integer;
BEGIN
  IF p_vat IS NULL OR p_vat !~ '^[0-9]{11}$' OR p_vat = '00000000000' THEN
    RETURN false;
  END IF;
  FOR i IN 1..10 LOOP
    v_digit := substr(p_vat, i, 1)::integer;
    IF i % 2 = 0 THEN
      v_digit := v_digit * 2;
      IF v_digit > 9 THEN v_digit := v_digit - 9; END IF;
    END IF;
    v_sum := v_sum + v_digit;
  END LOOP;
  RETURN (10 - v_sum % 10) % 10 = substr(p_vat, 11, 1)::integer;
END
$function$;
ALTER FUNCTION private.net_vat1_it_vat_ok(text) OWNER TO postgres;
REVOKE ALL ON FUNCTION private.net_vat1_it_vat_ok(text) FROM PUBLIC, anon, authenticated, service_role;
