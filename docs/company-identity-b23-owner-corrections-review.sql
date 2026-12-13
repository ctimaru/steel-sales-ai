-- COMPANY-IDENTITY B2/B3: owner proposals and append-only attestations.
-- Neither submitting nor deciding a proposal changes canonical company data.
create table private.company_identity_owner_corrections (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  network_company_id uuid not null references public.network_companies(id) on delete restrict,
  claim_id uuid not null references public.network_company_claims(id) on delete restrict,
  link_id uuid not null references public.organization_network_company_links(id) on delete restrict,
  actor_user_id uuid references auth.users(id) on delete set null,
  request_key uuid not null,
  field_key text not null check (field_key in ('legal_name','vat_id','registration_id')),
  previous_value text check (char_length(previous_value)<=255),
  proposed_value text not null check (
    char_length(proposed_value) between 2 and
      case when field_key='legal_name' then 255 else 128 end
    and proposed_value=btrim(proposed_value) and proposed_value !~ '[[:cntrl:]]'
  ),
  source_kind text not null check (source_kind in ('owner_declaration','first_party_reference')),
  source_url text check (char_length(source_url)<=500),
  owner_note text check (char_length(owner_note)<=400 and owner_note !~ '[[:cntrl:]]'),
  created_at timestamptz not null default clock_timestamp(),
  unique (organization_id,network_company_id,request_key),
  check (previous_value is distinct from proposed_value),
  check ((source_kind='owner_declaration' and source_url is null)
      or (source_kind='first_party_reference' and source_url is not null))
);
create index company_identity_b23_correction_scope_idx
 on private.company_identity_owner_corrections(network_company_id,organization_id,claim_id,link_id,created_at desc,id desc);
create index company_identity_b23_correction_actor_idx
 on private.company_identity_owner_corrections(actor_user_id) where actor_user_id is not null;
create table private.company_identity_owner_decisions (
  id uuid primary key default gen_random_uuid(),
  correction_id uuid not null references private.company_identity_owner_corrections(id) on delete restrict,
  actor_user_id uuid references auth.users(id) on delete set null,
  event_key uuid not null,
  event_no integer not null check (event_no between 1 and 20),
  event_kind text not null check (event_kind in ('submitted','owner_supported','owner_disputed','owner_withdrawn')),
  decision_note text check (char_length(decision_note) between 12 and 400 and decision_note !~ '[[:cntrl:]]'),
  occurred_at timestamptz not null default clock_timestamp(),
  unique (correction_id,event_no),
  unique (correction_id,event_key),
  check ((event_no=1 and event_kind='submitted' and decision_note is null)
      or (event_no>1 and event_kind<>'submitted' and decision_note is not null))
);
create index company_identity_b23_decision_actor_idx
 on private.company_identity_owner_decisions(actor_user_id) where actor_user_id is not null;
alter table private.company_identity_owner_corrections enable row level security;
alter table private.company_identity_owner_decisions enable row level security;
revoke all on private.company_identity_owner_corrections,private.company_identity_owner_decisions
 from public,anon,authenticated,service_role;
-- Reuse the established account-erasure exception: only nested FK SET NULL
-- on actor_user_id after actual Auth user deletion; every other field immutable.
create trigger company_identity_b23_corrections_immutable
 before update or delete on private.company_identity_owner_corrections
 for each row execute function private.company_ux2c1_decision_immutable_guard();
create trigger company_identity_b23_decisions_immutable
 before update or delete on private.company_identity_owner_decisions
 for each row execute function private.company_ux2c1_decision_immutable_guard();

-- Same COMPANY-UX2 owner authority, strengthened for legal identity proposals.
-- Lock current company/membership/claim/link and live session before writes.
-- Direct claims and established registration bridges are both legitimate.
create function private.company_identity_b23_authorize(p_org uuid,p_company uuid,p_write boolean)
returns table(actor_id uuid,approved_claim_id uuid,active_link_id uuid,
 legal_name text,vat_id text,registration_id text,website_domain text)
language plpgsql volatile security definer set search_path=''
as $fn$
declare
 v_actor uuid;
 v_session_text text;
 v_company public.network_companies%rowtype;
 v_claim uuid;
 v_link uuid;
 v_application uuid;
