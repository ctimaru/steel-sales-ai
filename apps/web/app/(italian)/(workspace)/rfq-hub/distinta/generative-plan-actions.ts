"use server";

import {createAuthenticatedGenerativePlanner} from "@/lib/super-ai1-authenticated-generative-planner";
import {createStagingPlannerQuery} from "@/lib/super-ai1-postgres-driver";
import {hostedGenerativePilotAllowed} from "@/lib/super-ai1-hosted-generative-pilot";
import {createWorkspaceKnowledgeReaders} from "@/lib/super-ai1-knowledge-server";
import type {GenerativePreviewReply,GenerativeExecutionReply} from "@/lib/super-ai1-generative-review-contract";

// Server action entry points only; no default connection or arbitrary SQL.
// Derive actual scope again on direct invocation, independently of page props.
async function planner(){
 const query=createStagingPlannerQuery();
 if(!query)return null;
 const s=await createWorkspaceKnowledgeReaders(true).readScope();
 if(s.status!=="ready"||!hostedGenerativePilotAllowed(s.scope))return null;
 return createAuthenticatedGenerativePlanner(query);
}
export async function previewGenerativePlan(raw:unknown):Promise<GenerativePreviewReply>{
 try{const p=await planner();return p?await p.preview(raw):{status:"disabled"};}
 catch{return {status:"unavailable"};}
}
export async function confirmGenerativePlan(raw:unknown,review:unknown):Promise<GenerativeExecutionReply>{
 try{const p=await planner();return p?await p.confirm(raw,review):{status:"disabled"};}
 catch{return {status:"unavailable"};}
}
