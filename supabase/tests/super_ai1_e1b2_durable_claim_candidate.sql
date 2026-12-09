-- E.1.B.2.C: isolated durable reservation rehearsal ONLY.
-- Not a migration. No exposed operational API, scheduler or provider authority.
-- A successful claim is a reservation, NOT a sent message or human approval.
create table private.super_ai1_e1b2_delivery_claims (
  dispatch_id uuid not null references public.buyer_rfq_dispatches(id) on delete restrict,
  rfq_id uuid not null references public.buyer_rfq_campaigns(id) on delete restrict,
  supplier_id uuid not null references public.buyer_rfq_suppliers(id) on delete restrict,
  owner_user_id uuid not null,
  organization_id uuid not null,
  message_kind text not null check (message_kind in ('invite','reminder')),
  sequence integer not null check (sequence>0),
  idempotency_key text not null unique check (char_length(idempotency_key) between 1 and 200),
  recipient_sha256 text not null check (recipient_sha256 ~ '^[0-9a-f]{64}$'),
  payload_sha256 text not null check (payload_sha256 ~ '^[0-9a-f]{64}$'),
  claimed_at timestamptz not null default clock_timestamp(),
  primary key(dispatch_id,message_kind,sequence)
);
-- Deliberately conservative first slice: exactly one outstanding claim per
-- dispatch. No automatic expiry or reset; uncertain outcome needs trusted
-- reconciliation. Do not delete claims to enable retries.
create unique index super_ai1_e1b2_claim_one_unresolved
  on private.super_ai1_e1b2_delivery_claims(dispatch_id);
alter table private.super_ai1_e1b2_delivery_claims enable row level security;
revoke all on private.super_ai1_e1b2_delivery_claims from public,anon,authenticated,service_role;

create function private.super_ai1_e1b2_claim_delivery(
  p_dispatch_id uuid,p_recipient_email text,p_idempotency_key text,
  p_kind text,p_payload_sha256 text
)
returns boolean language plpgsql volatile security invoker set search_path=''
as $$
declare
  d public.buyer_rfq_dispatches%rowtype;
  v_sequence integer;
  v_expected_key text;
  v_claimed uuid;
begin
  if (select auth.uid()) is null
     or p_dispatch_id is null or p_recipient_email is null
     or p_idempotency_key is null or p_kind is null
     or p_kind not in ('invite','reminder')
     or p_payload_sha256 is null or p_payload_sha256 !~ '^[0-9a-f]{64}$'
     or char_length(p_idempotency_key)>200 or char_length(p_recipient_email)>320
  then return false; end if;
  -- Same row lock as existing retry/reminder preparation. Check live scope
  -- AFTER acquiring the lock, not on a cached UI result.
  select * into d from public.buyer_rfq_dispatches
    where id=p_dispatch_id and owner_user_id=(select auth.uid()) for update;
  if not found then return false; end if;
  if not private.super_ai1_e1b2_delivery_preflight_impl(
    p_dispatch_id,p_recipient_email,p_idempotency_key,p_kind
  ) then return false; end if;
  v_sequence:=case when p_kind='invite' then d.attempt_count+1 else d.reminder_count+1 end;
  v_expected_key:='rfqh3-'||d.id::text||'-'||p_kind||'-v'||v_sequence::text;
  if v_expected_key is distinct from p_idempotency_key then return false; end if;
  insert into private.super_ai1_e1b2_delivery_claims(
    dispatch_id,rfq_id,supplier_id,owner_user_id,organization_id,message_kind,
    sequence,idempotency_key,recipient_sha256,payload_sha256
  ) values (
    d.id,d.rfq_id,d.supplier_id,d.owner_user_id,d.organization_id,p_kind,
    v_sequence,v_expected_key,encode(sha256(convert_to(p_recipient_email,'UTF8')),'hex'),p_payload_sha256
  ) on conflict do nothing returning dispatch_id into v_claimed;
  return v_claimed is not null;
end;
$$;
revoke all on function private.super_ai1_e1b2_claim_delivery(uuid,text,text,text,text)
  from public,anon,authenticated,service_role;

-- Integrate a hold into the candidate retry/reminder routines without
-- replacing their checked source. Called by the rehearsal generator only.
create function private.super_ai1_e1b2_assert_unresolved_hold(p_dispatch_id uuid)
returns void language plpgsql stable security invoker set search_path=''
as $$
begin
  if exists(select 1 from private.super_ai1_e1b2_delivery_claims c where c.dispatch_id=p_dispatch_id)
  then raise exception 'RFQ delivery outcome requires reconciliation' using errcode='55000'; end if;
end;
$$;
revoke all on function private.super_ai1_e1b2_assert_unresolved_hold(uuid) from public,anon,authenticated,service_role;
