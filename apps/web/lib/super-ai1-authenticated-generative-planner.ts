import "server-only";
import {createWorkspaceKnowledgeReaders} from "./super-ai1-knowledge-server";
import {createCommittedPlannerLedger,type CommittedPlannerQuery} from "./super-ai1-committed-planner-ledger";
import {createControlledWorkspacePlanner} from "./super-ai1-controlled-workspace-planner";

/** Future staging server-action composition. No default SQL driver, key,
 * endpoint, customer mount or fallback to the EU/Niki credential.
 * Supply a separately provisioned function-only SQL role through a trusted
 * committed driver only after protected OPS1 verification and approval. */
export function createAuthenticatedGenerativePlanner(query:CommittedPlannerQuery){
 return createControlledWorkspacePlanner({
  env:process.env,key:process.env.SUPER_AI1_GENERATIVE_GATEWAY_KEY??"",
  ledger:createCommittedPlannerLedger(query),readers:createWorkspaceKnowledgeReaders(true),
 });
}
