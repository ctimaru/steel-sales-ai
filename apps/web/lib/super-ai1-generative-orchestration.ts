import "server-only";
import {createHash,randomUUID} from "node:crypto";
import {authorizeAgentTool,type AgentScope} from "./super-ai1-agent-core";
import type {ReasoningAuthority} from "./super-ai1-industrial-reasoning";
import {checkKnowledgeScope,type KnowledgeReaders} from "./super-ai1-knowledge-retrieval";
import {integrateSupplierCoverage,type IntegratedCoverageResult} from "./super-ai1-integrated-coverage";
import {normalizeGenerativeInput,plannerRequest,decodeGenerativePlan,calculateGenerativePlan,deriveSourcingStrategy,
  type GenerativePlan,type PlanStep,type PlannerRequest,type Calculation,type SourcingStrategy} from "./super-ai1-generative-plan";

const MISSION_MS=30000;
const PLANNER_MS=5000;
type Preview={plan:GenerativePlan;digest:string;country:string|null;locale:PlannerRequest["locale"];rowCount:number;rows:PlannerRequest["rows"];maxEvidencePages:number;expiresAtMs:number};
type Status="disabled"|"invalid_input"|"needs_clarification"|"invalid_plan"|"waiting_review"|"blocked"|"unavailable"|"ready_for_review";
export type GenerativeRehearsalResult={
  status:Status;reason:string;plannerCalls:0|1;preview:Preview|null;
  clarification:Extract<GenerativePlan,{kind:"clarify"}>["field"]|null;
  reviewRows:number[];calculation:Calculation|null;coverage:IntegratedCoverageResult|null;strategy:SourcingStrategy|null;
  stepsConsumed:number;modelMode:"offline_fixture";paidInferenceAuthorized:false;
  humanReviewRequired:true;dispatchAuthorized:false;purchaseAuthorized:false;trainingAuthorized:false;
};
/** SERVER-ONLY, offline candidate. Trusted synthetic runtime, not an Auth
 * issuer, public endpoint, production model adapter or durable approval store.
 * A later integration must bind genuine Auth, data-processing permission,
 * provider-specific token/USD reservation and a protected approval receipt.
 */
export type GenerativeRehearsalRuntime={
  mode:"offline_fixture";enabled:boolean;
  readAuthority:()=>ReasoningAuthority;
  readers:KnowledgeReaders;
  fixturePlanner:(input:PlannerRequest,signal:AbortSignal)=>Promise<unknown>;
  approveFixture?: (preview:Preview,signal:AbortSignal)=>Promise<string|null>;
};
const same=(a:AgentScope,b:AgentScope)=>a.organizationId===b.organizationId&&a.userId===b.userId;
const clone=<T>(v:T):T=>structuredClone(v);

