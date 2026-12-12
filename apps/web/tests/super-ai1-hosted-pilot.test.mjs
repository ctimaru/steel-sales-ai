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

const driverUrl=url(lib("super-ai1-postgres-driver").replace('import "server-only";',"")
 .replace('"postgres"',JSON.stringify(import.meta.resolve("postgres")))
 .replace('"./super-ai1-committed-planner-ledger"',JSON.stringify(ledgerLib)));
const driver=await import(driverUrl);
const hostedUrl=url(lib("super-ai1-hosted-generative-pilot").replace('import "server-only";',"")
 .replace('"./super-ai1-industrial-chat-pilot"',JSON.stringify(pilot))
 .replace('"./super-ai1-postgres-driver"',JSON.stringify(driverUrl))
 .replace('"./super-ai1-generative-plan"',JSON.stringify(planLib))
 .replace('"./super-ai1-controlled-gateway"',JSON.stringify(gateway)));
const hosted=await import(hostedUrl);
const {PLANNER_SQL}=await import(ledgerLib);
const packet=hosted.syntheticPlannerDigest();
const env={VERCEL_ENV:"preview",NEXT_PUBLIC_SUPABASE_URL:"https://lwrrrphakpbjhbzljqhn.supabase.co",
 SUPER_AI1_GENERATIVE_PILOT:"1",SUPER_AI1_INDUSTRIAL_CHAT_ENABLED:"1",SUPER_AI1_INDUSTRIAL_CHAT_ACTORS:scope.organizationId+":"+scope.userId,
 SUPER_AI1_GENERATIVE_ACTOR:scope.organizationId+":"+scope.userId,SUPER_AI1_GENERATIVE_GATEWAY_KEY:"synthetic-gateway-test-key-000000000",
 SUPER_AI1_GENERATIVE_SYNTHETIC_PACKET_SHA256:packet,
 SUPER_AI1_GENERATIVE_DB_HOST:"aws-0-eu-west-3.pooler.supabase.com",
 SUPER_AI1_GENERATIVE_DB_PASSWORD:"synthetic-db-test-password-00000000000",
 SUPER_AI1_GENERATIVE_DB_CA_PEM:"-----BEGIN CERTIFICATE-----\n"+"A".repeat(100)+"\n-----END CERTIFICATE-----"};
