/** E.1.B.2.C.3: source-bound reader optimization. Disposable QA only.
 * No new reader/grant, no relaxed entitlement, no changes to write or delivery.
 */
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {generateSecurityCandidate} from "./super-ai1-e1b2-delivery-patch.mjs";
const once=(s,a,b)=>{assert.equal(s.split(a).length,2,"Unexpected exact reader anchor: "+a.slice(0,90));return s.replace(a,()=>b);};
const extract=(s,n)=>{const i=s.indexOf("create or replace function "+n+"("),j=s.indexOf("$$;",i);assert.ok(i>=0&&j>i);return s.slice(i,j+3);};
const digest=s=>{const a=s.split("$$");assert.equal(a.length,3);return createHash("md5").update(a[1]).digest("hex");};
const signatures=[
 ["private.distinta2_supplier_picker_impl","uuid"],
 ["private.rfqh2_supplier_candidates_impl","uuid,text,integer"]
];
// Compute the identical owner scope once per read, and one entitlement
// decision per distinct published country. Keep per-row role, linkage,
// canonical contact, review and suppression. All write/delivery guards remain.
const narrow="private.super_ai1_e1b2_selective_candidates_core";
function optimize(s,grouped){
 s=once(s,"  v_scoped_allowed boolean := false;","  v_scoped_allowed boolean := false;\n  v_scoped_countries text[] := '{}'::text[];");
 const scope="    and private.netpro1b_allowed_for(v_rfq.organization_id,'producers','IT');";
 s=once(s,scope,scope+"\n"+[
 "  if v_scoped_allowed then",
 "    select coalesce(array_agg(c.country_code::text),'{}'::text[]) into v_scoped_countries",
 "    from (select distinct country_code from public.network_companies",
 "      where publication_status='published' and archived_at is null and country_code is not null) c",
 "    where private.netpro1b_europe_country(c.country_code)",
 "      and coalesce(private.netpro1b_allowed_for(v_rfq.organization_id,'producers',c.country_code),false);",
 "  end if;"
 ].join("\n"));
 const prior="    where (v_network_allowed or (v_scoped_allowed and best.network_contact_id is not null and best.email is not null\n      and private.super_ai1_e1b2_producer_eligible(p_rfq_id,nc.id,best.network_contact_id,best.email)))\n      and nc.publication_status='published'\n      and nc.archived_at is null";
 const next=[
 "    where (v_network_allowed or (",
 "      v_scoped_allowed and nc.country_code::text=any(v_scoped_countries)",
 "      and best.network_contact_id is not null and best.email is not null",
 "      and exists (select 1 from public.network_company_role_assignments a",
 "        join public.network_company_roles r on r.id=a.role_id",
 "        where a.company_id=nc.id and r.status='active'",
 "          and r.canonical_key=private.netpro1b_module_role('producers'))",
 "      and not exists (select 1 from public.organization_network_company_links l",
 "        where l.network_company_id=nc.id and l.link_status='active')",
 "      and exists (select 1 from public.network_contacts c",
 "        where c.id=best.network_contact_id and c.company_id=nc.id",
 "          and c.privacy_classification='company_channel'",
 "          and c.verification_status='verified'",
 "          and c.privacy_reviewed_at is not null and c.privacy_reviewed_by is not null)",
 "      and best.email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'",
 "      and not exists (select 1 from public.buyer_rfq_email_suppressions s where s.email_normalized=best.email)",
 "    ))",
 "      and nc.publication_status='published'",
 "      and nc.archived_at is null"
 ].join("\n");
 s=once(s,prior,next);
 if(!grouped){
   // Select strategy by a bounded sample of name/domain/VAT matches. This
   // is ONLY a planner hint, never a filter: narrow retains full canonical
   // contact-only, exact UUID and private/legacy matching semantics.
   const anchor="  if v_scoped_allowed then\n    select coalesce(array_agg(c.country_code::text)";
   s=once(s,anchor,[
     "  if v_scoped_allowed and v_query is not null and (select count(*) from (",
     "    select 1 from public.network_companies n where n.publication_status='published' and n.archived_at is null",
     "      and (n.legal_name ilike '%'||v_query||'%' or coalesce(n.trading_name,'') ilike '%'||v_query||'%'",
     "        or coalesce(n.vat_id,'') ilike '%'||v_query||'%' or coalesce(n.website_domain,'') ilike '%'||lower(v_query)||'%')",
     "    limit 65) hints)<=64 then",
     "    return "+narrow+"(p_rfq_id,p_query,p_limit);",
     "  end if;",
     anchor
   ].join("\n"));
 }
 if(grouped){
   // network_base is consumed ONLY by saved and recommended. Exclude rows
   // neither group can display before evaluating expensive contacts.
   s=once(s,"      and nc.archived_at is null\n  ),\n  saved as (",[
     "      and nc.archived_at is null",
     "      and (exists(select 1 from public.network_saved_companies ns",
     "        where ns.network_company_id=nc.id and ns.organization_id=v_rfq.organization_id and ns.user_id=v_user_id)",
     "        or exists(select 1 from public.network_company_products np",
     "          join family_ids fi on fi.id=np.product_family_id where np.company_id=nc.id))",
     "  ),",
     "  saved as ("
   ].join("\n"));
 }
 return s;
}
export function generatePerformanceSwitch(target){
 assert.ok(target==="optimized"||target==="baseline");
 const base=generateSecurityCandidate();
 const before=signatures.map(([n])=>extract(base,n));
 const after=before.map((s,i)=>optimize(s,i===0));
 const from=target==="optimized"?before:after,to=target==="optimized"?after:before;
 let gate="DO $perf_gate$ BEGIN\n";
 signatures.forEach(([n,a],i)=>{
   const sig=n+"("+a+")";
   gate+="if (select md5(prosrc) from pg_catalog.pg_proc where oid=to_regprocedure('"+sig+"')) is distinct from '"+digest(from[i])+"' or not has_function_privilege('authenticated','"+sig+"','EXECUTE') or has_function_privilege('anon','"+sig+"','EXECUTE') then raise exception 'E1B2_PERF_SOURCE_ACL_DRIFT' using errcode='55000'; end if;\n";
 });
 const privateCopy=once(before[1],"create or replace function "+signatures[1][0]+"(","create or replace function "+narrow+"(");
 // The baseline reader clone is unexposed and retains its exact owner check.
 // Drop when restoring baseline; recreate only for the optimized candidate.
 const extra=target==="optimized"?[privateCopy,"revoke all on function "+narrow+"(uuid,text,integer) from public,anon,authenticated,service_role;"]:[];
 const cleanup=target==="baseline"?["drop function "+narrow+"(uuid,text,integer);"]:[];
 return [gate+"END; $perf_gate$;",...extra,...to,...cleanup].join("\n");
}
