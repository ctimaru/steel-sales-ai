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
test("offline-only default, no provider or data calls on disabled or production",async()=>{
 const f=fixture();f.runtime.enabled=false;noData(await f.run(),"disabled");assert.equal(f.calls.planner,0);assert.equal(f.calls.scope,0);
 const old=process.env.VERCEL_ENV;
 try{process.env.VERCEL_ENV="production";f.runtime.enabled=true;noData(await f.run(),"disabled");assert.equal(f.calls.scope,0);}
 finally{if(old===undefined)delete process.env.VERCEL_ENV;else process.env.VERCEL_ENV=old;}
});
test("reject non-canonical input, extra private fields and unsupported territories before planner",async()=>{
 const f=fixture();
 for(const x of [{...input(),organizationId:uid(9)},input([row("private-A",{note:"confidential"})]),input([row("private-A",{grade:"S355"})]),input([]),input([row()],"US"),{...input(),objective:"x".repeat(1001)}]){
  noData(await f.run(x),"invalid_input");
 }
 assert.equal(f.calls.planner,0);assert.equal(f.calls.scope,0);
});
test("one minimized planner request, explicit plan approval, real D.1/D.3 composition and evidence-only candidate strategy",async()=>{
 const f=fixture(),x=input(),original=JSON.stringify(x),r=await f.run(x);
 assert.equal(r.status,"ready_for_review");assert.equal(r.plannerCalls,1);assert.equal(f.calls.planner,1);assert.equal(f.calls.approval,1);
 assert.equal(f.calls.directory.length,2);assert.equal(r.stepsConsumed,4);assert.equal(r.calculation.totals.meters,580);
 assert.equal(r.calculation.comparison.originalWallMm,6);assert.equal(r.calculation.comparison.alternativeWallMm,8);
 assert.equal(r.calculation.comparison.original.meters,r.calculation.comparison.alternative.meters);
 assert.ok(r.calculation.comparison.alternative.tonnes>r.calculation.comparison.original.tonnes);
 assert.equal(r.calculation.comparison.applied,false);assert.equal(r.calculation.comparison.technicalEquivalenceConfirmed,false);assert.equal(r.calculation.comparison.alternativeEvidenceChecked,false);
 assert.equal(JSON.stringify(x),original);assert.equal(r.coverage.reasoning.totals.alternativeIncluded,false);
 assert.deepEqual(r.strategy.singleCompanyCandidates.map(c=>c.companyId),[uid(10)]);
 assert.ok(r.strategy.singleCompanyCandidates[0].lines.every(l=>l.level==="atomic_candidate"&&l.sourceIds.length>0));
 assert.ok(!JSON.stringify(r.strategy).includes(uid(12)));assert.deepEqual(r.strategy.uncoveredLineIds,[]);
 assert.equal(r.strategy.availabilityConfirmed,false);assert.equal(r.strategy.marketExhausted,false);assert.equal(r.strategy.recipientSelectionAuthorized,false);
 assert.equal(r.paidInferenceAuthorized,false);assert.equal(r.dispatchAuthorized,false);
 assert.deepEqual(f.state.request.allowedTools,tools);assert.equal(f.state.request.rows[0].row,1);
 assert.doesNotMatch(JSON.stringify(f.state.request),/private-A|private-B|organizationId|userId|sourceUrl|targetEurT|mandate/);
 assert.equal(r.preview.digest,f.state.preview.digest);
});
test("partial candidate union is a verification sequence with exact source provenance, not a recipient list",async()=>{
 const f=fixture({split:true}),r=await f.run();
 assert.equal(r.status,"ready_for_review");assert.deepEqual(r.strategy.singleCompanyCandidates,[]);
 assert.deepEqual(r.strategy.splitVerificationCandidates.map(c=>c.companyId),[uid(10),uid(11)]);
 assert.deepEqual(r.strategy.uncoveredLineIds,[]);
 for(const c of r.strategy.splitVerificationCandidates)for(const l of c.lines){
  const ev=r.coverage.reasoning.items.find(i=>i.id===l.id).original.evidence;
  assert.ok(l.sourceIds.every(id=>ev.sources.some(s=>s.id===id&&s.companyId===c.companyId)));
 }
 assert.equal(r.strategy.verificationRequired,true);
});
test("unknown, duplicate, reordered, injected and write tools rejected",async()=>{
 const f=fixture();
 for(const output of ["not json",plan([{tool:"send_rfq"}]),plan([find]),plan([calc(),find,find]),plan([calc(),{tool:"find_industrial_evidence",country:"RO"}]),plan([calc(),find,{tool:"prepare_rfq_preview"}]),
 JSON.stringify({version,kind:"plan",steps:[calc()],answer:"Guaranteed in stock"}),plan([calc({row:3,wallMm:8})]),plan([calc({row:1,wallMm:8,companyId:uid(10)})]),"x".repeat(2049)]){
  f.state.output=output;noData(await f.run(),"invalid_plan");
 }
 assert.equal(f.calls.directory.length,0);assert.equal(f.calls.approval,0);
});
test("missing country is not implicitly Italy; model clarification uses enum, no network search",async()=>{
 const f=fixture({output:clarify("country")});const r=await f.run(input([row()],null));
 noData(r,"needs_clarification");assert.equal(r.clarification,"country");assert.equal(f.state.request.country,null);
 assert.deepEqual(f.state.request.allowedTools,["propose_distinta"]);
 f.state.output=plan([calc(),find]);noData(await f.run(input([row()],null)),"invalid_plan");
 f.state.output=plan([calc()]);const result=await f.run(input([row()],null,"en"));
 assert.equal(result.status,"ready_for_review");assert.equal(result.calculation.totals.meters,480);assert.equal(result.coverage,null);assert.equal(result.stepsConsumed,1);
 assert.equal(f.calls.directory.length,0);assert.equal(f.calls.access,0);
});
test("invalid geometry and same wall cannot produce an alternative or query suppliers",async()=>{
 const f=fixture();
 for(const wallMm of [6,100,200]){f.state.output=plan([calc({row:1,wallMm}),find,suggest]);noData(await f.run(),"needs_clarification");}
 assert.equal(f.calls.approval,0);assert.equal(f.calls.directory.length,0);
});
test("model output does not approve execution; exact fresh digest is required",async()=>{
 const f=fixture();delete f.runtime.approveFixture;
 const p=await f.run();noData(p,"waiting_review");assert.match(p.preview.digest,/^[0-9a-f]{64}$/);assert.equal(f.calls.directory.length,0);
 f.runtime.approveFixture=async()=>p.preview.digest;
 const q=await f.run();noData(q,"waiting_review");assert.notEqual(q.preview.digest,p.preview.digest);assert.equal(f.calls.directory.length,0);
 f.runtime.approveFixture=async preview=>{preview.plan.steps[0].comparison.wallMm=10;return preview.digest;};
 const r=await f.run();assert.equal(r.status,"ready_for_review");assert.equal(r.calculation.comparison.alternativeWallMm,8);
});
test("no role, inactive mandate or foreign current session before planner denies all data",async()=>{
 for(const change of [f=>{f.state.auth.authority.active=false;},f=>{f.state.auth.mandate.revoked=true;},f=>{f.state.actor.userId=uid(99);},f=>{f.state.auth.mandate.expiresAtMs=Date.now()-1;}]){
  const f=fixture();change(f);noData(await f.run(),"blocked");assert.equal(f.calls.planner,0);assert.equal(f.calls.directory.length,0);
 }
});
test("session changes after planner or mandate changes after approval stop before directory",async()=>{
 for(const at of ["planner","approval"]){
  const f=fixture();
  if(at==="planner"){const base=f.runtime.fixturePlanner;f.runtime.fixturePlanner=async(...a)=>{const v=await base(...a);f.state.actor.organizationId=uid(99);return v;};}
  else {const base=f.runtime.approveFixture;f.runtime.approveFixture=async(...a)=>{const v=await base(...a);f.state.auth.mandate.id=uid(99);return v;};}
  noData(await f.run(),"blocked");assert.equal(f.calls.directory.length,0);
 }
});
test("actual PRO denial or uncertainty before approval is never an empty supplier market",async()=>{
 for(const [access,status] of [[{italy:false,europe:true},"blocked"],[null,"unavailable"]]){
  const f=fixture();f.state.access=access;noData(await f.run(),status);assert.equal(f.calls.approval,0);assert.equal(f.calls.directory.length,0);
 }
});
test("authority cannot add model tools or expand initial mission cap after planning",async()=>{
 const f=fixture({capacity:3}),base=f.runtime.fixturePlanner;
 f.runtime.fixturePlanner=async(...a)=>{const out=await base(...a);f.state.auth.authority.remainingSteps=5;f.state.auth.mandate.maxSteps=5;return out;};
 const r=await f.run();assert.equal(r.status,"ready_for_review");assert.equal(r.stepsConsumed,3);assert.equal(f.calls.directory.length,1);assert.deepEqual(r.strategy.unsearchedLineIds,["private-B"]);
 const limited=fixture({capacity:2});noData(await limited.run(),"invalid_plan");assert.deepEqual(limited.state.request.allowedTools,["propose_distinta","find_industrial_evidence"]);assert.equal(limited.calls.directory.length,0);
});
test("reserve one slot for strategy, original-first and deduplication across a larger bill",async()=>{
 const f=fixture(),rows=[row(),row("private-copy"),square,row("private-C",{description:"Tubo rettangolare 250x100x8"}),row("private-D",{description:"Tubo rettangolare 300x200x10"}),row("private-E",{description:"Tubo rettangolare 400x200x12"})];
 const r=await f.run(input(rows));assert.equal(r.status,"ready_for_review");assert.equal(r.stepsConsumed,5);assert.equal(f.calls.directory.length,3);
 assert.deepEqual(r.strategy.unsearchedLineIds,["private-D","private-E"]);
 assert.deepEqual(r.strategy.uncoveredLineIds,["private-D","private-E"]);
 assert.equal(r.calculation.rows.length,6);assert.equal(r.strategy.singleCompanyCandidates.length,0);
});
test("revoked tools or changed territory during evidence stops all earlier outputs",async()=>{
 const f=fixture(),base=f.readers.readClaims;
 f.readers.readClaims=async(...a)=>{const v=await base(...a);f.state.auth.authority.allowedTools=f.state.auth.authority.allowedTools.filter(t=>t!=="suggest_suppliers");return v;};
 noData(await f.run(),"blocked");assert.equal(f.calls.catalog,0);
 const g=fixture(),other=g.readers.readCatalogs;
 g.readers.readCatalogs=async(...a)=>{const v=await other(...a);g.state.access.italy=false;return v;};
 noData(await g.run(),"blocked");assert.equal(g.calls.directory.length,1);
});
test("unavailable evidence is distinct from absence, strategy only covers observed rows",async()=>{
 const f=fixture(),base=f.readers.readDirectory;
 f.readers.readDirectory=async(...a)=>{const d=await base(...a);return f.calls.directory.length===2?null:d;};
 const r=await f.run();assert.equal(r.status,"ready_for_review");assert.deepEqual(r.strategy.unavailableLineIds,["private-B"]);assert.deepEqual(r.strategy.uncoveredLineIds,["private-B"]);
 assert.equal(r.strategy.singleCompanyCandidates.length,0);assert.equal(r.strategy.marketExhausted,false);
});
test("Europe uses actual EU entitlement and never Italy catalogue reader",async()=>{
 const f=fixture({country:"RO"});f.state.access.italy=false;
 const r=await f.run();assert.equal(r.status,"ready_for_review");assert.equal(f.calls.catalog,0);
 assert.ok(r.coverage.lookups.every(l=>l.status==="ready"&&l.mode==="europe_directory_page"));
});
test("provider exception is not retried and no authority or source leak",async()=>{
 const f=fixture();f.runtime.fixturePlanner=async()=>{f.calls.planner++;throw new Error("private provider error");};
 const r=await f.run();noData(r,"unavailable");assert.equal(r.plannerCalls,1);assert.equal(f.calls.planner,1);assert.doesNotMatch(JSON.stringify(r),/private provider error/);assert.equal(f.calls.directory.length,0);
});
test("bounded planner wait aborts on deadline, no second call or late read",async()=>{
 const f=fixture();f.state.auth.mandate.expiresAtMs=Date.now()+250;
 let signal;
 f.runtime.fixturePlanner=async(_request,s)=>{f.calls.planner++;signal=s;return new Promise(()=>{});};
 const r=await f.run();noData(r,"unavailable");assert.equal(r.plannerCalls,1);assert.equal(signal.aborted,true);assert.equal(f.calls.directory.length,0);
});
test("strict plan decoder and fixture-only server boundary do not expose live providers or writers",()=>{
 assert.equal(decode(clarify("send_rfq"),2,"IT",tools),null);
 assert.equal(decode(plan([calc(),suggest]),2,"IT",tools),null);
 const s=read("../lib/super-ai1-generative-orchestration.ts");
 assert.match(s,/import "server-only"/);assert.match(s,/runtime\?\.mode!=="offline_fixture"/);assert.match(s,/integrateSupplierCoverage\(input\.batch/);
 assert.doesNotMatch(s,/"use server"|fetch\(|service_role|AI_GATEWAY_API_KEY|\.insert\(|\.upsert\(|\.delete\(/);
});

test("reviewed private document flows through planner, supplier evidence and canonical RFQ export",async()=>{
 const guidance=compile("buyer-tube-guidance",{"@/lib/international-tube-mass":mass});
 const intake=compile("rfq-ai-intake-contract",{"@/lib/buyer-distinta":buyer,"@/lib/buyer-tube-guidance":guidance});
 const adapter=compile("rfq-ai-parser-v4-adapter",{"@/lib/rfq-ai-intake-contract":intake});
 const {preparePrivateDocumentIntake}=await import(compile("super-ai1-private-document",{"@/lib/rfq-ai-parser-v4-adapter":adapter}));
 const {projectCoverageDraft}=await import(contract);
 const {calculateBuyerDistintaLine,buildBuyerDistintaPlainText}=await import(buyer);
 const now=Date.now(),sourceId=uid(90);
 const receipt={...scope,contract:"super-ai1-private-document-v1",sourceId,documentSha256:"a".repeat(64),parserSha256:"a".repeat(64),state:"ready",purpose:"distinta",intent:"buyer_request",observedAt:new Date(now-1000).toISOString(),expiresAt:new Date(now+60000).toISOString(),locators:[{kind:"pdf_page",page:2}],observations:[{source_text:"40 pz tubo 200x100x6, 12m, EN 10219 S355J2H",width_mm:200,height_mm:100,thickness_mm:6,standard:"EN 10219",grade:"S355J2H",quantity:40,quantity_unit:"PZ",length_mm:12000,item_role:"requested",confidence:0.98,metadata:{parser_contract_version:"v4",validation:{status:"valid"}}}]};
 const imported=preparePrivateDocumentIntake(scope,sourceId,receipt,now);
 assert.equal(imported.status,"ready_for_review");
 const candidate=imported.batch.candidates[0];
 assert.equal(candidate.approvalState,"pending_human_review");
 // The operator's reviewed candidate is passed through the same projection as the UI.
 const reviewed={...candidate.proposedLine,id:"reviewed-private-line",note:"Internal document note",targetEurT:"900"};
 const projected=projectCoverageDraft([reviewed],"IT","it");
 const original=JSON.stringify(reviewed);
 const f=fixture();
 const request={objective:"Confronta spessore 8 mm e cerca produttori",rows:projected.rows,country:"IT",locale:"it"};
 const result=await run(request,f.runtime);
 assert.equal(result.status,"ready_for_review");
 assert.equal(result.calculation.rows[0].id,reviewed.id);
 assert.equal(result.calculation.totals.meters,480);
 assert.equal(result.calculation.comparison.applied,false);
 assert.equal(result.strategy.singleCompanyCandidates[0].companyId,uid(10));
 assert.equal(result.strategy.availabilityConfirmed,false);
 assert.equal(result.dispatchAuthorized,false);
 assert.equal(result.paidInferenceAuthorized,false);
 assert.equal(JSON.stringify(reviewed),original);
 assert.doesNotMatch(JSON.stringify(projected),/Internal document note|targetEurT/);
 const exported=buildBuyerDistintaPlainText("Synthetic RFQ",[calculateBuyerDistintaLine({...reviewed,note:""})],undefined,false);
 assert.match(exported,/EN 10219/);assert.match(exported,/S355J2H/);
 assert.match(exported,/40/);assert.match(exported,/480/);
 assert.doesNotMatch(exported,/Target|900|Internal document note/);
 assert.equal(preparePrivateDocumentIntake({...scope,userId:uid(99)},sourceId,receipt,now).batch,null);
 assert.equal(preparePrivateDocumentIntake(scope,sourceId,{...receipt,intent:"supplier_quote"},now).batch,null);
});