test("D4C2B exact staged DB config and dedicated role, no production or owner fallback",()=>{
 assert.equal(driver.plannerDatabaseConfig(env).username,"sss_super_ai1_runtime.lwrrrphakpbjhbzljqhn");
 assert.equal(driver.plannerDatabaseConfig({...env,SUPER_AI1_GENERATIVE_DB_HOST:"db.lwrrrphakpbjhbzljqhn.supabase.co"}).username,"sss_super_ai1_runtime");
 for(const bad of [{VERCEL_ENV:"production"},{VERCEL_ENV:undefined},{NEXT_PUBLIC_SUPABASE_URL:"https://ecrafjdummcdfycznitx.supabase.co"},
  {SUPER_AI1_GENERATIVE_DB_HOST:"db.ecrafjdummcdfycznitx.supabase.co"},{SUPER_AI1_GENERATIVE_DB_HOST:"aws-0-eu-west-3.pooler.supabase.com.evil.test"},
  {SUPER_AI1_GENERATIVE_DB_PASSWORD:""},{SUPER_AI1_GENERATIVE_DB_CA_PEM:""},{SUPER_AI1_GENERATIVE_PILOT:"0"}]){
  assert.equal(driver.createStagingPlannerQuery({...env,...bad}),null);
 }
});
test("D4C2B page gate only exact reviewed synthetic packet, dedicated actor, role and complete configuration",()=>{
 assert.equal(hosted.hostedGenerativePilotAllowed({...scope,role:"member"},env),true);
 assert.equal(hosted.hostedGenerativePilotAllowed({...scope,role:"viewer"},env),false);
 assert.equal(hosted.hostedGenerativePilotAllowed({...scope,userId:uid(91)},env),false);
 assert.equal(hosted.hostedGenerativePilotAllowed(scope,{...env,SUPER_AI1_GENERATIVE_SYNTHETIC_PACKET_SHA256:"0".repeat(64)}),false);
 assert.equal(hosted.hostedGenerativePilotAllowed(scope,{...env,SUPER_AI1_GENERATIVE_GATEWAY_KEY:""}),false);
 assert.match(packet,/^[a-f0-9]{64}$/);
 const parsed=normalizeGenerativeInput(hosted.syntheticPlannerCase());
 assert.equal(parsed.ok,true);assert.equal(parsed.input.batch.items.length,2);
 const req=plannerRequest(parsed.input,tools);
 assert.equal(packet,plannerPacketDigest(req));assert.doesNotMatch(JSON.stringify(req),/pilot-A|pilot-B/);
 console.log("SUPER_AI1_D4C2B_SYNTHETIC_PACKET_SHA256="+packet);
});
test("V1 deterministic admission never substitutes for generative or private PDF pilot permission",async()=>{
 const {industrialChatV1Allowed}=await import(pilot);
 const {privatePdfPilotAllowed}=await import(compile("super-ai1-private-pdf-pilot"));
 const actor={...scope,role:"member"},pair=scope.organizationId+":"+scope.userId;
 const v1={...env,SUPER_AI1_V1_ENABLED:"1",SUPER_AI1_V1_ACTORS:pair};
 const prod={...v1,VERCEL_ENV:"production",NEXT_PUBLIC_SUPABASE_URL:"https://ecrafjdummcdfycznitx.supabase.co",SUPER_AI1_PRIVATE_PDF_ENABLED:"1",NEXT_PUBLIC_SUPER_AI1_PRIVATE_PDF_ENABLED:"1",SUPER_AI1_PRIVATE_PDF_PILOT_ACTORS:pair};
 assert.equal(industrialChatV1Allowed(actor,prod),true);
 assert.equal(hosted.hostedGenerativePilotAllowed(actor,prod),false);
 assert.equal(privatePdfPilotAllowed(actor,prod),false);
 assert.equal(driver.createStagingPlannerQuery(prod),null);
 const preview={...v1,SUPER_AI1_INDUSTRIAL_CHAT_ENABLED:"0",SUPER_AI1_PRIVATE_PDF_ENABLED:"0"};
 assert.equal(industrialChatV1Allowed(actor,preview),true);
 assert.equal(hosted.hostedGenerativePilotAllowed(actor,preview),false);
 assert.equal(privatePdfPilotAllowed(actor,preview),false);
});
test("D4C2B arbitrary SQL and malformed parameters rejected before any connection",async()=>{
 let opens=0;const query=driver.committedPlannerPostgresQuery(()=>{opens++;throw Error("unreachable");});
 await assert.rejects(query("select * from auth.users",[]),/planner_statement_denied/);
 await assert.rejects(query(PLANNER_SQL.reserve,[1]),/planner_statement_denied/);
 await assert.rejects(query(PLANNER_SQL.consume,[1,2,3,4,"x".repeat(257)]),/planner_statement_denied/);
 assert.equal(opens,0);
});
test("D4C2B driver checks actual runtime metadata and returns only after committed transaction",async()=>{
 const events=[];
 const tx={unsafe:async(s,params)=>{
  events.push(s);
  if(s.includes("runtime_context"))return [{value:{target:"lwrrrphakpbjhbzljqhn",actor:"sss_super_ai1_runtime",safe:true}}];
  if(s===PLANNER_SQL.consume){assert.deepEqual(params,["a","b","c","d","e"]);return [{value:true}];}
  return [];
 }};
 const query=driver.committedPlannerPostgresQuery(()=>({
  begin:async(mode,fn)=>{assert.equal(mode,"isolation level read committed");events.push("begin");const v=await fn(tx);events.push("commit");return v;},
  end:async()=>events.push("end")
 }));
 assert.deepEqual(await query(PLANNER_SQL.consume,["a","b","c","d","e"]),[{value:true}]);
 assert.deepEqual(events.slice(-3),[PLANNER_SQL.consume,"commit","end"]);
 const denied=driver.committedPlannerPostgresQuery(()=>({
  begin:async(_mode,fn)=>fn({unsafe:async s=>s.includes("runtime_context")?[{value:{target:"production",actor:"postgres",safe:false}}]:[]}),
  end:async()=>{}
 }));
 await assert.rejects(denied(PLANNER_SQL.consume,["a","b","c","d","e"]),/planner_database_unavailable/);
 const ambiguous=driver.committedPlannerPostgresQuery(()=>({
  begin:async(_mode,fn)=>{await fn(tx);throw Error("commit unknown secret");},end:async()=>{}
 }));
 await assert.rejects(ambiguous(PLANNER_SQL.consume,["a","b","c","d","e"]),e=>e.message==="planner_database_unavailable");
});
