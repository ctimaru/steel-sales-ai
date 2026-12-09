/** C.4 source-pinned disposable candidate; no operational migration. */
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {generateExecutionBoundaryCandidate} from "./super-ai1-e1b2-execution-boundary-patch.mjs";
import {generatePerformanceSwitch} from "./super-ai1-e1b2-performance-patch.mjs";
const once=(s,a,b)=>{assert.equal(s.split(a).length,2,"Unexpected exact source anchor "+a.slice(0,90));return s.replace(a,()=>b);};
export function generateBoundReviewCandidate(){
 const source=readFileSync(new URL("../../../supabase/migrations/20261006111155_rfqh3_reminder_message_ledger.sql",import.meta.url));
 assert.equal(createHash("sha1").update("blob "+source.length+"\0").update(source).digest("hex"),"1a94db6a20ba945a3ff5bd98ce97a4d0047d091d");
 const s=source.toString("utf8"),i=s.indexOf("create or replace function private.rfqh3_mark_dispatch_result_impl("),j=s.indexOf("$$;",i);
 assert.ok(i>=0&&j>i);
 let mark=s.slice(i,j+3);
 mark=once(mark,"create or replace function private.rfqh3_mark_dispatch_result_impl(\n  p_dispatch_id uuid,\n  p_success boolean,\n  p_provider_message_id text default null,\n  p_error text default null\n)","create function private.super_ai1_e1b2_mark_verified_core(p_dispatch_id uuid,p_owner_user_id uuid,p_provider_message_id text)");
 mark=once(mark,"v_user_id uuid := (select auth.uid());","v_user_id uuid := p_owner_user_id;");
 mark=once(mark,"'Authenticated user required'","'Stored owner required'");
 mark=once(mark,"  if p_success then\n","");
 const failStart=mark.indexOf("  else\n    insert into public.buyer_rfq_dispatch_messages("),ret=mark.indexOf("  return jsonb_build_object(",failStart);
 assert.ok(failStart>0&&ret>failStart);
 mark=mark.slice(0,failStart)+mark.slice(ret);
 mark=once(mark,"'status',case when p_success then 'sent' else 'failed' end","'status','sent'");
 mark=once(mark,"        'attempt',v_sequence\n      ),\n      v_user_id","        'attempt',v_sequence,'source','verified_provider_receipt'\n      ),\n      null");
 // Caller already owns the locked claim/dispatch and checks exact identity,
 // state and one attempt. Recheck the critical ledger state in the core.
 mark=once(mark,"  v_sequence := v_dispatch.attempt_count + 1;","  if v_dispatch.status<>'queued' or v_dispatch.attempt_count<>0 or v_dispatch.provider_message_id is not null then raise exception 'E1B2_VERIFIED_STATE' using errcode='55000'; end if;\n  v_sequence := v_dispatch.attempt_count + 1;");
 const core=readFileSync(new URL("../../../supabase/tests/super_ai1_e1b2_bound_review_candidate.sql",import.meta.url),"utf8");
 const legacySource=readFileSync(new URL("../../../supabase/migrations/20261204100919_rfqh6_assisted_delivery.sql",import.meta.url));
 assert.equal(createHash("sha1").update("blob "+legacySource.length+"\0").update(legacySource).digest("hex"),"31023c14bafa72fd67287d3ff7d7d81aa0749197");
 // Parse exact dollar-quoted function boundaries, not individual dollar signs.
 const delimiter="$".repeat(2);
 const ls=legacySource.toString("utf8"),li=ls.lastIndexOf("create or replace function rfqh_secure.rfqh3_ingest_resend_event_impl("),lj=ls.indexOf(delimiter+";",li);
 assert.ok(li>=0&&lj>li);
 const original=ls.slice(li,lj+delimiter.length+1),parts=original.split(delimiter);
 assert.equal(parts.length,3,"Legacy receipt function must have exactly two delimiters");
 assert.equal(parts[2],";","Legacy receipt function must end at the exact terminator");
 assert.match(parts[1],/\bdeclare\s+v_expected_hash text;/);
 assert.ok(parts[1].trimEnd().endsWith("end;"),"Legacy receipt body must be complete");
 const md5=createHash("md5").update(parts[1]).digest("hex");
 const legacyGate="DO $legacy$ BEGIN IF (select md5(prosrc) from pg_proc where oid=to_regprocedure('rfqh_secure.rfqh3_ingest_resend_event_impl(text,text,text,text,jsonb)')) IS DISTINCT FROM '"+md5+"' THEN RAISE EXCEPTION 'E1B2_LEGACY_RECEIPT_SOURCE_DRIFT' USING ERRCODE='55000'; END IF; END $legacy$;";
 const guarded=once(original,"  if p_payload#>'{data,tags,sss_negotiation_v1}' is not null",
  "  if p_payload#>'{data,tags,sss_rfq_invite_v1}' is not null\n    or exists(select 1 from private.super_ai1_e1b2_delivery_claims c where c.provider_id::text=p_provider_message_id)\n    or exists(select 1 from private.super_ai1_e1b2_verified_events e where e.provider_id::text=p_provider_message_id)\n    or p_payload#>'{data,tags,sss_negotiation_v1}' is not null");

 assert.ok(guarded.endsWith(delimiter+";"),"Guarded legacy routine terminator changed");
 assert.equal(guarded.split(delimiter).length,3,"Guarded legacy routine dollar quote changed");
 assert.ok(guarded.includes("private.super_ai1_e1b2_verified_events"),"Legacy bypass guard missing");
 return [generateExecutionBoundaryCandidate(),generatePerformanceSwitch("optimized"),mark,
   "revoke all on function private.super_ai1_e1b2_mark_verified_core(uuid,uuid,text) from public,anon,authenticated,service_role;",
   core,legacyGate,guarded,"notify pgrst,'reload schema';"].join("\n");
}