begin
 v_actor:=private.company_ux2c1_require_owner(p_org,p_company);
 v_session_text:=(select auth.jwt())->>'session_id';
 if v_session_text is null or v_session_text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
   raise exception 'active verified session required' using errcode='42501';
 end if;
 if p_write then
   select n.* into v_company from public.network_companies n where n.id=p_company for update;
 else
   select n.* into v_company from public.network_companies n where n.id=p_company for share;
 end if;
 if not found or v_company.archived_at is not null
   or v_company.publication_status not in ('draft','pending_review','published')
   or v_company.claimed_status is distinct from 'claimed' then
   raise exception 'active managed company required' using errcode='42501';
 end if;
 -- All authority rows are re-read under lock; changes/revocations cannot
 -- race a successful append. No client-supplied actor or claim ID.
 select c.id,l.id,l.application_id into v_claim,v_link,v_application
 from public.organization_memberships m
 join public.network_company_claims c on c.organization_id=m.organization_id
 join public.organization_network_company_links l on l.organization_id=c.organization_id
   and l.network_company_id=c.network_company_id
 where m.organization_id=p_org and m.user_id=v_actor
   and m.status='active' and m.role='admin'
   and c.network_company_id=p_company and c.status='approved'
   and c.proof_status='verified' and c.revoked_at is null
   and l.link_status='active'
   and (l.claim_id=c.id or (l.claim_id is null and l.application_id is not null))
 for share of m,c,l;
 if not found then
   raise exception 'active verified claim and membership required' using errcode='42501';
 end if;
 if v_application is not null then
   perform 1 from public.company_registration_applications a
   where a.id=v_application and a.application_status='activated'
     and a.activated_organization_id=p_org and a.matched_network_company_id=p_company
   for share;
   if not found then raise exception 'active registration bridge required' using errcode='42501'; end if;
 end if;
 perform 1 from auth.users u join auth.sessions s on s.user_id=u.id
 where u.id=v_actor and s.id=v_session_text::uuid
   and u.email_confirmed_at is not null and u.deleted_at is null
   and u.is_anonymous is false and (u.banned_until is null or u.banned_until<=clock_timestamp())
   and (s.not_after is null or s.not_after>clock_timestamp())
 for share of u,s;
 if not found then
   raise exception 'active verified session required' using errcode='42501';
 end if;
 return query select v_actor,v_claim,v_link,v_company.legal_name,v_company.vat_id,
   v_company.registration_id,v_company.website_domain;
end;
$fn$;
revoke all on function private.company_identity_b23_authorize(uuid,uuid,boolean)
 from public,anon,authenticated,service_role;

create function private.company_identity_b23_status(p_event text)
returns text language sql immutable security invoker set search_path=''
as $fn$
 select case p_event when 'owner_withdrawn' then 'withdrawn'
   when 'owner_disputed' then 'disputed'
   when 'submitted' then 'pending_verification'
   when 'owner_supported' then 'pending_verification' else 'unavailable' end;
$fn$;
revoke all on function private.company_identity_b23_status(text) from public,anon,authenticated,service_role;
create function private.company_identity_b23_receipt(p_id uuid,p_event uuid,p_replayed boolean)
returns jsonb language sql stable security invoker set search_path=''
as $fn$
 select jsonb_build_object('contract','company-identity-b23-v1','correction_id',p_id,
   'event_id',p_event,'status',private.company_identity_b23_status(d.event_kind),
   'last_event_no',d.event_no,'replayed',p_replayed,'applied',false,
   'verifies_legal_identity',false,'grants_ownership',false)
 from private.company_identity_owner_decisions d where d.correction_id=p_id
 order by d.event_no desc limit 1;
$fn$;
revoke all on function private.company_identity_b23_receipt(uuid,uuid,boolean) from public,anon,authenticated,service_role;

create function private.company_identity_b23_submit_impl(
 p_org uuid,p_company uuid,p_request_key uuid,p_field text,p_expected_old text,
 p_new text,p_source_kind text,p_source_url text,p_note text)
returns jsonb language plpgsql volatile security definer set search_path=''
as $fn$
declare
 a record; prior private.company_identity_owner_corrections%rowtype;
 v_old text; v_new text:=btrim(p_new); v_note text:=nullif(btrim(p_note),'');
 v_url text:=nullif(btrim(p_source_url),''); v_host text; v_id uuid; v_event uuid;
