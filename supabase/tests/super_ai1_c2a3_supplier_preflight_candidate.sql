-- B2.C2.A3. Disposable review candidate; requires the exact A1+A2 boundary.
-- Supplier-to-buyer notification preflight reuses the established bearer
-- capability, but binds it to a recent stored supplier message and recipient.
-- It returns only a boolean; no new recipient data, mutation or transport grant.
do $gate$ begin
  if current_database()<>'postgres' or current_user<>'postgres' or session_user<>'postgres'
    or to_regprocedure('private.super_ai1_c2_require_legacy(uuid)') is null
    or to_regprocedure('public.rfqh3_delivery_preflight(uuid,text,text,text)') is null
    or to_regprocedure('public.rfqh6_delivery_preflight(uuid,uuid,text,text)') is null
    or to_regprocedure('public.rfqh6_supplier_delivery_preflight(text,uuid,text,text,text)') is not null
  then raise exception 'C2A3_BOUNDARY_REQUIRED' using errcode='55000'; end if;
end $gate$;

create function rfqh_secure.super_ai1_c2_supplier_preflight(
  p_token_hash text,p_message_id uuid,p_recipient text,p_key text,p_body text
) returns boolean language plpgsql volatile security definer
set search_path='' set lock_timeout='1500ms' as $fn$
declare context jsonb; dispatch public.buyer_rfq_dispatches%rowtype;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
    or p_message_id is null or p_recipient is null or p_recipient<>lower(btrim(p_recipient))
    or char_length(p_recipient)>254
    or p_key is distinct from 'rfqh6-supplier-'||p_message_id::text
    or p_body is null or char_length(p_body) not between 1 and 4000
  then return false; end if;
  -- The existing exact source-gated context checks token, campaign and the
  -- irreversible pin, taking the same campaign-row lock as enrollment.
  context:=rfqh_secure.rfqh6_supplier_notification_context_impl(p_token_hash);
  if context->>'valid' is distinct from 'true'
    or lower(btrim(context->>'buyer_email')) is distinct from p_recipient
  then return false; end if;
  select * into dispatch from public.buyer_rfq_dispatches
    where token_hash=p_token_hash and rfq_id=(context->>'rfq_id')::uuid
      and status not in ('cancelled','failed','bounced','complained','declined');
  if not found then return false; end if;
  return exists(
    select 1 from public.buyer_rfq_negotiation_messages m
    join public.buyer_rfq_negotiation_threads t on t.id=m.thread_id and t.dispatch_id=dispatch.id
      and t.rfq_id=dispatch.rfq_id and t.supplier_id=dispatch.supplier_id
    where m.id=p_message_id and m.rfq_id=dispatch.rfq_id and m.supplier_id=dispatch.supplier_id
      and m.owner_user_id=dispatch.owner_user_id and m.organization_id=dispatch.organization_id
      and t.owner_user_id=dispatch.owner_user_id and t.organization_id=dispatch.organization_id
      and m.sender_role='supplier' and m.message_type='message'
      and m.notification_status='not_required' and m.body=p_body
      and m.created_at>=clock_timestamp()-interval '5 minutes'
      and m.created_at<=clock_timestamp()
      and t.status<>'closed');
exception when insufficient_privilege or lock_not_available or serialization_failure then return false;
end;
$fn$;
revoke all on function rfqh_secure.super_ai1_c2_supplier_preflight(text,uuid,text,text,text) from public,anon,authenticated,service_role;
grant execute on function rfqh_secure.super_ai1_c2_supplier_preflight(text,uuid,text,text,text) to anon,authenticated;
create function public.rfqh6_supplier_delivery_preflight(
  p_token_hash text,p_message_id uuid,p_recipient_email text,p_idempotency_key text,p_body text
) returns boolean language sql volatile security invoker set search_path=''
as $$ select rfqh_secure.super_ai1_c2_supplier_preflight(p_token_hash,p_message_id,p_recipient_email,p_idempotency_key,p_body); $$;
revoke all on function public.rfqh6_supplier_delivery_preflight(text,uuid,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.rfqh6_supplier_delivery_preflight(text,uuid,text,text,text) to anon,authenticated;
notify pgrst,'reload schema';
