import "server-only";
import type {PlannerLedger,PlannerPermit} from "./super-ai1-controlled-gateway";

/** Driver contract for a narrowly provisioned private SQL runtime role.
 * Each operation must execute in a separate committed READ COMMITTED
 * transaction; no transaction spans provider HTTP. A timeout/rejection
 * may mean a commit happened. Do not retry admission or a claim.
 * No general SQL execution endpoint or service_role credential is supplied.
 */
export type CommittedPlannerQuery=(sql:string,params:readonly (string|number|boolean|null)[])=>Promise<unknown>;

export const PLANNER_SQL=Object.freeze({
 reserve:"select sss_super_ai1_pilot.reserve($1::uuid,$2::uuid,$3::uuid,$4::text,$5::text,$6::text) as value",
 claim:"select sss_super_ai1_pilot.claim($1::uuid,$2::text,$3::text,$4::uuid) as value",
 record:"select sss_super_ai1_pilot.record_receipt($1::uuid,$2::text,$3::uuid,$4::text,$5::text,$6::integer,$7::integer,$8::boolean,$9::text) as value",
 consume:"select sss_super_ai1_pilot.consume_review($1::uuid,$2::uuid,$3::uuid,$4::text,$5::text) as value",
} as const);
const q=PLANNER_SQL;
function value(rows:unknown):unknown{
 if(!Array.isArray(rows)||rows.length!==1||!rows[0]||typeof rows[0]!=="object"||Object.keys(rows[0]).length!==1||!Object.hasOwn(rows[0],"value"))throw Error("ledger_response_invalid");
 return rows[0].value;
}
export function createCommittedPlannerLedger(query:CommittedPlannerQuery):PlannerLedger{
 if(typeof query!=="function")throw Error("ledger_driver_missing");
 return {
  reserve:async r=>{
   const v=value(await query(q.reserve,[r.id,r.scope.organizationId,r.scope.userId,r.digest,r.packetDigest,r.credentialBinding]));
   if(v===null)return null;
   if(!v||typeof v!=="object"||Array.isArray(v))throw Error("ledger_permit_invalid");
   // Exact permit identity, model, lease, token and reserve limits are checked
   // independently by the gateway adapter before claim and before HTTP.
   return v as PlannerPermit;
  },
  claim:async(p,token)=>value(await query(q.claim,[p.id,p.digest,p.credentialBinding,token]))===true,
  record:async r=>value(await query(q.record,[r.id,r.digest,r.claimToken,r.outcome,r.generationId,r.usage?.inputTokens??null,
   r.usage?.outputTokens??null,r.accepted,r.planDigest]))===true,
  consumeReview:async r=>value(await query(q.consume,[r.id,r.scope.organizationId,r.scope.userId,r.planDigest,r.credentialBinding]))===true,
 };
}
