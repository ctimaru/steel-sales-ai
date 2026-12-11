import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import ts from "typescript";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const lib=n=>ts.transpileModule(read("../lib/"+n+".ts"),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const url=s=>"data:text/javascript;base64,"+Buffer.from(s).toString("base64");
const compile=(n,deps={})=>url(Object.entries(deps).reduce((s,[k,v])=>s.replace(JSON.stringify(k),JSON.stringify(v)),lib(n)));
const intent=compile("commercial-ai-native-intent");
const agent=compile("super-ai1-agent-core",{"./commercial-ai-native-intent":intent});
const evidence=compile("super-ai1-industrial-evidence");
const docs=compile("buyer-distinta-documents");
const buyer=compile("buyer-distinta",{"@/lib/buyer-distinta-documents":docs});
const mass=compile("international-tube-mass");
const d1=compile("super-ai1-industrial-reasoning",{"./super-ai1-agent-core":agent,"./super-ai1-industrial-evidence":evidence,"./international-tube-mass":mass,"./buyer-distinta":buyer});
const d2=compile("super-ai1-multi-item-reasoning",{"./super-ai1-agent-core":agent,"./super-ai1-industrial-evidence":evidence,"./super-ai1-industrial-reasoning":d1});
const knowledge=compile("super-ai1-knowledge-retrieval",{"./super-ai1-agent-core":agent,"./super-ai1-industrial-evidence":evidence});
const integration=compile("super-ai1-integrated-coverage",{"./super-ai1-agent-core":agent,"./super-ai1-multi-item-reasoning":d2,"./super-ai1-knowledge-retrieval":knowledge});
const countries=compile("network-eu-countries");
const contract=compile("super-ai1-chat-coverage-input",{"./super-ai1-industrial-evidence":evidence,"./super-ai1-industrial-reasoning":d1,"./network-eu-countries":countries,"./super-ai1-multi-item-reasoning":d2});
const planLib=compile("super-ai1-generative-plan",{"./super-ai1-agent-core":agent,"./super-ai1-chat-coverage-input":contract,"./network-eu-countries":countries,"./super-ai1-industrial-reasoning":d1});
const orchestrator=url(lib("super-ai1-generative-orchestration").replace('import "server-only";',"")
 .replace('"./super-ai1-agent-core"',JSON.stringify(agent))
 .replace('"./super-ai1-knowledge-retrieval"',JSON.stringify(knowledge))
 .replace('"./super-ai1-integrated-coverage"',JSON.stringify(integration))
 .replace('"./super-ai1-generative-plan"',JSON.stringify(planLib)));
const {rehearseGenerativeMission:run}=await import(orchestrator);
const {GENERATIVE_PLAN_VERSION:version,decodeGenerativePlan:decode}=await import(planLib);
const uid=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const scope={organizationId:uid(1),userId:uid(2)};
const tools=["propose_distinta","find_industrial_evidence","suggest_suppliers"];
const row=(id="private-A",patch={})=>({id,description:"Tubo rettangolare 200 × 100 × 6 mm",standard:"EN 10219",grade:"S355J2H",quantityMode:"bars",quantity:"40",barLengthM:"12",...patch});
const square=row("private-B",{description:"Tubo quadro 100 × 100 × 5 mm",grade:"S235JRH",quantityMode:"meters",quantity:"100",barLengthM:""});
const input=(rows=[row(),square],country="IT",locale="it")=>({objective:"Vorrei verificare se conviene cercare un unico produttore e confrontare uno spessore alternativo.",rows,country,locale});
const calc=(comparison=null)=>({tool:"propose_distinta",comparison});
const find={tool:"find_industrial_evidence"},suggest={tool:"suggest_suppliers"};
const plan=(steps=[calc({row:1,wallMm:8}),find,suggest])=>JSON.stringify({version,kind:"plan",steps});
const clarify=field=>JSON.stringify({version,kind:"clarify",field});
const noData=(r,status)=>{assert.equal(r.status,status);assert.equal(r.calculation,null);assert.equal(r.coverage,null);assert.equal(r.strategy,null);assert.equal(r.stepsConsumed,0);assert.equal(r.dispatchAuthorized,false);assert.equal(r.purchaseAuthorized,false);assert.equal(r.trainingAuthorized,false);assert.equal(r.paidInferenceAuthorized,false);};
function fixture({country="IT",capacity=5,split=false,output=plan()}={}){
 const start=Date.now();
 const state={actor:{...scope},scopeStatus:"ready",access:{italy:true,europe:true},split,output,
   auth:{authority:{...scope,active:true,allowedTools:[...tools],remainingSteps:capacity,nowMs:start},mandate:{...scope,id:uid(3),revoked:false,expiresAtMs:start+60000,allowedTools:[...tools],maxSteps:capacity},allowedCountries:["IT","RO","DE"]}};
 const calls={scope:0,access:0,directory:[],claims:0,catalog:0,planner:0,approval:0};
 let spec;
 const source=(n,c,kind,value)=>({id:uid(n),companyId:uid(c),productScope:"Synthetic structural tubes",sourceTitle:"Synthetic first-party evidence",sourceUrl:"https://example.test/technical",observedAt:new Date(start-60000).toISOString(),rightsStatus:"link_only",evidenceStatus:"first_party_observed",kind,value});
 const readers={
   isCountry:c=>["IT","RO","DE"].includes(c),
   readScope:async()=>{calls.scope++;return state.scopeStatus==="ready"?{status:"ready",scope:{...state.actor}}:{status:state.scopeStatus};},
   readAccess:async org=>{assert.equal(org,scope.organizationId);calls.access++;return state.access===null?null:{modules:{producers:{...state.access}}};},
   readDirectory:async(org,c,p,q)=>{assert.equal(org,scope.organizationId);assert.equal(c,country);assert.equal(p,1);spec=structuredClone(q);calls.directory.push(spec);
      return {status:"ready",data:{module:"producers",country:c,page:1,limit:3,total:4,items:[10,11,12].map(n=>({id:uid(n),name:"Synthetic company "+n,countryCode:c}))}};},
   readClaims:async(org,ids,c)=>{assert.equal(org,scope.organizationId);assert.equal(c,country);assert.deepEqual(ids,[10,11,12].map(uid));calls.claims++;
     const n=state.split&&spec.shape==="SHS"?11:10;
     return [source(201,n,"technical_standard",spec.standard),source(202,n,"steel_grade",spec.grade),source(203,n,"section_shape",spec.shape)];},
   readCatalogs:async()=>{calls.catalog++;return [{id:uid(301),companyId:uid(12),title:"Link-only synthetic catalogue",sourceUrl:"https://example.test/catalog.pdf",documentType:"official_pdf",languageCodes:["it"],editionYear:2026,rightsStatus:"link_only",sourceStatus:"official_link_observed"}];},
 };
 const runtime={mode:"offline_fixture",enabled:true,readAuthority:()=>{state.auth.authority.nowMs=Date.now();return state.auth;},readers,
  fixturePlanner:async(request,signal)=>{calls.planner++;assert.equal(signal.aborted,false);assert.equal(request.maxOutputChars,2048);state.request=structuredClone(request);return state.output;},
  approveFixture:async(preview,signal)=>{calls.approval++;assert.equal(signal.aborted,false);assert.equal(calls.directory.length,0);state.preview=structuredClone(preview);return preview.digest;}};
 return {state,calls,runtime,readers,run:(x=input([row(),square],country))=>run(x,runtime)};
}

const gateway=url(lib("super-ai1-controlled-gateway").replace('import "server-only";',"").replace('"./super-ai1-generative-plan"',JSON.stringify(planLib)));
const pilot=compile("super-ai1-industrial-chat-pilot");
const workspace=url(lib("super-ai1-controlled-workspace-planner").replace('import "server-only";',"")
 .replace('"./super-ai1-agent-core"',JSON.stringify(agent))
 .replace('"./super-ai1-industrial-chat-pilot"',JSON.stringify(pilot))
 .replace('"./super-ai1-knowledge-retrieval"',JSON.stringify(knowledge))
 .replace('"./super-ai1-integrated-coverage"',JSON.stringify(integration))
 .replace('"./super-ai1-generative-plan"',JSON.stringify(planLib))
 .replace('"./super-ai1-controlled-gateway"',JSON.stringify(gateway)));
const {PLANNER_MODEL,PLANNER_LIMITS,plannerPacketDigest,planWithControlledGateway}=await import(gateway);
const {normalizeGenerativeInput,plannerRequest}=await import(planLib);
const {createControlledWorkspacePlanner}=await import(workspace);
const ledgerLib=url(lib("super-ai1-committed-planner-ledger").replace('import "server-only";',""));
const {createCommittedPlannerLedger}=await import(ledgerLib);
const key="synthetic-key-for-unit-tests-only-0000000000";
function liveFixture({raw=input(),output=plan(),split=false}={}){
 const f=fixture({country:raw.country??"IT",output,split});
 const parsed=normalizeGenerativeInput(raw);assert.equal(parsed.ok,true);
 const request=plannerRequest(parsed.input,raw.country===null?["propose_distinta"]:tools);
 const digest=plannerPacketDigest(request);
 const env={VERCEL_ENV:"preview",NEXT_PUBLIC_SUPABASE_URL:"https://lwrrrphakpbjhbzljqhn.supabase.co",
  SUPER_AI1_INDUSTRIAL_CHAT_ENABLED:"1",SUPER_AI1_INDUSTRIAL_CHAT_ACTORS:scope.organizationId+":"+scope.userId,
  SUPER_AI1_GENERATIVE_PILOT:"1",SUPER_AI1_GENERATIVE_ACTOR:scope.organizationId+":"+scope.userId,
  SUPER_AI1_GENERATIVE_SYNTHETIC_PACKET_SHA256:digest};
 const events=[];let stored=null,claim=null,consumed=false,receipt=null;
 const ledger={
  reserve:async r=>{
   events.push("reserve");if(stored)return null;
   assert.deepEqual(r.scope,scope);assert.equal(r.packetDigest,digest);
   stored={id:r.id,trialId:uid(8),digest:r.digest,credentialBinding:r.credentialBinding,expiresAtMs:Date.now()+55000,
     model:PLANNER_MODEL,provider:"openai",reservedMicrousd:25000,maxInputTokens:8000,maxOutputTokens:768};
   return {...stored};
  },
  claim:async(p,t)=>{events.push("claim");if(claim||!stored||p.id!==stored.id)return false;claim=t;return true;},
  record:async r=>{events.push("record:"+r.outcome);assert.equal(r.id,stored.id);assert.equal(r.digest,stored.digest);assert.equal(r.claimToken,claim);receipt=structuredClone(r);return true;},
  consumeReview:async r=>{events.push("consume");if(consumed||!receipt?.accepted||r.planDigest!==receipt.planDigest||r.id!==stored.id||r.credentialBinding!==stored.credentialBinding||r.scope.userId!==scope.userId||r.scope.organizationId!==scope.organizationId)return false;consumed=true;return true;}
 };
 const reply=()=>({id:"synthetic-generation-001",model:PLANNER_MODEL,usage:{prompt_tokens:1200,completion_tokens:220,total_tokens:1420},
   choices:[{finish_reason:"stop",message:{role:"assistant",content:f.state.output}}]});
 const state={response:null,throwTransport:false};
 const transport=async(url,init)=>{
   events.push("http");assert.equal(url,"https://ai-gateway.vercel.sh/v1/chat/completions");assert.equal(init.method,"POST");assert.equal(init.redirect,"error");assert.equal(init.cache,"no-store");
   assert.equal(init.headers.Authorization,"Bearer "+key);assert.equal(init.signal.aborted,false);
   const payload=JSON.parse(init.body);assert.equal(payload.model,PLANNER_MODEL);assert.equal(payload.max_tokens,768);
   assert.deepEqual(payload.providerOptions.gateway,{only:["openai"],zeroDataRetention:true,disallowPromptTraining:true});
   const packet=JSON.parse(payload.messages[1].content);assert.deepEqual(packet,request);assert.equal(JSON.stringify(packet).includes("private-A"),false);
   assert.equal(JSON.stringify(packet).includes(scope.organizationId),false);assert.equal(payload.tools,undefined);
   if(state.throwTransport)throw Error("uncertain");
   return new Response(JSON.stringify(state.response??reply()),{status:200,headers:{"content-type":"application/json"}});
 };
 const deps={env,key,ledger,readers:f.readers,transport};
 const service=createControlledWorkspacePlanner(deps);
 return {...f,raw,request,digest,env,events,ledger,state,baseState:f.state,deps,service,reply,receipt:()=>receipt};
}
test("D4C2 exact synthetic plan preview commits reservation and claim before HTTP; no evidence or second provider request before confirmation",async()=>{
 const f=liveFixture(),p=await f.service.preview(f.raw);
 assert.equal(p.status,"waiting_review");assert.equal(p.review.maxEvidencePages,3);
 assert.deepEqual(f.events,["reserve","claim","http","record:response_received"]);assert.equal(f.calls.directory.length,0);
 assert.equal(f.receipt().accepted,true);assert.match(f.receipt().planDigest,/^[a-f0-9]{64}$/);
 const result=await f.service.confirm(f.raw,p.review);
 assert.equal(result.status,"ready_for_review");assert.equal(result.calculation.totals.meters,580);
 assert.equal(result.calculation.comparison.applied,false);assert.equal(result.calculation.comparison.engineeringReviewRequired,true);
 assert.equal(result.coverage.status,"ready_for_review");assert.ok(result.strategy.singleCompanyCandidates.length>0);
 assert.equal(f.events.filter(x=>x==="http").length,1);assert.equal(f.calls.directory.length,2);
 assert.equal((await f.service.confirm(f.raw,p.review)).status,"review_unavailable");
 assert.equal(f.calls.directory.length,2);
});
test("D4C2 country, actor, entitlement, approved packet and production gates stop before ledger/HTTP",async()=>{
 for(const mode of ["production","flag","actor","scope","pro","packet","invalid"]){
  const f=liveFixture();let raw=f.raw;
  if(mode==="production")f.env.VERCEL_ENV="production";
  if(mode==="flag")delete f.env.SUPER_AI1_GENERATIVE_PILOT;
  if(mode==="actor")f.env.SUPER_AI1_GENERATIVE_ACTOR=uid(90)+":"+scope.userId;
  if(mode==="scope")f.baseState.actor.userId=uid(99);
  if(mode==="pro")f.baseState.access.italy=false;
  if(mode==="packet")raw={...raw,objective:"private unapproved input"};
  if(mode==="invalid")raw={...raw,organizationId:uid(99)};
  const r=await f.service.preview(raw);
  assert.notEqual(r.status,"waiting_review",mode);assert.deepEqual(f.events,[],mode);assert.equal(f.calls.directory.length,0);
 }
});
test("D4C2 typed plan is bound to original row identities and exact approved plan; edits and tampering cannot consume",async()=>{
 const f=liveFixture(),p=await f.service.preview(f.raw);assert.equal(p.status,"waiting_review");
 const changed={...f.raw,rows:f.raw.rows.map((r,i)=>({...r,id:"changed-"+i}))};
 assert.equal((await f.service.confirm(changed,p.review)).status,"review_unavailable");
 const altered=structuredClone(p.review);altered.plan.steps[0].comparison.wallMm=10;
 assert.equal((await f.service.confirm(f.raw,altered)).status,"review_unavailable");
 assert.equal(f.calls.directory.length,0);
 assert.equal((await f.service.confirm(f.raw,p.review)).status,"ready_for_review");
});
test("D4C2 revoked actor or producer entitlement after planning withholds results without consuming review",async()=>{
 const f=liveFixture(),p=await f.service.preview(f.raw);assert.equal(p.status,"waiting_review");
 f.baseState.access.italy=false;
 assert.equal((await f.service.confirm(f.raw,p.review)).status,"blocked");
 assert.equal(f.events.includes("consume"),false);assert.equal(f.calls.directory.length,0);
});
test("D4C2 denied budget or claim never reaches provider and does not retry",async()=>{
 for(const mode of ["reserve","claim","ambiguous"]){
  const f=liveFixture();
  if(mode==="reserve")f.ledger.reserve=async()=>null;
  else f.ledger.claim=async()=>{if(mode==="ambiguous")throw Error("commit unknown");return false;};
  const r=await f.service.preview(f.raw);assert.notEqual(r.status,"waiting_review");assert.equal(f.events.includes("http"),false);assert.equal(f.calls.directory.length,0);
 }
});
test("D4C2 transport ambiguity is held as uncertain; invalid provider responses recorded without accepted review",async()=>{
 for(const mode of ["throw","bad_model","bad_usage","tool_call","bad_plan","refusal"]){
  const f=liveFixture();const v=f.reply();
  if(mode==="throw")f.state.throwTransport=true;
  if(mode==="bad_model")v.model="unapproved";
  if(mode==="bad_usage")v.usage={prompt_tokens:9000,completion_tokens:220,total_tokens:9220};
  if(mode==="tool_call")v.choices[0].message.tool_calls=[{name:"send_rfq"}];
  if(mode==="bad_plan")v.choices[0].message.content=plan([{tool:"send_rfq"}]);
  if(mode==="refusal")v.choices[0].message.refusal="declined";
  f.state.response=v;
  const r=await f.service.preview(f.raw);assert.notEqual(r.status,"waiting_review");assert.equal(f.receipt().accepted,false);
  assert.equal(f.receipt().outcome,mode==="throw"?"uncertain":"response_received");
  assert.equal(f.events.filter(x=>x==="http").length,1);assert.equal(f.calls.directory.length,0);
 }
});
test("D4C2 unverified receipt never exposes plan, generation data or estimate as actual cost",async()=>{
 const f=liveFixture();f.ledger.record=async()=>false;
 const r=await planWithControlledGateway(f.request,scope,{enabled:true,env:f.env,key,ledger:f.ledger,transport:f.deps.transport,
  approvedSyntheticPacketDigest:f.digest,reviewInputDigest:"a".repeat(64),revalidate:async()=>true});
 assert.equal(r.status,"settlement_unverified");assert.equal(r.plan,null);assert.equal(r.generationId,null);assert.equal(r.costMicrousd,null);
 assert.equal(r.actualCostState,"requires_provider_reconciliation");
});
test("D4C2 clarification stays a bounded typed question, no lookup or execution",async()=>{
 const f=liveFixture({output:clarify("thickness")});
 assert.deepEqual(await f.service.preview(f.raw),{status:"needs_clarification",field:"thickness"});
 assert.equal(f.calls.directory.length,0);assert.equal(f.events.includes("consume"),false);
});
test("D4C2 split strategy fixture preserves all lines and uses actual D3 reader evidence",async()=>{
 const f=liveFixture({split:true}),p=await f.service.preview(f.raw);assert.equal(p.status,"waiting_review");
 const r=await f.service.confirm(f.raw,p.review);assert.equal(r.status,"ready_for_review");
 assert.equal(r.strategy.singleCompanyCandidates.length,0);assert.equal(r.strategy.splitVerificationCandidates.length,2);
 assert.equal(r.strategy.uncoveredLineIds.length,0);assert.equal(r.strategy.availabilityConfirmed,false);
});
test("D4C2 SQL adapter uses fixed parameterized operations; unexpected driver results fail closed",async()=>{
 const queries=[];let reply=[{value:true}];const ledger=createCommittedPlannerLedger(async(sql,params)=>{queries.push({sql,params});return reply;});
 const req={scope,id:uid(7),planDigest:"a".repeat(64),credentialBinding:"b".repeat(64)};
 assert.equal(await ledger.consumeReview(req),true);assert.match(queries[0].sql,/consume_review\(\$1::uuid,\$2::uuid,\$3::uuid,\$4::text,\$5::text\)/);
 assert.deepEqual(queries[0].params,[req.id,scope.organizationId,scope.userId,req.planDigest,req.credentialBinding]);
 reply=[{value:"true"}];assert.equal(await ledger.consumeReview(req),false);
 reply=[];await assert.rejects(ledger.consumeReview(req),/ledger_response_invalid/);
});
test("D4C2 live adapter mounted only through exact staging configuration and authenticated server actions",()=>{
 const auth=read("../lib/super-ai1-authenticated-generative-planner.ts"),hook=read("../components/use-super-ai1-industrial-conversation.ts"),
 builder=read("../components/buyer-distinta-builder.tsx"),page=read("../app/(italian)/(workspace)/rfq-hub/distinta/page.tsx");
 assert.match(auth,/createWorkspaceKnowledgeReaders\(true\)/);assert.match(auth,/SUPER_AI1_GENERATIVE_GATEWAY_KEY/);
 assert.doesNotMatch(auth,/service_role|AI_GATEWAY_API_KEY|VERCEL_OIDC_TOKEN/);
 assert.match(hook,/generative\.confirm\(p\.input,p\.review\)/);assert.match(hook,/p\.revision!==revision/);
 assert.match(builder,/generative:industrialCoverageEnabled\?generativeActions:undefined/);
 assert.match(page,/generativeActions=\{hostedGenerativePilotAllowed\(context\)\?/);
 const actions=read("../app/(italian)/(workspace)/rfq-hub/distinta/generative-plan-actions.ts");
 assert.match(actions,/createWorkspaceKnowledgeReaders\(true\)\.readScope\(\)/);
 assert.match(actions,/hostedGenerativePilotAllowed\(s\.scope\)/);
 assert.match(actions,/createAuthenticatedGenerativePlanner\(query\)/);
 assert.doesNotMatch(actions,/service_role|AI_GATEWAY_API_KEY|VERCEL_OIDC_TOKEN/);
});
