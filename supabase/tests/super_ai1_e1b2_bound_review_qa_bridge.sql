-- DISPOSABLE ONLY. Never copy these QA wrappers into a hosted migration.
drop function public.super_ai1_e1b2_claim_qa(uuid,text,text,text,text);
drop function private.super_ai1_e1b2_claim_qa_impl(uuid,text,text,text,text);
create function private.super_ai1_e1b2_review_qa_impl(p_secret text,p_action text,p_args jsonb)
returns jsonb language plpgsql volatile security definer set search_path='' set lock_timeout='1500ms' as $$
begin
  if auth.uid() is null or private.super_ai1_e1b2_hash(p_secret) is distinct from '@@REVIEW@@'
  then raise exception 'DISPOSABLE_SERVER_ONLY' using errcode='42501'; end if;
  case p_action
  when 'project' then return private.super_ai1_e1b2_review_projection((p_args->>'rfq')::uuid);
  when 'prepare' then return private.super_ai1_e1b2_prepare_bound((p_args->>'rfq')::uuid,p_args->>'material',(p_args->>'due')::timestamptz,p_args->>'message',p_args->'plan',p_args->'intents');
  when 'confirm' then return to_jsonb(private.super_ai1_e1b2_confirm((p_args->>'operation')::uuid,p_args->>'revision'));
  when 'reserve' then return to_jsonb(private.super_ai1_e1b2_reserve_confirmed((p_args->>'operation')::uuid,(p_args->>'dispatch')::uuid,p_args->>'recipient',p_args->>'key',p_args->>'payload'));
  when 'post' then return to_jsonb(private.super_ai1_e1b2_authorize_post((p_args->>'operation')::uuid,(p_args->>'dispatch')::uuid,p_args->>'recipient',p_args->>'key',p_args->>'payload'));
  when 'uncertain' then return to_jsonb(private.super_ai1_e1b2_record_result((p_args->>'operation')::uuid,(p_args->>'dispatch')::uuid,p_args->>'key',p_args->>'payload',(p_args->>'event')::uuid,'uncertain',null));
  else raise exception 'DISPOSABLE_ACTION' using errcode='22023';
  end case;
end;
$$;
revoke all on function private.super_ai1_e1b2_review_qa_impl(text,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function private.super_ai1_e1b2_review_qa_impl(text,text,jsonb) to authenticated;
create function public.super_ai1_e1b2_review_qa(p_secret text,p_action text,p_args jsonb)
returns jsonb language sql volatile security invoker set search_path=''
as $$ select private.super_ai1_e1b2_review_qa_impl(p_secret,p_action,p_args); $$;
revoke all on function public.super_ai1_e1b2_review_qa(text,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.super_ai1_e1b2_review_qa(text,text,jsonb) to authenticated;
create function rfqh_secure.super_ai1_e1b2_receipt_qa_impl(p_secret text,p_args jsonb)
returns text language plpgsql volatile security definer set search_path='' set lock_timeout='1500ms' as $$
begin
  if private.super_ai1_e1b2_hash(p_secret) is distinct from '@@RECEIPT@@'
  then raise exception 'DISPOSABLE_WEBHOOK_ONLY' using errcode='42501'; end if;
  return private.super_ai1_e1b2_reconcile_verified(p_args->>'event',p_args->>'event_hash',(p_args->>'provider')::uuid,
    p_args->>'correlation',p_args->>'sender_hash',p_args->>'recipient_hash',p_args->>'subject_hash',(p_args->>'occurred')::timestamptz,p_args->>'kind',p_args->>'recipient');
end;
$$;
revoke all on function rfqh_secure.super_ai1_e1b2_receipt_qa_impl(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function rfqh_secure.super_ai1_e1b2_receipt_qa_impl(text,jsonb) to anon;
create function public.super_ai1_e1b2_receipt_qa(p_secret text,p_args jsonb)
returns text language sql volatile security invoker set search_path=''
as $$ select rfqh_secure.super_ai1_e1b2_receipt_qa_impl(p_secret,p_args); $$;
revoke all on function public.super_ai1_e1b2_receipt_qa(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.super_ai1_e1b2_receipt_qa(text,jsonb) to anon;
notify pgrst,'reload schema';