export async function rehearseGenerativeMission(raw:unknown,runtime:GenerativeRehearsalRuntime):Promise<GenerativeRehearsalResult>{
  let calls:0|1=0,denied=false,uncertain=false;
  const empty=(status:Status,reason:string):GenerativeRehearsalResult=>({
    status,reason,plannerCalls:calls,preview:null,clarification:null,reviewRows:[],calculation:null,coverage:null,strategy:null,
    stepsConsumed:0,modelMode:"offline_fixture",paidInferenceAuthorized:false,humanReviewRequired:true,
    dispatchAuthorized:false,purchaseAuthorized:false,trainingAuthorized:false});
  // No automatic model activation, including if this module is ever imported
  // by a production build. There is deliberately no live mode.
  if(runtime?.mode!=="offline_fixture"||runtime.enabled!==true||process.env.VERCEL_ENV==="production")return empty("disabled","offline_fixture_only");
  const parsed=normalizeGenerativeInput(raw);
  if(!parsed.ok)return {...empty("invalid_input",parsed.reason),reviewRows:parsed.rows};
  const input=parsed.input, country=input.country,deadline=Date.now()+MISSION_MS;
  try{
    const first=runtime.readAuthority();
    if(!authorizeAgentTool("propose_distinta",first.authority,first.mandate,0)||Date.now()>=first.mandate.expiresAtMs)return empty("blocked","authority_denied");
    const scope={organizationId:first.authority.organizationId,userId:first.authority.userId};
    const mandateId=first.mandate.id,expiry=Math.min(first.mandate.expiresAtMs,deadline);
    const capacity=Math.min(5,first.authority.remainingSteps,first.mandate.maxSteps);
    const allowedCountries=Array.isArray(first.allowedCountries)?[...first.allowedCountries]:[];
    const tools:PlanStep["tool"][]=["propose_distinta"];
    if(country!==null&&allowedCountries.includes(country)&&runtime.readers.isCountry(country)&&authorizeAgentTool("find_industrial_evidence",first.authority,first.mandate,1)){
      tools.push("find_industrial_evidence");
      if(capacity>=3&&authorizeAgentTool("suggest_suppliers",first.authority,first.mandate,capacity-1))tools.push("suggest_suppliers");
    }
    const originalAuthorityTools=[...first.authority.allowedTools],originalMandateTools=[...first.mandate.allowedTools];
    let last=first.authority.nowMs;
    let required:Array<{tool:PlanStep["tool"];step:number}>=[{tool:"propose_distinta",step:0}];
    function guard():ReasoningAuthority{
      if(denied||uncertain)throw new Error("mission_stopped");
      if(Date.now()>=deadline){uncertain=true;throw new Error("mission_deadline");}
      let a:ReasoningAuthority;
      try{a=runtime.readAuthority();}catch{uncertain=true;throw new Error("authority_unavailable");}
      if(!same(scope,a.authority)||a.mandate.id!==mandateId||a.authority.nowMs<last||a.authority.nowMs>=expiry||Date.now()>=expiry||Date.now()>=a.mandate.expiresAtMs||
        !required.every(r=>authorizeAgentTool(r.tool,a.authority,a.mandate,r.step)&&r.step<capacity&&originalAuthorityTools.includes(r.tool)&&originalMandateTools.includes(r.tool))||
        (required.some(r=>r.tool==="find_industrial_evidence")&&(country===null||!allowedCountries.includes(country)||!a.allowedCountries?.includes(country)))){
        denied=true;throw new Error("authority_changed");
      }
      last=a.authority.nowMs;
      return {authority:{...a.authority,allowedTools:a.authority.allowedTools.filter(t=>originalAuthorityTools.includes(t)),remainingSteps:Math.min(capacity,a.authority.remainingSteps)},
        mandate:{...a.mandate,allowedTools:a.mandate.allowedTools.filter(t=>originalMandateTools.includes(t)),maxSteps:Math.min(capacity,a.mandate.maxSteps),expiresAtMs:Math.min(expiry,a.mandate.expiresAtMs)},
        allowedCountries:allowedCountries.filter(c=>a.allowedCountries?.includes(c))};
    }
    async function bounded<T>(fn:(signal:AbortSignal)=>Promise<T>,limit=4000):Promise<T>{
      guard();
      const ms=Math.min(limit,deadline-Date.now(),expiry-Date.now());
      if(ms<=0){uncertain=true;throw new Error("deadline");}
      const controller=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined;
      try{
        const result=await Promise.race([fn(controller.signal),new Promise<never>((_,reject)=>{
          timer=setTimeout(()=>{uncertain=true;controller.abort();reject(new Error("deadline"));},ms);
        })]);
        guard();return result;
      }finally{if(timer!==undefined)clearTimeout(timer);}
    }
    async function scopeCheck():Promise<void>{
      const s=await bounded(()=>runtime.readers.readScope());
      if(s.status==="locked"||(s.status==="ready"&&!same(scope,s.scope))){denied=true;throw new Error("scope_denied");}
      if(s.status!=="ready"){uncertain=true;throw new Error("scope_unavailable");}
      guard();
    }
    async function territoryCheck(c:string):Promise<void>{
      const status=await checkKnowledgeScope(scope,c,{...runtime.readers,readScope:()=>bounded(()=>runtime.readers.readScope()),
        readAccess:org=>bounded(()=>runtime.readers.readAccess(org))});
      if(status==="locked"){denied=true;throw new Error("territory_denied");}
      if(status!=="ready"){uncertain=true;throw new Error("territory_unavailable");}
      guard();
    }
    await scopeCheck();
    // Exactly one bounded provider-shaped call with synthetic data. No
    // credentials, authority, private row IDs, notes, prices or evidence go in.
    // Even this call cannot be mounted on customer data without a future gate.
    if(typeof runtime.fixturePlanner!=="function")return empty("unavailable","fixture_planner_missing");
    const request=plannerRequest(input,tools);
    const proposed=await bounded(signal=>{calls=1;return runtime.fixturePlanner(request,signal);},PLANNER_MS);
    await scopeCheck();
    const plan=decodeGenerativePlan(proposed,input.batch.items.length,country,tools);
    if(!plan)return empty("invalid_plan","model_plan_rejected");
    if(plan.kind==="clarify")return {...empty("needs_clarification","model_requested_clarification"),clarification:plan.field};
    const search=plan.steps.some(s=>s.tool==="find_industrial_evidence");
    const strategyRequested=plan.steps.some(s=>s.tool==="suggest_suppliers");
    const calculationStep=plan.steps[0];
    if(calculationStep.tool!=="propose_distinta")return empty("invalid_plan","model_plan_rejected");
    required=plan.steps.map(s=>({tool:s.tool,step:s.tool==="propose_distinta"?0:s.tool==="find_industrial_evidence"?1:capacity-1}));
    guard();
    // Validate geometry before approval. No guessed or changed quantity.
    const calculation=calculateGenerativePlan(input.batch,calculationStep);
    if(!calculation)return empty("needs_clarification","geometry_or_quantity_requires_review");
    if(search){if(country===null)return empty("invalid_plan","country_required");await territoryCheck(country);}
    const nonce=randomUUID();
    const digest=createHash("sha256").update(JSON.stringify({version:1,nonce,scope,mandateId,expiry,capacity,input,plan})).digest("hex");
    const preview:Preview={plan:clone(plan),digest,country,locale:input.locale,rowCount:input.batch.items.length,rows:plannerRequest(input,tools).rows,
      maxEvidencePages:search?Math.min(4,capacity-1-(strategyRequested?1:0)):0,expiresAtMs:expiry};
    // In this fixture, approval is a trusted callback. No reusable receipt is
    // issued and browser/model assertions never authorize execution.
    if(!runtime.approveFixture)return {...empty("waiting_review","plan_requires_review"),preview};
    const confirmation=await bounded(signal=>runtime.approveFixture!(clone(preview),signal),2000);
    await scopeCheck();
    if(search&&country!==null)await territoryCheck(country);
    if(confirmation!==digest)return {...empty("waiting_review","plan_not_approved"),preview};
    guard();
    let coverage:IntegratedCoverageResult|null=null,strategy:SourcingStrategy|null=null,stepsConsumed=1;
    if(search&&country!==null){
      // D.3 already counts calculation + each distinct first page. Reserve
      // one slot for supplier strategy, never reset or expand initial quota.
      const subCapacity=capacity-(strategyRequested?1:0);
      coverage=await integrateSupplierCoverage(input.batch,()=>{
        const a=guard();
        return {...a,authority:{...a.authority,remainingSteps:Math.min(subCapacity,a.authority.remainingSteps)},
          mandate:{...a.mandate,maxSteps:Math.min(subCapacity,a.mandate.maxSteps)},allowedCountries:[country]};
      },runtime.readers);
      guard();
      if(coverage.status==="blocked"){denied=true;return empty("blocked","evidence_denied");}
      if(coverage.status==="unavailable"||!coverage.reasoning)return empty("unavailable","evidence_unavailable");
      if(coverage.status!=="ready_for_review")return empty("needs_clarification","evidence_requires_review");
      stepsConsumed=1+(coverage.reasoning.search?.attempted??0);
      if(strategyRequested){
        const a=guard();
        if(!authorizeAgentTool("suggest_suppliers",a.authority,a.mandate,stepsConsumed))return empty("blocked","strategy_denied");
        strategy=deriveSourcingStrategy(coverage);
        if(!strategy)return empty("unavailable","strategy_unavailable");
        stepsConsumed++;
      }
      await territoryCheck(country);
    }else await scopeCheck();
    guard();
    return {...empty("ready_for_review","review_verified_outputs"),preview,calculation,coverage,strategy,stepsConsumed};
  }catch{
    return denied?empty("blocked","authority_changed"):empty("unavailable",uncertain?"authority_or_deadline_unavailable":"runtime_unavailable");
  }
}
