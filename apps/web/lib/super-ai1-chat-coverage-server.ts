import "server-only";
import { randomUUID } from "node:crypto";
import { createWorkspaceKnowledgeReaders } from "./super-ai1-knowledge-server";
import { industrialChatAccessAllowed, industrialChatAccessConfigured } from "./super-ai1-industrial-chat-pilot";
import { normalizeCoverageDraft, normalizeExploratoryCoverageDraft } from "./super-ai1-chat-coverage-input";
import { integrateSupplierCoverage, type IntegratedCoverageResult } from "./super-ai1-integrated-coverage";
import type { AgentScope } from "./super-ai1-agent-core";
import type { ReasoningAuthority } from "./super-ai1-industrial-reasoning";
import { classifyExploratoryLine, retrieveIndustrialKnowledgeForSpec, type KnowledgeReaders, type ScopeRead, type KnowledgeResult, type ExploratorySearchResult } from "./super-ai1-knowledge-retrieval";

export type ChatCoverageReply =
  | {ok: true; result: IntegratedCoverageResult}
  | {ok: false; reason: "disabled" | "locked" | "unavailable" | "busy" | "invalid_input" | "line_limit" | "review_lines"; rows: number[]};
type Failure = Extract<ChatCoverageReply,{ok:false}>["reason"];
const fail = (reason: Failure, rows: number[] = []): ChatCoverageReply => ({ok:false,reason,rows});
const active = new Set<string>();
const recent = new Map<string,number>();
export type ExploratoryChatReply = {ok:true;result:ExploratorySearchResult}|Extract<ChatCoverageReply,{ok:false}>;
// Both discovery modes share the same per-instance concurrency/cooldown.
function reserve(key:string,start:number):boolean{
  if(active.size>=2||active.has(key)||(recent.get(key)??0)>start)return false;
  if(recent.size>=2000){for(const [k,v] of recent)if(v<=start)recent.delete(k);}
  if(recent.size>=4000)return false;
  recent.set(key,start+10000);active.add(key);return true;
}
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
  if(!reserve(key,start))return fail("busy");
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


/** Explicit exploratory query for a saved/entered material with a generic
 * strength class. No invented grade, no quote, no recipient or RFQ mutation.
 * Reuses the same Auth/PRO checks, canonical readers and backpressure. */
export async function executeIndustrialCandidateSearch(input:unknown,mode:unknown="standard"):Promise<ExploratoryChatReply>{
  const reject=(reason:Failure,rows:number[]=[]):ExploratoryChatReply=>({ok:false,reason,rows});
  if(!industrialChatAccessConfigured())return reject("disabled");
  if(mode!=="standard"&&mode!=="broader")return reject("invalid_input");
  const broader=mode==="broader";
  const parsed=normalizeExploratoryCoverageDraft(input,broader);
  if(!parsed.ok)return reject(parsed.reason,parsed.rows);
  // Broader discovery is an explicit Italy-only read of the existing
  // documented producer directory. It does not change the requested spec.
  // Never broaden a failed/denied read, increase page size or retry a search.
  if(broader&&parsed.batch.country!=="IT")return reject("invalid_input");
  const base=createWorkspaceKnowledgeReaders(true,broader?"broader":"exploratory");
  const initial=await boundedScope(base.readScope);
  if(initial.status!=="ready")return reject(initial.status);
  const scope={...initial.scope},admission={...scope,role:initial.writeRole};
  if(!industrialChatAccessAllowed(admission))return reject("locked");
  const country=parsed.batch.country,key=scope.organizationId+":"+scope.userId,start=Date.now(),deadline=start+25000;
  if(!reserve(key,start))return reject("busy");
  let denied=false;
  async function bounded<T>(fn:()=>Promise<T>):Promise<T>{
    if(denied||!industrialChatAccessAllowed(admission)){denied=true;throw Error("locked");}
    const ms=Math.min(5000,deadline-Date.now());
    if(ms<=0)throw Error("expired");
    let timer:ReturnType<typeof setTimeout>|undefined;
    try{
      const answer=await Promise.race([fn(),new Promise<never>((_,r)=>{timer=setTimeout(()=>r(Error("deadline")),ms);})]);
      if(!industrialChatAccessAllowed(admission)){denied=true;throw Error("locked");}
      if(Date.now()>=deadline)throw Error("expired");
      return answer;
    }finally{if(timer!==undefined)clearTimeout(timer);}
  }
  try{
    const readers:KnowledgeReaders={...base,
      readScope:async()=>{
        if(denied)return {status:"locked"};
        try{
          const actual=await bounded(base.readScope);
          if(actual.status==="locked"||actual.status==="ready"&&(!scopeEqual(scope,actual.scope)||!industrialChatAccessAllowed({...actual.scope,role:actual.writeRole}))){
            denied=true;return {status:"locked"};
          }
          return actual;
        }catch{return {status:denied?"locked":"unavailable"};}
      },
      readAccess:org=>{if(org!==scope.organizationId){denied=true;throw Error("locked");}return bounded(()=>base.readAccess(org));},
      readDirectory:(org,c,p,q)=>{if(org!==scope.organizationId||c!==country||p!==1){denied=true;throw Error("locked");}return bounded(()=>base.readDirectory(org,c,p,q));},
      readClaims:(org,ids,c)=>{if(org!==scope.organizationId||c!==country){denied=true;throw Error("locked");}return bounded(()=>base.readClaims(org,ids,c));},
      readCatalogs:(org,ids)=>{if(org!==scope.organizationId||country!=="IT"){denied=true;throw Error("locked");}return bounded(()=>base.readCatalogs(org,ids));}
    };
    const cache=new Map<string,Extract<KnowledgeResult,{status:"ready"}>>();
    const lines:ExploratorySearchResult["lines"]=[];
    for(const item of parsed.batch.items){
      const fingerprint=JSON.stringify(item.spec);
      let result=cache.get(fingerprint);
      if(!result){
        const found=await retrieveIndustrialKnowledgeForSpec(item.spec,country,1,readers,Date.now,scope);
        if(found.status!=="ready")return reject(denied||found.status==="locked"?"locked":"unavailable");
        result=found;cache.set(fingerprint,result);
      }
      lines.push(classifyExploratoryLine(item.id,item.genericGrade,result));
    }
    // Revalidate after the whole mission, including cached repeated tuples.
    const final=await readers.readScope();
    if(final.status!=="ready")return reject(final.status);
    const access=await readers.readAccess(scope.organizationId);
    const grant=country==="IT"?access?.modules?.producers?.italy:access?.modules?.producers?.europe;
    if(grant!==true)return reject(grant===false?"locked":"unavailable");
    const last=await readers.readScope();
    if(last.status!=="ready")return reject(last.status);
    return {ok:true,result:{country,...(broader?{discoveryScope:"broader" as const}:{}),lines,coverage:"first_pages_only",availabilityConfirmed:false,dispatchAuthorized:false}};
  }catch{return reject(denied?"locked":"unavailable");}
  finally{active.delete(key);}
}
