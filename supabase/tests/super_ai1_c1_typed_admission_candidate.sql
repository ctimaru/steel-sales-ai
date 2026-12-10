-- B2.C1: DISPOSABLE review/confirmation admission candidate only.
-- No hosted migration, provider authority, or changes to the installed core.
-- This table and the typed bridges exist only in the guarded isolated suite.
create table private.super_ai1_c1_admissions (
  rfq_id uuid primary key references public.buyer_rfq_campaigns(id),
  organization_id uuid not null references public.organizations(id),
  actor_id uuid not null references auth.users(id),
  secret_sha256 text not null check (secret_sha256 ~ '^[0-9a-f]{64}$'),
  granted_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  check (expires_at > granted_at and expires_at <= granted_at + interval '1 hour'),
  check (revoked_at is null or revoked_at >= granted_at)
);
alter table private.super_ai1_c1_admissions enable row level security;
revoke all on private.super_ai1_c1_admissions from public,anon,authenticated,service_role;

create function private.super_ai1_c1_require_admission(p_rfq uuid,p_secret text,p_delivery boolean)
returns void language plpgsql volatile security invoker
set search_path='' set lock_timeout='1500ms' as $$
declare a private.super_ai1_c1_admissions%rowtype;
begin
  perform private.super_ai1_e1b2_session();
  if p_secret is null or p_secret !~ '^[0-9a-f]{64}$' or p_delivery is null then
    raise exception 'C1_ADMISSION' using errcode='42501';
  end if;
  select * into a from private.super_ai1_c1_admissions
    where rfq_id=p_rfq and actor_id=auth.uid() for share nowait;
  if not found or a.revoked_at is not null or a.expires_at<=clock_timestamp()
    or a.secret_sha256 is distinct from private.super_ai1_e1b2_hash(p_secret) then
    raise exception 'C1_ADMISSION' using errcode='42501';
  end if;
  -- Same ordering as the canonical material reader. Revalidate under locks.
  perform 1 from public.buyer_rfq_campaigns c where c.id=p_rfq
    and c.organization_id=a.organization_id and c.owner_user_id=a.actor_id for update nowait;
  if not found or private.super_ai1_e1b2_owner_scope_at(p_rfq,p_delivery)
    is distinct from a.organization_id then
    raise exception 'C1_ADMISSION_SCOPE' using errcode='42501';
  end if;
  perform 1 from public.buyer_rfq_suppliers where rfq_id=p_rfq order by id for update nowait;
  if not found or exists(select 1 from public.buyer_rfq_suppliers s where s.rfq_id=p_rfq
    and not coalesce(s.owner_user_id=a.actor_id and s.organization_id=a.organization_id
      and s.supplier_email_normalized ~ '^[^@[:space:]]+@[^@[:space:]]+[.]example[.]test$',false)) then
    raise exception 'C1_SYNTHETIC_RECIPIENTS' using errcode='42501';
  end if;
  if a.expires_at<=clock_timestamp() then raise exception 'C1_ADMISSION' using errcode='42501'; end if;
end;
$$;
revoke all on function private.super_ai1_c1_require_admission(uuid,text,boolean) from public,anon,authenticated,service_role;

create function private.super_ai1_c1_project_impl(p_secret text,p_rfq uuid)
returns jsonb language plpgsql volatile security definer set search_path='' set lock_timeout='1500ms' as $$
begin
  perform private.super_ai1_c1_require_admission(p_rfq,p_secret,false);
  return private.super_ai1_e1b2_review_projection(p_rfq);
end;
$$;
create function private.super_ai1_c1_prepare_impl(p_secret text,p_rfq uuid,p_material text,p_due timestamptz,p_message text,p_plan jsonb,p_intents jsonb)
returns jsonb language plpgsql volatile security definer set search_path='' set lock_timeout='1500ms' as $$
begin
  perform private.super_ai1_c1_require_admission(p_rfq,p_secret,false);
  return private.super_ai1_e1b2_prepare_bound(p_rfq,p_material,p_due,p_message,p_plan,p_intents);
end;
$$;
create function private.super_ai1_c1_confirm_impl(p_secret text,p_operation uuid,p_revision text)
returns text language plpgsql volatile security definer set search_path='' set lock_timeout='1500ms' as $$
declare r private.super_ai1_e1b2_confirmations%rowtype; sid uuid;
begin
  sid:=private.super_ai1_e1b2_session();
  select * into r from private.super_ai1_e1b2_confirmations
    where operation_id=p_operation and actor_id=auth.uid() and session_id=sid;
  if not found or r.review_sha256 is distinct from p_revision then
    raise exception 'C1_REVIEW' using errcode='42501';
  end if;
  perform private.super_ai1_c1_require_admission(r.rfq_id,p_secret,r.confirmed_at is not null);
  return private.super_ai1_e1b2_confirm(p_operation,p_revision);
end;
$$;
revoke all on function private.super_ai1_c1_project_impl(text,uuid),private.super_ai1_c1_prepare_impl(text,uuid,text,timestamptz,text,jsonb,jsonb),private.super_ai1_c1_confirm_impl(text,uuid,text) from public,anon,authenticated,service_role;
grant execute on function private.super_ai1_c1_project_impl(text,uuid),private.super_ai1_c1_prepare_impl(text,uuid,text,timestamptz,text,jsonb,jsonb),private.super_ai1_c1_confirm_impl(text,uuid,text) to authenticated;

create function public.super_ai1_c1_project(p_secret text,p_rfq uuid)
returns jsonb language sql volatile security invoker set search_path=''
as $$ select private.super_ai1_c1_project_impl(p_secret,p_rfq); $$;
create function public.super_ai1_c1_prepare(p_secret text,p_rfq uuid,p_material text,p_due timestamptz,p_message text,p_plan jsonb,p_intents jsonb)
returns jsonb language sql volatile security invoker set search_path=''
as $$ select private.super_ai1_c1_prepare_impl(p_secret,p_rfq,p_material,p_due,p_message,p_plan,p_intents); $$;
create function public.super_ai1_c1_confirm(p_secret text,p_operation uuid,p_revision text)
returns text language sql volatile security invoker set search_path=''
as $$ select private.super_ai1_c1_confirm_impl(p_secret,p_operation,p_revision); $$;
revoke all on function public.super_ai1_c1_project(text,uuid),public.super_ai1_c1_prepare(text,uuid,text,timestamptz,text,jsonb,jsonb),public.super_ai1_c1_confirm(text,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.super_ai1_c1_project(text,uuid),public.super_ai1_c1_prepare(text,uuid,text,timestamptz,text,jsonb,jsonb),public.super_ai1_c1_confirm(text,uuid,text) to authenticated;
notify pgrst,'reload schema';
