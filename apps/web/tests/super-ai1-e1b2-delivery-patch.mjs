/** Local rehearsal only: reuse the accepted scoped decision, distinguish
 * draft authority from delivery authority, guard all three email attempts.
 * No database connection, secrets, provider, or operational migration.
 */
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import assert from "node:assert/strict";
import {generateIntegratedCandidate} from "./super-ai1-e1b2-integrated-patch.mjs";
const once=(s,a,b)=>{assert.equal(s.split(a).length,2,"Unexpected exact source anchor: "+a.slice(0,90));// A replacement string interprets $ as one dollar. SQL delimiters must survive verbatim.
  return s.replace(a,()=>b);};
function original(file,sha,name){
 const b=readFileSync(new URL("../../../supabase/migrations/"+file,import.meta.url));
 assert.equal(createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex"),sha);
 const s=b.toString("utf8"),i=s.indexOf("create or replace function "+name+"("),j=s.indexOf("$$;",i);
 assert.ok(i>=0&&j>i);return s.slice(i,j+3);
}
const policy=String.raw`
-- No exposed helper grants: the existing security-definer procedures invoke
-- this private decision with the genuine caller's auth.uid().
create function private.super_ai1_e1b2_delivery_allowed(p_dispatch_id uuid,p_email text default null)
returns boolean language plpgsql stable security invoker set search_path=''
as $$
declare d public.buyer_rfq_dispatches%rowtype; s public.buyer_rfq_suppliers%rowtype; v_org uuid;
begin
  select * into d from public.buyer_rfq_dispatches where id=p_dispatch_id and owner_user_id=(select auth.uid());
  if not found then return false; end if;
  v_org:=private.super_ai1_e1b2_owner_scope_at(d.rfq_id,true);
  if v_org is null or d.organization_id is distinct from v_org then return false; end if;
  select * into s from public.buyer_rfq_suppliers where id=d.supplier_id and rfq_id=d.rfq_id and owner_user_id=d.owner_user_id;
  if not found or s.supplier_email_normalized is null or s.supplier_email_normalized !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
    or (p_email is not null and s.supplier_email_normalized is distinct from p_email)
    or exists(select 1 from public.buyer_rfq_email_suppressions x where x.email_normalized=s.supplier_email_normalized)
  then return false; end if;
  if not coalesce(private.pa1_3_network_access_allowed_for(v_org),false)
    and (s.supplier_network_company_id is not null or s.supplier_network_contact_id is not null
      or s.identity_source in ('network_company','network_contact') or s.identity_key like 'network_company:%')
  then
    return coalesce(s.supplier_network_company_id is not null and s.supplier_network_contact_id is not null
      and s.supplier_organization_id is null and s.supplier_company_id is null and s.supplier_contact_id is null
      and s.delivery_channel='email' and s.identity_source='network_contact'
      and s.identity_key='network_company:'||s.supplier_network_company_id::text
      and private.super_ai1_e1b2_producer_eligible_at(d.rfq_id,s.supplier_network_company_id,s.supplier_network_contact_id,s.supplier_email_normalized,true),false);
  end if;
  return true;
end;
$$;
revoke all on function private.super_ai1_e1b2_delivery_allowed(uuid,text) from public,anon,authenticated,service_role;

-- Read-only last-mile decision. No provider credentials or send authority.
create function private.super_ai1_e1b2_delivery_preflight_impl(p_dispatch_id uuid,p_recipient_email text,p_idempotency_key text,p_kind text)
returns boolean language plpgsql stable security definer set search_path=''
as $$
begin
  if p_recipient_email is null or p_idempotency_key is null or p_kind is null
     or not private.super_ai1_e1b2_delivery_allowed(p_dispatch_id,p_recipient_email) then return false; end if;
  if p_kind='invite' then
    return exists(select 1 from public.buyer_rfq_dispatches d join public.buyer_rfq_suppliers s on s.id=d.supplier_id and s.rfq_id=d.rfq_id
      where d.id=p_dispatch_id and d.owner_user_id=(select auth.uid()) and d.status='queued'
        and d.idempotency_key=p_idempotency_key and s.status='queued');
  elsif p_kind='reminder' then
    return exists(select 1 from public.buyer_rfq_dispatches d
      join public.buyer_rfq_suppliers s on s.id=d.supplier_id and s.rfq_id=d.rfq_id
      join public.buyer_rfq_dispatch_messages m on m.dispatch_id=d.id and m.rfq_id=d.rfq_id and m.supplier_id=d.supplier_id and m.owner_user_id=d.owner_user_id
      where d.id=p_dispatch_id and d.owner_user_id=(select auth.uid())
        and d.status in ('sent','delivered','opened','delivery_delayed') and s.status in ('sent','delivered','opened')
        and d.reminder_count<2 and m.message_kind='reminder' and m.status='queued'
        and m.sequence=d.reminder_count+1 and m.idempotency_key=p_idempotency_key);
  end if;
  return false;
end;
$$;
revoke all on function private.super_ai1_e1b2_delivery_preflight_impl(uuid,text,text,text) from public,anon,authenticated,service_role;
grant execute on function private.super_ai1_e1b2_delivery_preflight_impl(uuid,text,text,text) to authenticated;
create function public.rfqh3_delivery_preflight(p_dispatch_id uuid,p_recipient_email text,p_idempotency_key text,p_kind text)
returns boolean language sql stable security invoker set search_path=''
as $$ select private.super_ai1_e1b2_delivery_preflight_impl(p_dispatch_id,p_recipient_email,p_idempotency_key,p_kind); $$;
revoke all on function public.rfqh3_delivery_preflight(uuid,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.rfqh3_delivery_preflight(uuid,text,text,text) to authenticated;
`;
export function generateSecurityCandidate(){
 let s=generateIntegratedCandidate();
 // The pinned RFQ handoff searches the exact UUID through the same scoped reader.
 s=once(s,"        or nc.legal_name ilike '%'||v_query||'%'","        or nc.id::text=lower(v_query)\n        or nc.legal_name ilike '%'||v_query||'%'");
 s=once(s,"create function private.super_ai1_e1b2_owner_scope(p_rfq_id uuid)","create function private.super_ai1_e1b2_owner_scope_at(p_rfq_id uuid,p_delivery boolean)");
 s=once(s,"  where r.id=p_rfq_id and r.owner_user_id=v_user and r.status in ('draft','ready')\n    and r.marketplace_request_id is null","  where r.id=p_rfq_id and r.owner_user_id=v_user\n    and ((p_delivery is false and r.status in ('draft','ready') and r.marketplace_request_id is null)\n      or (p_delivery is true and r.status in ('launched','collecting') and (r.due_at is null or r.due_at>now())))");
 const oldAcl="revoke all on function private.super_ai1_e1b2_owner_scope(uuid) from public,anon,authenticated,service_role;";
 s=once(s,oldAcl,"revoke all on function private.super_ai1_e1b2_owner_scope_at(uuid,boolean) from public,anon,authenticated,service_role;\n"+
 "create function private.super_ai1_e1b2_owner_scope(p_rfq_id uuid) returns uuid language sql stable security invoker set search_path='' as $$ select private.super_ai1_e1b2_owner_scope_at(p_rfq_id,false); $$;\n"+oldAcl);
 s=once(s,"create function private.super_ai1_e1b2_producer_eligible(\n  p_rfq_id uuid, p_company_id uuid,\n  p_expected_contact_id uuid default null, p_expected_email text default null\n)","create function private.super_ai1_e1b2_producer_eligible_at(\n  p_rfq_id uuid, p_company_id uuid, p_expected_contact_id uuid, p_expected_email text,p_delivery boolean\n)");
 s=once(s,"  v_org:=private.super_ai1_e1b2_owner_scope(p_rfq_id);\n  if v_org is null then return false; end if;","  v_org:=private.super_ai1_e1b2_owner_scope_at(p_rfq_id,p_delivery);\n  if v_org is null or exists(select 1 from public.buyer_rfq_campaigns r where r.id=p_rfq_id and r.marketplace_request_id is not null) then return false; end if;");
 const coreAcl="revoke all on function private.super_ai1_e1b2_producer_eligible(uuid,uuid,uuid,text)\n  from public,anon,authenticated,service_role;";
 s=once(s,coreAcl,"revoke all on function private.super_ai1_e1b2_producer_eligible_at(uuid,uuid,uuid,text,boolean) from public,anon,authenticated,service_role;\n"+
 "create function private.super_ai1_e1b2_producer_eligible(p_rfq_id uuid,p_company_id uuid,p_expected_contact_id uuid default null,p_expected_email text default null) returns boolean language sql stable security invoker set search_path='' as $$ select private.super_ai1_e1b2_producer_eligible_at(p_rfq_id,p_company_id,p_expected_contact_id,p_expected_email,false); $$;\n"+coreAcl);
 const specs=[
  ["20261006103754_rfqh3_governed_dispatch_engine.sql","97b3226e96c1faf38ec34f97a62efd1d3c7f8754","private.rfqh3_prepare_retry_impl","uuid,text,text","  if v_dispatch.status<>'failed' then raise exception 'Only failed dispatches can be retried'; end if;"],
  ["20261006111155_rfqh3_reminder_message_ledger.sql","1a94db6a20ba945a3ff5bd98ce97a4d0047d091d","private.rfqh3_prepare_reminder_impl","uuid,text","  if v_campaign.status not in ('launched','collecting') then\n    raise exception 'RFQ is not open for reminders';\n  end if;"]
 ];
 let gate="DO $delivery_gate$\nbegin\n",patches=[];
 for(const [file,sha,name,args,anchor] of specs){
   const old=original(file,sha,name),parts=old.split("$$");assert.equal(parts.length,3);
   const sig=name+"("+args+")",digest=createHash("md5").update(parts[1]).digest("hex");
   gate+="if (select md5(prosrc) from pg_catalog.pg_proc where oid=to_regprocedure('"+sig+"')) is distinct from '"+digest+"' or not has_function_privilege('authenticated','"+sig+"','EXECUTE') or has_function_privilege('anon','"+sig+"','EXECUTE') then raise exception 'E1B2 delivery source/ACL drift: "+name+"' using errcode='55000'; end if;\n";
   patches.push(once(old,anchor,anchor+"\n  if not private.super_ai1_e1b2_delivery_allowed(p_dispatch_id) then raise exception 'RFQ recipient no longer eligible for delivery' using errcode='42501'; end if;"));
 }
 const candidate=[gate+"end;\n$delivery_gate$;\n",s,policy,...patches,"notify pgrst,'reload schema';"].join("\n");
 // Regress the actual generated wrapper delimiters (not merely function names).
 for(const body of ["select private.super_ai1_e1b2_owner_scope_at(p_rfq_id,false);","select private.super_ai1_e1b2_producer_eligible_at(p_rfq_id,p_company_id,p_expected_contact_id,p_expected_email,false);"]){
   assert.ok(candidate.includes("as $$ "+body+" $$;"),"Generated SQL dollar delimiters corrupted");
 }
 return candidate;
}