begin
 select * into a from private.company_identity_b23_authorize(p_org,p_company,true);
 if p_request_key is null or p_field is null or p_field not in ('legal_name','vat_id','registration_id')
   or v_new is null or char_length(v_new) not between 2 and (case when p_field='legal_name' then 255 else 128 end)
   or v_new ~ '[[:cntrl:]]' or char_length(v_note)>400 or v_note ~ '[[:cntrl:]]'
   or p_source_kind is null or p_source_kind not in ('owner_declaration','first_party_reference')
   or (p_source_kind='owner_declaration' and v_url is not null)
   or (p_source_kind='first_party_reference' and v_url is null) then
   raise exception 'invalid correction fields or provenance' using errcode='22023';
 end if;
 -- Store a bounded reference, not a document upload, query/token, or fetch instruction.
 if v_url is not null then
   if char_length(v_url)>500 or v_url !~ '^https://[A-Za-z0-9.-]+(/[A-Za-z0-9._~/%+-]*)?$' then
     raise exception 'invalid first-party source reference' using errcode='22023';
   end if;
   v_host:=lower(split_part(split_part(v_url,'/',3),':',1));
   if nullif(btrim(a.website_domain),'') is null
      or regexp_replace(v_host,'^www[.]','') is distinct from
         regexp_replace(lower(btrim(a.website_domain)),'^www[.]','') then
     raise exception 'first-party source domain mismatch' using errcode='22023';
   end if;
 end if;
 select * into prior from private.company_identity_owner_corrections c
 where c.organization_id=p_org and c.network_company_id=p_company and c.request_key=p_request_key;
 if found then
   if prior.actor_user_id is distinct from a.actor_id or prior.claim_id<>a.approved_claim_id
      or prior.link_id<>a.active_link_id or prior.field_key<>p_field
      or prior.previous_value is distinct from p_expected_old or prior.proposed_value<>v_new
      or prior.source_kind<>p_source_kind or prior.source_url is distinct from v_url
      or prior.owner_note is distinct from v_note then
     raise exception 'idempotency key conflict' using errcode='22023';
   end if;
   select d.id into v_event from private.company_identity_owner_decisions d
   where d.correction_id=prior.id and d.event_no=1;
   return private.company_identity_b23_receipt(prior.id,v_event,true);
 end if;
 v_old:=case p_field when 'legal_name' then a.legal_name when 'vat_id' then a.vat_id else a.registration_id end;
 if p_expected_old is distinct from v_old then
   raise exception 'stale canonical identity snapshot' using errcode='40001';
 end if;
 if v_new is not distinct from v_old then raise exception 'no correction change' using errcode='22023'; end if;
 if exists(select 1 from private.company_identity_owner_corrections c
    join lateral(select d.event_kind from private.company_identity_owner_decisions d
      where d.correction_id=c.id order by d.event_no desc limit 1) last on true
    where c.organization_id=p_org and c.network_company_id=p_company
      and c.claim_id=a.approved_claim_id and c.link_id=a.active_link_id
      and c.field_key=p_field and last.event_kind<>'owner_withdrawn') then
   raise exception 'withdraw existing correction before replacement' using errcode='22023';
 end if;
 if (select count(*) from private.company_identity_owner_corrections c
    where c.network_company_id=p_company and c.created_at>clock_timestamp()-interval '24 hours')>=20 then
   raise exception 'company correction daily limit reached' using errcode='54000';
 end if;
 insert into private.company_identity_owner_corrections(
   organization_id,network_company_id,claim_id,link_id,actor_user_id,request_key,
   field_key,previous_value,proposed_value,source_kind,source_url,owner_note)
 values(p_org,p_company,a.approved_claim_id,a.active_link_id,a.actor_id,p_request_key,
   p_field,v_old,v_new,p_source_kind,v_url,v_note) returning id into v_id;
 insert into private.company_identity_owner_decisions(correction_id,actor_user_id,event_key,event_no,event_kind)
 values(v_id,a.actor_id,p_request_key,1,'submitted') returning id into v_event;
 return private.company_identity_b23_receipt(v_id,v_event,false);
end;
$fn$;
revoke all on function private.company_identity_b23_submit_impl(uuid,uuid,uuid,text,text,text,text,text,text)
 from public,anon,authenticated,service_role;
