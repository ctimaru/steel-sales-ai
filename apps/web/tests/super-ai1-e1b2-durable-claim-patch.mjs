/** Construct local-only candidate + isolated QA bridge. No runtime exposure. */
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {generateSecurityCandidate} from "./super-ai1-e1b2-delivery-patch.mjs";
export function generateDurableCandidate(){
 const base=generateSecurityCandidate();
 const sql=readFileSync(new URL("../../../supabase/tests/super_ai1_e1b2_durable_claim_candidate.sql",import.meta.url),"utf8");
 const anchor="  if not private.super_ai1_e1b2_delivery_allowed(p_dispatch_id) then raise exception 'RFQ recipient no longer eligible for delivery' using errcode='42501'; end if;";
 assert.equal(base.split(anchor).length,3);
 // CREATE OR REPLACE the two already source-gated routines after the claim
 // table/helper exist, within the same local transaction. No hosted install.
 const patched=[];
 for(const name of ["private.rfqh3_prepare_retry_impl","private.rfqh3_prepare_reminder_impl"]){
   const start=base.indexOf("create or replace function "+name+"("),end=base.indexOf("$$;",start);
   assert.ok(start>=0&&end>start);
   const body=base.slice(start,end+3);assert.equal(body.split(anchor).length,2);
   patched.push(body.replace(anchor,anchor+"\n  perform private.super_ai1_e1b2_assert_unresolved_hold(p_dispatch_id);"));
 }
 const bridge=String.raw`
-- Disposable QA bridge ONLY. Production needs a server-only claim authority
-- and proof of exact user-confirmed payload; a client digest is not approval.
create function private.super_ai1_e1b2_claim_qa_impl(uuid,text,text,text,text)
returns boolean language sql volatile security definer set search_path=''
as $$ select private.super_ai1_e1b2_claim_delivery($1,$2,$3,$4,$5); $$;
revoke all on function private.super_ai1_e1b2_claim_qa_impl(uuid,text,text,text,text) from public,anon,authenticated,service_role;
grant execute on function private.super_ai1_e1b2_claim_qa_impl(uuid,text,text,text,text) to authenticated;
create function public.super_ai1_e1b2_claim_qa(p_dispatch_id uuid,p_recipient_email text,p_idempotency_key text,p_kind text,p_payload_sha256 text)
returns boolean language sql volatile security invoker set search_path=''
as $$ select private.super_ai1_e1b2_claim_qa_impl(p_dispatch_id,p_recipient_email,p_idempotency_key,p_kind,p_payload_sha256); $$;
revoke all on function public.super_ai1_e1b2_claim_qa(uuid,text,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.super_ai1_e1b2_claim_qa(uuid,text,text,text,text) to authenticated;
notify pgrst,'reload schema';
`;
 return [base,sql,...patched,bridge].join("\n");
}
