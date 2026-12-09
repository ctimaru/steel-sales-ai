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
 return [generateExecutionBoundaryCandidate(),generatePerformanceSwitch("optimized"),mark,
   "revoke all on function private.super_ai1_e1b2_mark_verified_core(uuid,uuid,text) from public,anon,authenticated,service_role;",
   core,"notify pgrst,'reload schema';"].join("\n");
}