grant execute on function private.company_identity_b23_submit_impl(uuid,uuid,uuid,text,text,text,text,text,text) to authenticated;

create function private.company_identity_b23_decide_impl(
 p_org uuid,p_company uuid,p_correction uuid,p_event_key uuid,p_decision text,p_note text)
returns jsonb language plpgsql volatile security definer set search_path=''
as $fn$
declare a record; v_prior private.company_identity_owner_decisions%rowtype;
 v_last private.company_identity_owner_decisions%rowtype; v_id uuid;
 v_note text:=btrim(p_note);
begin
 select * into a from private.company_identity_b23_authorize(p_org,p_company,true);
 if p_correction is null or p_event_key is null or p_decision is null
    or p_decision not in ('owner_supported','owner_disputed','owner_withdrawn')
    or v_note is null or char_length(v_note) not between 12 and 400 or v_note ~ '[[:cntrl:]]' then
   raise exception 'invalid owner decision' using errcode='22023';
 end if;
 perform 1 from private.company_identity_owner_corrections c where c.id=p_correction
   and c.organization_id=p_org and c.network_company_id=p_company
   and c.claim_id=a.approved_claim_id and c.link_id=a.active_link_id;
 if not found then raise exception 'correction unavailable in owner scope' using errcode='42501'; end if;
 select * into v_prior from private.company_identity_owner_decisions d
   where d.correction_id=p_correction and d.event_key=p_event_key;
 if found then
   if v_prior.actor_user_id is distinct from a.actor_id or v_prior.event_kind<>p_decision
       or v_prior.decision_note is distinct from v_note then
     raise exception 'idempotency key conflict' using errcode='22023';
   end if;
   return private.company_identity_b23_receipt(p_correction,v_prior.id,true);
 end if;
 select * into v_last from private.company_identity_owner_decisions d
   where d.correction_id=p_correction order by d.event_no desc limit 1;
 if not found or v_last.event_kind='owner_withdrawn' or v_last.event_kind=p_decision then
   raise exception 'invalid decision transition' using errcode='22023';
 end if;
 -- Always reserve the final slot for withdrawal, even after repeated attestations.
 if v_last.event_no>=20 or (v_last.event_no>=19 and p_decision<>'owner_withdrawn') then
   raise exception 'decision history limit reached' using errcode='54000';
 end if;
 if p_decision<>'owner_withdrawn' and (select count(*) from private.company_identity_owner_decisions d
    join private.company_identity_owner_corrections c on c.id=d.correction_id
    where c.network_company_id=p_company and d.occurred_at>clock_timestamp()-interval '24 hours'
      and d.event_no>1)>=60 then
   raise exception 'company decision daily limit reached' using errcode='54000';
 end if;
 insert into private.company_identity_owner_decisions(correction_id,actor_user_id,event_key,event_no,event_kind,decision_note)
 values(p_correction,a.actor_id,p_event_key,v_last.event_no+1,p_decision,v_note) returning id into v_id;
 return private.company_identity_b23_receipt(p_correction,v_id,false);
end;
$fn$;
revoke all on function private.company_identity_b23_decide_impl(uuid,uuid,uuid,uuid,text,text)
 from public,anon,authenticated,service_role;
grant execute on function private.company_identity_b23_decide_impl(uuid,uuid,uuid,uuid,text,text) to authenticated;

