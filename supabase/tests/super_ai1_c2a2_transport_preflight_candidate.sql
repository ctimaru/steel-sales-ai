-- B2.C2.A2 REVIEW ONLY. Install only after exact A1 fence in disposable CI.
-- No generic caller-controlled transport authority or service-role execution.
do $gate$ begin
  if current_database()<>'postgres' or current_user<>'postgres' or session_user<>'postgres'
    or to_regclass('private.super_ai1_c1_admissions') is null
    or to_regprocedure('private.super_ai1_c2_require_legacy(uuid)') is null
    or to_regprocedure('public.rfqh3_delivery_preflight(uuid,text,text,text)') is not null
    or to_regprocedure('public.rfqh6_delivery_preflight(uuid,uuid,text,text)') is not null
  then raise exception 'C2A2_BOUNDARY_REQUIRED' using errcode='55000'; end if;
end $gate$;

-- Reuse the installed private, source-verified delivery reader. The public
-- wrapper is invoker; the narrow private implementation independently
-- validates real session, owner, permanent routing pin, recipient and queue.
create function private.super_ai1_c2_rfqh3_preflight(p_dispatch uuid,p_recipient text,p_key text,p_kind text)
returns boolean language plpgsql volatile security definer
set search_path='' set lock_timeout='1500ms' as $fn$
declare rfq uuid;
begin
  perform private.super_ai1_e1b2_session();
  if p_kind is null or p_kind not in ('invite','reminder') or p_recipient is null or p_key is null then return false; end if;
  select d.rfq_id into rfq from public.buyer_rfq_dispatches d
    where d.id=p_dispatch and d.owner_user_id=auth.uid();
  if not found then return false; end if;
  perform private.super_ai1_c2_require_legacy(rfq);
  return coalesce(private.super_ai1_e1b2_delivery_preflight_impl(p_dispatch,p_recipient,p_key,p_kind),false);
exception when insufficient_privilege or lock_not_available or serialization_failure then return false;
end;
$fn$;
revoke all on function private.super_ai1_c2_rfqh3_preflight(uuid,text,text,text) from public,anon,authenticated,service_role;
grant execute on function private.super_ai1_c2_rfqh3_preflight(uuid,text,text,text) to authenticated;
create function public.rfqh3_delivery_preflight(p_dispatch_id uuid,p_recipient_email text,p_idempotency_key text,p_kind text)
returns boolean language sql volatile security invoker set search_path=''
as $$ select private.super_ai1_c2_rfqh3_preflight(p_dispatch_id,p_recipient_email,p_idempotency_key,p_kind); $$;
revoke all on function public.rfqh3_delivery_preflight(uuid,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.rfqh3_delivery_preflight(uuid,text,text,text) to authenticated;

-- Legacy negotiation notifications are tied to the exact pending message
-- and canonical delivery ledger. Assisted reservations cannot fall back.
create function private.super_ai1_c2_rfqh6_preflight(p_message uuid,p_dispatch uuid,p_recipient text,p_key text)
returns boolean language plpgsql volatile security definer
set search_path='' set lock_timeout='1500ms' as $fn$
declare rfq uuid;
begin
  perform private.super_ai1_e1b2_session();
  if p_message is null or p_dispatch is null or p_recipient is null
    or p_key is distinct from 'rfqh6-'||p_message::text then return false; end if;
  select m.rfq_id into rfq from public.buyer_rfq_negotiation_messages m
    where m.id=p_message and m.owner_user_id=auth.uid() and m.sender_role='buyer';
  if not found then return false; end if;
  perform private.super_ai1_c2_require_legacy(rfq);
  if exists(select 1 from rfqh_assisted_private.delivery_reservations where message_id=p_message)
    or not coalesce(private.super_ai1_e1b2_delivery_allowed(p_dispatch,p_recipient),false) then return false; end if;
  return exists(
    select 1 from public.buyer_rfq_negotiation_messages m
    join public.buyer_rfq_negotiation_threads t on t.id=m.thread_id and t.rfq_id=m.rfq_id and t.supplier_id=m.supplier_id
    join public.buyer_rfq_dispatches d on d.id=t.dispatch_id and d.rfq_id=m.rfq_id and d.supplier_id=m.supplier_id
    join public.buyer_rfq_dispatch_messages l on l.dispatch_id=d.id and l.rfq_id=m.rfq_id and l.supplier_id=m.supplier_id
    where m.id=p_message and m.owner_user_id=auth.uid() and m.sender_role='buyer'
      and m.notification_status='pending' and m.notification_provider_message_id is null
      and d.id=p_dispatch and d.owner_user_id=m.owner_user_id and d.organization_id=m.organization_id
      and d.status in ('sent','delivered','opened','delivery_delayed')
      and l.owner_user_id=m.owner_user_id and l.message_kind='negotiation'
      and l.idempotency_key=p_key and l.status='queued' and l.provider_message_id is null);
exception when insufficient_privilege or lock_not_available or serialization_failure then return false;
end;
$fn$;
revoke all on function private.super_ai1_c2_rfqh6_preflight(uuid,uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function private.super_ai1_c2_rfqh6_preflight(uuid,uuid,text,text) to authenticated;
create function public.rfqh6_delivery_preflight(p_message_id uuid,p_dispatch_id uuid,p_recipient_email text,p_idempotency_key text)
returns boolean language sql volatile security invoker set search_path=''
as $$ select private.super_ai1_c2_rfqh6_preflight(p_message_id,p_dispatch_id,p_recipient_email,p_idempotency_key); $$;
revoke all on function public.rfqh6_delivery_preflight(uuid,uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.rfqh6_delivery_preflight(uuid,uuid,text,text) to authenticated;
notify pgrst,'reload schema';
