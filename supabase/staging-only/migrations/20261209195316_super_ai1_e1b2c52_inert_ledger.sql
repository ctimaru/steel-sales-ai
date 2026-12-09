-- SUPER-AI1 E.1.B.2.C.5.2: STAGING ONLY, inert private storage.
-- Exact DDL subset of accepted d1fffe3c4df8a6f46f63dc2673fe41c07d8d715f.
-- Sources: 7203344b4630467ae5b5fe75e4e50d00a57d3bff,
-- 4cd8094943ded001913fdd44f09700439b4d0f4b, c395ffd9653eec8114b622a7db4486f2ea525d9b.
-- No data, public RPC, worker, grant, admission or provider call.
-- Empty private ledgers do not activate RFQ execution.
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

create table private.super_ai1_e1b2_confirmations (
  operation_id uuid primary key default gen_random_uuid(),
  rfq_id uuid not null,
  organization_id uuid not null,
  actor_id uuid not null,
  session_id uuid not null,
  material_sha256 text not null check(material_sha256 ~ '^[0-9a-f]{64}$'),
  review_sha256 text not null check(review_sha256 ~ '^[0-9a-f]{64}$'),
  due_at timestamptz,
  buyer_message text,
  plan jsonb not null check(jsonb_typeof(plan)='array'),
  created_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null,
  confirmed_at timestamptz
);
alter table private.super_ai1_e1b2_confirmations enable row level security;
revoke all on private.super_ai1_e1b2_confirmations from public,anon,authenticated,service_role;

alter table private.super_ai1_e1b2_delivery_claims
  add column confirmation_id uuid references private.super_ai1_e1b2_confirmations(operation_id),
  add column execution_state text not null default 'reserved'
    check(execution_state in ('reserved','post_authorized','uncertain','accepted','conflict')),
  add column provider_id uuid;
create unique index super_ai1_e1b2_provider_identity
  on private.super_ai1_e1b2_delivery_claims(provider_id) where provider_id is not null;

create table private.super_ai1_e1b2_result_receipts (
  event_id uuid primary key,
  attempt_key text not null references private.super_ai1_e1b2_delivery_claims(idempotency_key),
  payload_sha256 text not null,
  outcome text not null check(outcome in ('uncertain','accepted')),
  provider_id uuid,
  received_at timestamptz not null default clock_timestamp(),
  check((outcome='accepted')=(provider_id is not null))
);
alter table private.super_ai1_e1b2_result_receipts enable row level security;
revoke all on private.super_ai1_e1b2_result_receipts from public,anon,authenticated,service_role;

create table private.super_ai1_e1b2_verified_intents (
  operation_id uuid not null references private.super_ai1_e1b2_confirmations(operation_id),
  dispatch_id uuid primary key,
  correlation text not null unique check(correlation ~ '^[0-9a-f]{64}$'),
  payload_sha256 text not null check(payload_sha256 ~ '^[0-9a-f]{64}$'),
  recipient_sha256 text not null check(recipient_sha256 ~ '^[0-9a-f]{64}$'),
  sender_sha256 text not null check(sender_sha256 ~ '^[0-9a-f]{64}$'),
  subject_sha256 text not null check(subject_sha256 ~ '^[0-9a-f]{64}$'),
  prepared_at timestamptz not null default clock_timestamp(),
  delivery_outcome text not null default 'unobserved' check(delivery_outcome in ('unobserved','accepted','delayed','delivered','bounced','complained','failed','suppressed','conflict'))
);
alter table private.super_ai1_e1b2_verified_intents enable row level security;
revoke all on private.super_ai1_e1b2_verified_intents from public,anon,authenticated,service_role;

create table private.super_ai1_e1b2_verified_events (
  event_id text primary key check(char_length(event_id) between 1 and 200),
  dispatch_id uuid not null references private.super_ai1_e1b2_verified_intents(dispatch_id),
  provider_id uuid not null,
  event_sha256 text not null check(event_sha256 ~ '^[0-9a-f]{64}$'),
  occurred_at timestamptz not null,
  event_kind text not null check(event_kind in ('accepted','delayed','delivered','bounced','complained','failed','suppressed')),
  result text not null check(result in ('accepted','conflict')),
  received_at timestamptz not null default clock_timestamp()
);
alter table private.super_ai1_e1b2_verified_events enable row level security;
revoke all on private.super_ai1_e1b2_verified_events from public,anon,authenticated,service_role;

alter table private.super_ai1_e1b2_delivery_claims
  drop constraint super_ai1_e1b2_delivery_claims_execution_state_check,
  add constraint super_ai1_e1b2_delivery_claims_execution_state_check
    check(execution_state in ('reserved','post_authorized','uncertain','accepted','rejected','conflict')),
  add column post_authorized_at timestamptz;
create function private.super_ai1_e1b2_stamp_post() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if old.execution_state='reserved' and new.execution_state='post_authorized' then
    new.post_authorized_at:=clock_timestamp();
  elsif new.post_authorized_at is distinct from old.post_authorized_at then
    raise exception 'E1B2_POST_TIMESTAMP_IMMUTABLE' using errcode='55000';
  end if;
  return new;
end;
$$;
revoke all on function private.super_ai1_e1b2_stamp_post() from public,anon,authenticated,service_role;
create trigger super_ai1_e1b2_stamp_post before update on private.super_ai1_e1b2_delivery_claims
for each row execute function private.super_ai1_e1b2_stamp_post();