create function private.company_identity_b23_list_impl(p_org uuid,p_company uuid,p_limit integer,p_before_id uuid)
returns jsonb language plpgsql volatile security definer set search_path=''
as $fn$
declare a record; v_cursor timestamptz; v_items jsonb; v_next uuid;
begin
 select * into a from private.company_identity_b23_authorize(p_org,p_company,false);
 if p_limit is null or p_limit not between 1 and 20 then raise exception 'invalid page size' using errcode='22023'; end if;
 if p_before_id is not null then
   select c.created_at into v_cursor from private.company_identity_owner_corrections c
    where c.id=p_before_id and c.organization_id=p_org and c.network_company_id=p_company
      and c.claim_id=a.approved_claim_id and c.link_id=a.active_link_id;
   if not found then raise exception 'invalid correction cursor' using errcode='22023'; end if;
 end if;
 with page as (
   select c.* from private.company_identity_owner_corrections c
   where c.organization_id=p_org and c.network_company_id=p_company
     and c.claim_id=a.approved_claim_id and c.link_id=a.active_link_id
     and (p_before_id is null or (c.created_at,c.id)<(v_cursor,p_before_id))
   order by c.created_at desc,c.id desc limit p_limit
 ), items as (
   select p.id,p.created_at,jsonb_build_object(
    'correction_id',p.id,'field',p.field_key,'previous_value',p.previous_value,
    'proposed_value',p.proposed_value,'source_kind',p.source_kind,'source_url',p.source_url,
    'owner_note',p.owner_note,'actor_user_id',p.actor_user_id,'created_at',p.created_at,
    'status',private.company_identity_b23_status(last.event_kind),'applied',false,
    'events',coalesce((select jsonb_agg(jsonb_build_object('event_id',d.id,'event_no',d.event_no,
      'kind',d.event_kind,'actor_user_id',d.actor_user_id,'note',d.decision_note,'occurred_at',d.occurred_at)
      order by d.event_no) from private.company_identity_owner_decisions d where d.correction_id=p.id),'[]'::jsonb)
   ) as item from page p
   left join lateral(select d.event_kind from private.company_identity_owner_decisions d
      where d.correction_id=p.id order by d.event_no desc limit 1) last on true
 )
 select coalesce(jsonb_agg(item order by created_at desc,id desc),'[]'::jsonb),
   case when count(*)=p_limit then (array_agg(id order by created_at asc,id asc))[1] else null end
 into v_items,v_next from items;
 return jsonb_build_object('contract','company-identity-b23-v1',
   'current_identity',jsonb_build_object('legal_name',a.legal_name,'vat_id',a.vat_id,'registration_id',a.registration_id),
   'corrections',v_items,'next_cursor',v_next,'applies_corrections',false);
end;
$fn$;
revoke all on function private.company_identity_b23_list_impl(uuid,uuid,integer,uuid)
 from public,anon,authenticated,service_role;
grant execute on function private.company_identity_b23_list_impl(uuid,uuid,integer,uuid) to authenticated;

-- Public API facades are invoker-only. Private entrypoints independently
-- recheck session, tenant and current approved claim; no table grants.
create function public.company_identity_b23_submit(
 p_org uuid,p_company uuid,p_request_key uuid,p_field text,p_expected_old text,
 p_new text,p_source_kind text,p_source_url text default null,p_note text default null)
returns jsonb language sql volatile security invoker set search_path=''
as $fn$
 select private.company_identity_b23_submit_impl(p_org,p_company,p_request_key,p_field,p_expected_old,p_new,p_source_kind,p_source_url,p_note);
$fn$;
create function public.company_identity_b23_decide(
 p_org uuid,p_company uuid,p_correction uuid,p_event_key uuid,p_decision text,p_note text)
returns jsonb language sql volatile security invoker set search_path=''
as $fn$
 select private.company_identity_b23_decide_impl(p_org,p_company,p_correction,p_event_key,p_decision,p_note);
$fn$;
create function public.company_identity_b23_list(p_org uuid,p_company uuid,p_limit integer default 10,p_before_id uuid default null)
returns jsonb language sql volatile security invoker set search_path=''
as $fn$
 select private.company_identity_b23_list_impl(p_org,p_company,p_limit,p_before_id);
$fn$;
revoke all on function public.company_identity_b23_submit(uuid,uuid,uuid,text,text,text,text,text,text),
 public.company_identity_b23_decide(uuid,uuid,uuid,uuid,text,text),
 public.company_identity_b23_list(uuid,uuid,integer,uuid) from public,anon,authenticated,service_role;
grant execute on function public.company_identity_b23_submit(uuid,uuid,uuid,text,text,text,text,text,text),
 public.company_identity_b23_decide(uuid,uuid,uuid,uuid,text,text),
 public.company_identity_b23_list(uuid,uuid,integer,uuid) to authenticated;
comment on table private.company_identity_owner_corrections is
 'B2 owner-declared legal identity proposals; immutable evidence, not canonical writes or verified identity.';
comment on table private.company_identity_owner_decisions is
 'B3 append-only owner attestations. No automatic verification, publication or authorization.';
