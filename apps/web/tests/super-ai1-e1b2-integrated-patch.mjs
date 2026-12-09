/** Exact-source local SQL rehearsal generator. Never used by runtime/migrations.
 * Fail closed on any source or installed-function-body drift. No network/DB access.
 */
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import assert from "node:assert/strict";
const files=[
 ["tests/super_ai1_e1b2_scoped_eligibility_candidate.sql","c2f6ec6f523213ffa80654fe4bcf0500704f702c"],
 ["migrations/20261118091500_distinta2_supplier_picker.sql","ae3d59f347bb1e0fc612a98cd468501dcdabd5e8"],
 ["migrations/20261006102100_rfqh2_candidate_canonical_dedupe.sql","a7ad139717651b50f583b6faa5e670208798fec7"],
 ["migrations/20261006102000_rfqh2_supplier_selection_identity_resolution.sql","6fc4ee905ff0277f50ebfdaf0e288db9b0b472a3"],
 ["migrations/20261006103754_rfqh3_governed_dispatch_engine.sql","97b3226e96c1faf38ec34f97a62efd1d3c7f8754"],
];
function pinned([name,sha]){
 const bytes=readFileSync(new URL("../../../supabase/"+name,import.meta.url));
 assert.equal(createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex"),sha,"Source blob drift: "+name);
 return bytes.toString("utf8");
}
function once(s,a,b){
 assert.equal(s.split(a).length,2,"Missing unique canonical anchor: "+a.slice(0,90));
 return s.replace(a,b);
}
function extract(s,name){
 const start=s.indexOf("create or replace function "+name+"("),end=s.indexOf("$$;",start);
 assert.ok(start>=0&&end>start,"Missing function: "+name);return s.slice(start,end+3);
}
const specs=[
 ["private.distinta2_supplier_picker_impl","uuid"],
 ["private.rfqh2_supplier_candidates_impl","uuid,text,integer"],
 ["private.rfqh2_add_supplier_impl","uuid,text,text,text,uuid,uuid,uuid,uuid,uuid"],
 ["private.rfqh3_launch_campaign_impl","uuid,timestamptz,text,jsonb"],
];
const owner=String.raw`
create function private.super_ai1_e1b2_owner_scope(p_rfq_id uuid)
returns uuid language plpgsql stable security invoker set search_path=''
as $$
declare v_user uuid := (select auth.uid()); v_org uuid;
begin
  if v_user is null or coalesce((select auth.jwt()->>'is_anonymous'),'false') <> 'false' then return null; end if;
  select r.organization_id into v_org
  from public.buyer_rfq_campaigns r
  join public.organizations o on o.id=r.organization_id
  join public.organization_memberships m on m.organization_id=r.organization_id
  where r.id=p_rfq_id and r.owner_user_id=v_user and r.status in ('draft','ready')
    and r.marketplace_request_id is null
    and m.user_id=v_user and m.status='active' and m.role in ('admin','member')
    and o.onboarding_status='completed'
    and not private.office_write_denied(r.organization_id,'purchasing');
  if not found or v_org is null then return null; end if;
  if (public.lr5_account_lifecycle_state()->>'access_suspended') is distinct from 'false'
     or (public.lr5_current_legal_acceptance_state()->>'accepted') is distinct from 'true'
  then return null; end if;
  return v_org;
end;
$$;
revoke all on function private.super_ai1_e1b2_owner_scope(uuid) from public,anon,authenticated,service_role;
`;
const scopeFlag="  v_scoped_allowed := not coalesce(v_network_allowed,false)\n    and private.super_ai1_e1b2_owner_scope(p_rfq_id) is not null\n    and private.netpro1b_allowed_for(v_rfq.organization_id,'producers','IT');";
const networkRow=(a)=>"("+a+".supplier_network_company_id is not null or "+a+".supplier_network_contact_id is not null or "+a+".identity_source in ('network_company','network_contact') or "+a+".identity_key like 'network_company:%')";
function validRow(a,rfq){
 return [a+".supplier_network_company_id is not null",a+".supplier_network_contact_id is not null",a+".supplier_email_normalized is not null",
 a+".supplier_organization_id is null",a+".supplier_company_id is null",a+".supplier_contact_id is null",a+".delivery_channel='email'",
 a+".identity_source='network_contact'",a+".identity_key='network_company:'||"+a+".supplier_network_company_id::text",
 "private.super_ai1_e1b2_producer_eligible("+rfq+","+a+".supplier_network_company_id,"+a+".supplier_network_contact_id,"+a+".supplier_email_normalized)"].join(" and ");
}
function readPatch(s,kind){
 s=once(s,"  v_network_allowed boolean := false;","  v_network_allowed boolean := false;\n  v_scoped_allowed boolean := false;");
 const anchor=kind==="picker"?"  v_network_allowed := private.pa1_3_network_access_allowed_for(v_rfq.organization_id);":"  v_network_allowed :=\n    private.pa1_3_network_access_allowed_for(v_rfq.organization_id);";
 s=once(s,anchor,anchor+"\n"+scopeFlag);
 s=once(s,"    where v_network_allowed\n      and nc.publication_status='published'","    where (v_network_allowed or (v_scoped_allowed and best.network_contact_id is not null and best.email is not null\n      and private.super_ai1_e1b2_producer_eligible(p_rfq_id,nc.id,best.network_contact_id,best.email)))\n      and nc.publication_status='published'");
 s=once(s,"      and s.rfq_id<>p_rfq_id\n","      and s.rfq_id<>p_rfq_id\n      and (v_network_allowed or not "+networkRow("s")+"\n        or (v_scoped_allowed and "+validRow("s","p_rfq_id")+"))\n");
 assert.equal(s.split("'network_enabled',v_network_allowed,").length,kind==="picker"?2:3);
 return s.replaceAll("'network_enabled',v_network_allowed,","'network_enabled',(v_network_allowed or v_scoped_allowed),\n    'legacy_full_network',v_network_allowed,\n    'network_scoped',v_scoped_allowed,");
}
const scopedAdd=String.raw`
  -- Explicit reviewed company/contact/email only; never caller fallback.
  v_scoped_network := not coalesce(private.pa1_3_network_access_allowed_for(v_rfq.organization_id),false)
    and (v_network_company_id is not null or v_network_contact_id is not null or v_source in ('network_company','network_contact'));
  if v_scoped_network then
    if v_source not in ('network_company','network_contact','recent')
      or v_private_company_id is not null or v_private_contact_id is not null
      or v_supplier_org_id is not null or v_network_company_id is null
      or v_network_contact_id is null or v_email is null
      or not private.super_ai1_e1b2_producer_eligible(p_rfq_id,v_network_company_id,v_network_contact_id,v_email)
    then raise exception 'Scoped Network recipient is no longer eligible' using errcode='42501'; end if;
    select coalesce(nullif(btrim(c.trading_name),''),c.legal_name) into v_name from public.network_companies c where c.id=v_network_company_id;
    v_source:='network_contact'; v_resolution:='network_identity';
  else
`;
function addPatch(s){
 s=once(s,"  v_network_match uuid;","  v_network_match uuid;\n  v_scoped_network boolean := false;");
 s=once(s,"    and r.owner_user_id=v_user_id;\n\n  if not found then","    and r.owner_user_id=v_user_id\n  for update;\n\n  if not found then");
 s=once(s,"  -- Resolve exact private contact first",scopedAdd+"  -- Resolve exact private contact first");
 return once(s,"  -- Direct registered organization selection is reserved","  end if; -- original private/legacy resolution\n\n  -- Direct registered organization selection is reserved");
}
function launchPatch(s){
 return once(s,"  select count(*)::integer into v_supplier_count",
 "  -- Revalidate stored contact/address before any queue or campaign write.\n  if not coalesce(private.pa1_3_network_access_allowed_for(v_rfq.organization_id),false)\n    and exists(select 1 from public.buyer_rfq_suppliers s where s.rfq_id=p_rfq_id and "+networkRow("s")+"\n      and not coalesce(("+validRow("s","p_rfq_id")+"),false))\n  then raise exception 'Scoped Network recipient is no longer eligible' using errcode='42501'; end if;\n\n  select count(*)::integer into v_supplier_count");
}
function directGuard(){
 return "create function private.super_ai1_e1b2_guard_supplier_insert()\nreturns trigger language plpgsql security invoker set search_path=''\nas $$\ndeclare v_org uuid;\nbegin\n  if (select auth.uid()) is null then return new; end if;\n  if "+networkRow("new")+" then\n    select r.organization_id into v_org from public.buyer_rfq_campaigns r where r.id=new.rfq_id and r.owner_user_id=(select auth.uid()) and new.owner_user_id=(select auth.uid());\n    if not found then raise exception 'Scoped Network recipient is no longer eligible' using errcode='42501'; end if;\n    if not coalesce(private.pa1_3_network_access_allowed_for(v_org),false) then\n      if not has_function_privilege(current_user,'private.super_ai1_e1b2_producer_eligible(uuid,uuid,uuid,text)','EXECUTE') then raise exception 'Use canonical supplier selection' using errcode='42501'; end if;\n      if not coalesce((new.status='draft' and new.supplier_email=new.supplier_email_normalized and "+validRow("new","new.rfq_id")+"),false) then raise exception 'Scoped Network recipient is no longer eligible' using errcode='42501'; end if;\n    end if;\n  end if;\n  return new;\nend;\n$$;\nrevoke all on function private.super_ai1_e1b2_guard_supplier_insert() from public,anon,authenticated,service_role;\ncreate trigger super_ai1_e1b2_scoped_supplier_insert_guard before insert on public.buyer_rfq_suppliers for each row execute function private.super_ai1_e1b2_guard_supplier_insert();\n";
}
export function generateIntegratedCandidate(){
 const [raw,...sources]=files.map(pinned);
 const originals=specs.map(([name],i)=>extract(sources[i],name));
 // Require identical installed source bodies and ACLs before any DDL. Keep
 // only a compact digest literal, computed over exact UTF-8 repository bytes.
 let gate="DO $source_gate$\nbegin\n";
 for(const [i,[name,args]] of specs.entries()){
   const sig=name+"("+args+")",parts=originals[i].split("$$");
   assert.equal(parts.length,3);
   const digest=createHash("md5").update(parts[1]).digest("hex");
   gate+="  if (select md5(prosrc) from pg_catalog.pg_proc where oid=to_regprocedure('"+sig+"')) is distinct from '"+digest+"' then raise exception 'E1B2 canonical source drift: "+name+"' using errcode='55000'; end if;\n";
   gate+="  if not has_function_privilege('authenticated','"+sig+"','EXECUTE') or has_function_privilege('anon','"+sig+"','EXECUTE') then raise exception 'E1B2 canonical ACL drift' using errcode='55000'; end if;\n";
 }
 gate+="end;\n$source_gate$;\n";
 let core=once(raw,"  v_user uuid := (select auth.uid());\n","");
 const start=core.indexOf("  if v_user is null"),stop=core.indexOf("  -- First release slice:");
 assert.ok(start>=0&&stop>start);
 core=core.slice(0,start)+"  if p_rfq_id is null or p_company_id is null or (p_expected_contact_id is null) <> (p_expected_email is null) then return false; end if;\n  v_org:=private.super_ai1_e1b2_owner_scope(p_rfq_id);\n  if v_org is null then return false; end if;\n\n"+core.slice(stop);
 // First scope is email-only: do not introduce platform identity ambiguity.
 core=once(core,"where l.network_company_id=c.id and l.organization_id=v_org and l.link_status='active'","where l.network_company_id=c.id and l.link_status='active'");
 return [gate,owner,core,readPatch(originals[0],"picker"),readPatch(originals[1],"search"),addPatch(originals[2]),launchPatch(originals[3]),directGuard()].join("\n");
}
