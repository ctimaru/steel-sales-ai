/** E.1.B.2.C.3: disposable-only trusted execution boundary.
 * Reuse canonical RFQH3 writers without widening their existing authority.
 * The private copies are not new endpoints. No hosted install or transport.
 */
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {generateDurableCandidate} from "./super-ai1-e1b2-durable-claim-patch.mjs";
const once=(s,a,b)=>{assert.equal(s.split(a).length,2,"Unexpected exact source anchor: "+a.slice(0,90));return s.replace(a,()=>b);};
const extract=(s,n)=>{const i=s.lastIndexOf("create or replace function "+n+"("),j=s.indexOf("$$;",i);assert.ok(i>=0&&j>i,"Missing source "+n);return s.slice(i,j+3);};
const digest=s=>{const a=s.split("$$");assert.equal(a.length,3);return createHash("md5").update(a[1]).digest("hex");};
const pinned=(path,sha)=>{const b=readFileSync(new URL(path,import.meta.url));assert.equal(createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex"),sha);return b.toString("utf8");};
const rename=(source,oldName,newName)=>once(source,"create or replace function "+oldName+"(","create function "+newName+"(");
const launch="private.rfqh3_launch_campaign_impl",mark="private.rfqh3_mark_dispatch_result_impl";
const trustedLaunch="private.super_ai1_e1b2_launch_confirmed_core",trustedMark="private.super_ai1_e1b2_mark_confirmed_core";
const requires="private.super_ai1_e1b2_requires_trusted_rfq";
const gateSql=String.raw`
create function private.super_ai1_e1b2_requires_trusted_rfq(p_rfq uuid)
returns boolean language sql stable security invoker set search_path=''
as $$
  select exists(select 1 from private.super_ai1_e1b2_confirmations c
    where c.rfq_id=p_rfq and c.confirmed_at is not null)
    or exists(select 1 from public.buyer_rfq_campaigns r
      join public.buyer_rfq_suppliers s on s.rfq_id=r.id
      where r.id=p_rfq and not coalesce(private.pa1_3_network_access_allowed_for(r.organization_id),false)
        and (s.supplier_network_company_id is not null or s.supplier_network_contact_id is not null
          or s.identity_source in ('network_company','network_contact') or s.identity_key like 'network_company:%'))
$$;
revoke all on function private.super_ai1_e1b2_requires_trusted_rfq(uuid) from public,anon,authenticated,service_role;

-- A caller of the former legacy read-only preflight cannot treat a trusted
-- campaign as an old send. The private core remains usable only by trusted
-- confirmation/claim routines under the existing private definer.
create function private.super_ai1_e1b2_legacy_preflight(p_dispatch_id uuid,p_recipient_email text,p_idempotency_key text,p_kind text)
returns boolean language plpgsql stable security definer set search_path=''
as $$
declare r uuid;
begin
  select d.rfq_id into r from public.buyer_rfq_dispatches d
    where d.id=p_dispatch_id and d.owner_user_id=auth.uid();
  if not found or private.super_ai1_e1b2_requires_trusted_rfq(r) then return false; end if;
  return private.super_ai1_e1b2_delivery_preflight_impl(p_dispatch_id,p_recipient_email,p_idempotency_key,p_kind);
end;
$$;
revoke all on function private.super_ai1_e1b2_legacy_preflight(uuid,text,text,text) from public,anon,authenticated,service_role;
grant execute on function private.super_ai1_e1b2_legacy_preflight(uuid,text,text,text) to authenticated;
revoke all on function private.super_ai1_e1b2_delivery_preflight_impl(uuid,text,text,text) from public,anon,authenticated,service_role;
create or replace function public.rfqh3_delivery_preflight(p_dispatch_id uuid,p_recipient_email text,p_idempotency_key text,p_kind text)
returns boolean language sql stable security invoker set search_path=''
as $$ select private.super_ai1_e1b2_legacy_preflight(p_dispatch_id,p_recipient_email,p_idempotency_key,p_kind); $$;
`;
const denial=(rfq)=>"  if "+requires+"("+rfq+") then raise exception 'E1B2_TRUSTED_EXECUTION_REQUIRED' using errcode='42501'; end if;";
export function generateExecutionBoundaryCandidate(){
 const durable=generateDurableCandidate();
 const core=pinned("../../../supabase/tests/super_ai1_e1b2_trusted_confirmation_candidate.sql","4cd8094943ded001913fdd44f09700439b4d0f4b");
 const message=pinned("../../../supabase/migrations/20261006111155_rfqh3_reminder_message_ledger.sql","1a94db6a20ba945a3ff5bd98ce97a4d0047d091d");
 const launchSource=extract(durable,launch),markSource=extract(message,mark);
 const specs=[
   [launch,"uuid,timestamptz,text,jsonb",launchSource,"  select count(*)::integer into v_supplier_count","p_rfq_id"],
   ["private.rfqh3_prepare_retry_impl","uuid,text,text",extract(durable,"private.rfqh3_prepare_retry_impl"),"  if v_dispatch.status<>'failed' then raise exception 'Only failed dispatches can be retried'; end if;","v_dispatch.rfq_id"],
   ["private.rfqh3_prepare_reminder_impl","uuid,text",extract(durable,"private.rfqh3_prepare_reminder_impl"),"  select * into v_supplier","v_dispatch.rfq_id"],
   [mark,"uuid,boolean,text,text",markSource,"  v_sequence := v_dispatch.attempt_count + 1;","v_dispatch.rfq_id"],
   ["private.rfqh3_mark_reminder_result_impl","uuid,text,boolean,text,text",extract(message,"private.rfqh3_mark_reminder_result_impl"),"  select * into v_message","v_dispatch.rfq_id"]
 ];
 let gate="DO $trusted_boundary$ BEGIN\n";
 const replacements=[];
 for(const [name,args,source,anchor,rfq] of specs){
   const signature=name+"("+args+")";
   gate+="if (select md5(prosrc) from pg_catalog.pg_proc where oid=to_regprocedure('"+signature+"')) is distinct from '"+digest(source)+"' or not has_function_privilege('authenticated','"+signature+"','EXECUTE') or has_function_privilege('anon','"+signature+"','EXECUTE') then raise exception 'E1B2_BOUNDARY_SOURCE_ACL_DRIFT' using errcode='55000'; end if;\n";
   replacements.push(once(source,anchor,denial(rfq)+"\n"+anchor));
 }
 const trustedCore=once(once(core,"perform private.rfqh3_launch_campaign_impl(r.rfq_id,r.due_at,r.buyer_message,queued);","perform "+trustedLaunch+"(r.rfq_id,r.due_at,r.buyer_message,queued);"),"perform private.rfqh3_mark_dispatch_result_impl(p_dispatch,true,p_provider::text,null);","perform "+trustedMark+"(p_dispatch,true,p_provider::text,null);");
 return [durable,gate+"END; $trusted_boundary$;",
   rename(launchSource,launch,trustedLaunch),rename(markSource,mark,trustedMark),
   "revoke all on function "+trustedLaunch+"(uuid,timestamptz,text,jsonb), "+trustedMark+"(uuid,boolean,text,text) from public,anon,authenticated,service_role;",
   trustedCore,gateSql,...replacements,"notify pgrst,'reload schema';"].join("\n");
}
