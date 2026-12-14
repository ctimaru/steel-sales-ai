import "server-only";
import { randomUUID } from "node:crypto";
import { createWorkspaceKnowledgeReaders } from "./super-ai1-knowledge-server";
import { industrialChatAccessAllowed, industrialChatAccessConfigured } from "./super-ai1-industrial-chat-pilot";
import { normalizeCoverageDraft } from "./super-ai1-chat-coverage-input";
import { integrateSupplierCoverage, type IntegratedCoverageResult } from "./super-ai1-integrated-coverage";
import type { AgentScope } from "./super-ai1-agent-core";
import type { ReasoningAuthority } from "./super-ai1-industrial-reasoning";
import type { KnowledgeReaders, ScopeRead } from "./super-ai1-knowledge-retrieval";

export type ChatCoverageReply =
  | {ok: true; result: IntegratedCoverageResult}
  | {ok: false; reason: "disabled" | "locked" | "unavailable" | "busy" | "invalid_input" | "line_limit" | "review_lines"; rows: number[]};
type Failure = Extract<ChatCoverageReply,{ok:false}>["reason"];
const fail = (reason: Failure, rows: number[] = []): ChatCoverageReply => ({ok:false,reason,rows});
const active = new Set<string>();
const recent = new Map<string,number>();
const TOOLS = ["propose_distinta","find_industrial_evidence"] as const;
const scopeEqual = (a: AgentScope,b: AgentScope) => a.organizationId === b.organizationId && a.userId === b.userId;
async function boundedScope(read: () => Promise<ScopeRead>): Promise<ScopeRead> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([read(),new Promise<ScopeRead>(resolve => {
      timer=setTimeout(()=>resolve({status:"unavailable"}),5000);
    })]);
  } catch {return {status:"unavailable"};}
  finally {if(timer!==undefined)clearTimeout(timer);}
}

/** Explicit one-shot review request only. Browser supplies rows/country, not
 * identity, grants, tool list, expiry or mandate. The canonical read-only
 * B.2 Auth path and PRO entitlement guard revalidate actual permission.
 * This is not a durable agent or a commercial writer.
 */
export async function executeIndustrialChatCoverage(input: unknown): Promise<ChatCoverageReply> {
  if(!industrialChatAccessConfigured())return fail("disabled");
  const parsed=normalizeCoverageDraft(input);
  if(!parsed.ok)return fail(parsed.reason,parsed.rows);
  const base=createWorkspaceKnowledgeReaders(true);
  const initial=await boundedScope(base.readScope);
  if(initial.status!=="ready")return fail(initial.status);
  const scope={...initial.scope};
  const admission={...scope,role:initial.writeRole};
  if(!industrialChatAccessAllowed(admission))return fail("locked");
  const key=scope.organizationId+":"+scope.userId;
  const start=Date.now();
  // Per-instance backpressure only; no durable/global quota claim.
  if(active.size>=2||active.has(key)||(recent.get(key)??0)>start)return fail("busy");
  if(recent.size>=2000){for(const [k,v] of recent)if(v<=start)recent.delete(k);}
  if(recent.size>=4000)return fail("busy");
  recent.set(key,start+10000);active.add(key);
  try{
    const country=parsed.batch.country;
    const mandateId=randomUUID(),expiresAtMs=start+30000;
    const readAuthority=():ReasoningAuthority=>{
      const nowMs=Date.now(),allowed=industrialChatAccessAllowed(admission)&&nowMs<expiresAtMs;
      return {authority:{...scope,active:allowed,allowedTools:[...TOOLS],remainingSteps:5,nowMs},
        mandate:{...scope,id:mandateId,revoked:!allowed,expiresAtMs,allowedTools:[...TOOLS],maxSteps:5},
        // Requested territory limits the mission, never grants PRO. D.3 independently
        // checks the current actual entitlement before any candidate directory read.
        allowedCountries:[country]};
    };
    const readers:KnowledgeReaders={...base,readScope:async()=>{
      if(!industrialChatAccessAllowed(admission))return {status:"locked"};
      const s=await base.readScope();
      return s.status==="ready"&&(!scopeEqual(scope,s.scope)||!industrialChatAccessAllowed({...s.scope,role:s.writeRole}))?{status:"locked"}:s;
    }};
    const result=await integrateSupplierCoverage(parsed.batch,readAuthority,readers);
    if(result.status==="blocked")return fail("locked");
    if(result.status==="unavailable"||!result.reasoning)return fail("unavailable");
    if(!industrialChatAccessAllowed(admission)||Date.now()>=expiresAtMs)return fail("locked");
    return {ok:true,result};
  }catch{return fail("unavailable");}
  finally{active.delete(key);}
}
