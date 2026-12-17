import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
const pilot=compile("super-ai1-industrial-chat-pilot");
const {projectCoverageDraft:project,normalizeCoverageDraft:normalize,normalizeExploratoryCoverageDraft:normalizeExploratory}=await import(contract);
const {industrialChatPilotAllowed:allowed,industrialChatPilotConfigured:configured,industrialChatV1Allowed:v1Allowed,industrialChatV1Configured:v1Configured,industrialChatAccessAllowed:accessAllowed,industrialChatAccessConfigured:accessConfigured}=await import(pilot);
const uid=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const row=(id="A",patch={})=>({id,description:"Tubo rettangolare 200 × 100 × 6 mm",standard:"EN 10219",grade:"S355J2H",quantityMode:"bars",quantity:"40",barLengthM:"12",...patch});
const input=(rows=[row()],country="IT",locale="it")=>({country,locale,rows});
test("canonical reviewed rows are projected without private prices, notes, finish, attachments or entered weight",()=>{
 const l={...row(),note:"private note",finish:"private",targetEurT:"900",weightKgM:"27",sourceDocument:"private"};
 const x=project([l],"IT","it");assert.deepEqual(x,input());assert.doesNotMatch(JSON.stringify(x),/private|900|weightKgM/);
 const n=normalize(x);assert.equal(n.ok,true);assert.deepEqual(n.batch.items[0].spec,{standard:"EN 10219",grade:"S355J2H",shape:"RHS",mm:[200,100,6]});assert.equal(n.batch.items[0].quantity.value,40);assert.equal(n.batch.items[0].barLengthM,12);
});
test("explicit CHS, SHS, RHS and mixed units support Italian and English canonical descriptions",()=>{
 const n=normalize(input([row("A",{description:"Tubo tondo Ø 168,3 × 6,3 mm",quantityMode:"tonnes",quantity:"2,5",barLengthM:""}),row("B",{description:"SHS 100 x 100 x 5",quantityMode:"meters",quantity:"100",barLengthM:"12"}),row("C",{description:"rectangular tube 100 x 200 x 6",standard:"EN10210-1"})],"RO","en"));
 assert.equal(n.ok,true);assert.equal(n.batch.locale,"en-GB");assert.deepEqual(n.batch.items.map(i=>i.spec.shape),["CHS","SHS","RHS"]);assert.deepEqual(n.batch.items[0].spec.mm,[168.3,6.3]);assert.equal(n.batch.items[0].barLengthM,null);assert.equal(n.batch.items[1].barLengthM,null);assert.equal(n.batch.items[2].spec.standard,"EN 10210-1");assert.deepEqual(n.batch.items[2].spec.mm,[200,100,6]);
});
test("ambiguous dimensions, free prose, missing length or grade are not silently converted",()=>{
 for(const patch of [{description:"100 x 5"},{description:"Tubo quadro 100x80x5"},{description:"200x100x6 oppure 200x100x8"},{description:"200x100x6 12 m"},{description:"Tubo tondo Ø 168,300 x 6 mm"},{quantity:"1.000"},{quantity:"2,5"},{barLengthM:""},{grade:"S355"},{standard:"ASTM A500"},{quantityMode:"tons"}]){
   const n=normalize(input([row("A",patch),row("B")]));assert.deepEqual(n,{ok:false,reason:"review_lines",rows:[1]},JSON.stringify(patch));
 }
});
test("strict request rejects injected authority, duplicate IDs, foreign fields, unsupported country and oversized bill",()=>{
 assert.equal(normalize({...input(),organizationId:uid(1)}).reason,"invalid_input");
 assert.equal(normalize(input([row("A",{targetEurT:"900"})])).reason,"review_lines");
 assert.deepEqual(normalize(input([row(),row()])),{ok:false,reason:"review_lines",rows:[2]});
 assert.equal(normalize(input([row()],"US")).reason,"invalid_input");
 assert.equal(normalize(input(Array.from({length:13},(_,i)=>row("R"+i)))).reason,"line_limit");
 assert.equal(normalize(input([])).reason,"line_limit");
});
const envFor=(scope,patch={})=>({SUPER_AI1_INDUSTRIAL_CHAT_ENABLED:"1",NEXT_PUBLIC_SUPABASE_URL:"http://127.0.0.1:54321",SUPER_AI1_INDUSTRIAL_CHAT_ACTORS:scope.organizationId+":"+scope.userId,...patch});
test("pilot is isolated, default off and fail-closed for malformed actor pair lists",()=>{
 const s={organizationId:uid(1),userId:uid(2),role:"admin"},env=envFor(s);
 assert.equal(allowed(s,env),true);assert.equal(configured(env),true);
 assert.equal(allowed({...s,role:"viewer"},env),false);assert.equal(allowed({...s,role:"unknown"},env),false);assert.equal(allowed({...s,userId:uid(3)},env),false);
 for(const patch of [{SUPER_AI1_INDUSTRIAL_CHAT_ENABLED:"0"},{VERCEL_ENV:"production"},{NEXT_PUBLIC_SUPABASE_URL:"https://production.example.test"},{SUPER_AI1_INDUSTRIAL_CHAT_ACTORS:"*"},{SUPER_AI1_INDUSTRIAL_CHAT_ACTORS:env.SUPER_AI1_INDUSTRIAL_CHAT_ACTORS+","+env.SUPER_AI1_INDUSTRIAL_CHAT_ACTORS}]){assert.equal(configured({...env,...patch}),false);assert.equal(allowed(s,{...env,...patch}),false);}
});

const v1Env=(scope,patch={})=>({SUPER_AI1_V1_ENABLED:"1",SUPER_AI1_V1_ACTORS:scope.organizationId+":"+scope.userId,VERCEL_ENV:"production",NEXT_PUBLIC_SUPABASE_URL:"https://ecrafjdummcdfycznitx.supabase.co",...patch});
test("V1 admission is default-off, exact-target, exact-actor and explicit-write-role only",()=>{
 const s={organizationId:uid(1),userId:uid(2),role:"admin"},e=v1Env(s);
 assert.equal(v1Configured({}),false);assert.equal(v1Allowed(s,{}),false);
 assert.equal(v1Configured(e),true);assert.equal(v1Allowed(s,e),true);assert.equal(accessAllowed(s,e),true);assert.equal(accessConfigured(e),true);
 assert.equal(v1Allowed({...s,role:"member"},e),true);
 for(const bad of [{role:undefined},{role:"viewer"},{role:"unknown"},{organizationId:uid(8)},{userId:uid(9)}])assert.equal(v1Allowed({...s,...bad},e),false);
 for(const bad of [{SUPER_AI1_V1_ENABLED:"0"},{SUPER_AI1_V1_ENABLED:"true"},{VERCEL_ENV:undefined},{VERCEL_ENV:"development"},{VERCEL_ENV:"preview"},{NEXT_PUBLIC_SUPABASE_URL:"https://lwrrrphakpbjhbzljqhn.supabase.co"},{NEXT_PUBLIC_SUPABASE_URL:"http://127.0.0.1:54321"},{NEXT_PUBLIC_SUPABASE_URL:e.NEXT_PUBLIC_SUPABASE_URL+".example.test"},{SUPER_AI1_V1_ACTORS:"*"},{SUPER_AI1_V1_ACTORS:""},{SUPER_AI1_V1_ACTORS:e.SUPER_AI1_V1_ACTORS+","+e.SUPER_AI1_V1_ACTORS},{SUPER_AI1_V1_ACTORS:Array.from({length:11},(_,i)=>uid(i+50)+":"+uid(i+80)).join(",")}]) {
   assert.equal(v1Configured({...e,...bad}),false);assert.equal(v1Allowed(s,{...e,...bad}),false);
 }
 const preview={...e,VERCEL_ENV:"preview",NEXT_PUBLIC_SUPABASE_URL:"https://lwrrrphakpbjhbzljqhn.supabase.co"};
 assert.equal(v1Allowed(s,preview),true);
 assert.equal(allowed(s,{...envFor(s),...e}),false);
 assert.equal(allowed(s,preview),false);
 assert.equal(v1Allowed(s,envFor(s)),false);
});

// Actual server composition, with mocked canonical Supabase/Auth readers.
// No hosted authentication, no fixture credentials, no network/AI calls.
const names=["createClient","isNetworkFrontendEnabled","isSupportedNetworkCountry","getNetworkProAccess","getNetworkProScopedDirectory","getProducerFilteredDirectory","getProducerTechnicalClaims","getNetworkProducerCatalogLinks"];
const bridge=url(names.map(n=>"export const "+n+"=(...a)=>globalThis.__sssD4Fixture."+n+"(...a);").join("\n"));
const serverB2=url(lib("super-ai1-knowledge-server").replace('import "server-only";',"").replace(/"@\/lib\/[^"\n]+"/g,JSON.stringify(bridge)).replace('"./super-ai1-knowledge-retrieval"',JSON.stringify(knowledge)));
const runner=url(lib("super-ai1-chat-coverage-server").replace('import "server-only";',"").replace('"./super-ai1-knowledge-server"',JSON.stringify(serverB2)).replace('"./super-ai1-industrial-chat-pilot"',JSON.stringify(pilot)).replace('"./super-ai1-chat-coverage-input"',JSON.stringify(contract)).replace('"./super-ai1-integrated-coverage"',JSON.stringify(integration)).replace('"./super-ai1-knowledge-retrieval"',JSON.stringify(knowledge)));
const {executeIndustrialChatCoverage:execute,executeIndustrialCandidateSearch:explore}=await import(runner);
let serial=100;
function fixture(){
 const scope={organizationId:uid(serial++),userId:uid(serial++)};
 const state={role:"member",user:scope.userId,org:scope.organizationId,active:true,legal:true,network:true,italy:true,europe:true,suspended:false};
 const calls={auth:0,access:0,directory:0,claims:0,catalog:0};
 const db={
  auth:{getUser:async()=>{calls.auth++;return {data:{user:state.user?{id:state.user}:null},error:null};}},
  rpc:async n=>({data:n==="lr5_account_lifecycle_state"?{authenticated:true,access_suspended:!state.active}:{authenticated:true,accepted:state.legal},error:null}),
  from:table=>{assert.ok(["organization_memberships","organizations"].includes(table));const q={select:()=>q,eq:()=>q,then:resolve=>resolve({data:[{organization_id:state.org,is_default:true,status:"active",role:state.role}],error:null}),maybeSingle:async()=>({data:{id:state.org,onboarding_status:state.suspended?"suspended":"active"},error:null})};return q;}
 };
 let country="IT";
 const dir=async(org,c,p)=>{assert.equal(org,scope.organizationId);assert.equal(p,1);country=c;calls.directory++;return {status:"ready",data:{module:"producers",country:c,page:1,limit:2,total:2,items:[{id:uid(10),name:"Synthetic producer",countryCode:c},{id:uid(11),name:"No evidence producer",countryCode:c}]}};};
 const f={
  createClient:async()=>db,isNetworkFrontendEnabled:()=>state.network,isSupportedNetworkCountry:c=>["IT","RO"].includes(c),
  getNetworkProAccess:async org=>{assert.equal(org,scope.organizationId);calls.access++;return {modules:{producers:{italy:state.italy,europe:state.europe}}};},
  getNetworkProScopedDirectory:async a=>dir(a.organizationId,a.country,a.page),
  getProducerFilteredDirectory:async a=>({result:await dir(a.organizationId,"IT",a.page)}),
  getProducerTechnicalClaims:async(org,ids,c)=>{assert.equal(org,scope.organizationId);assert.equal(c,country);assert.deepEqual(ids,[uid(10),uid(11)]);calls.claims++;return [{id:uid(20),companyId:uid(10),productScope:"structural",sourceUrl:"https://example.test/technical",sourceTitle:"Synthetic evidence",observedAt:new Date(Date.now()-10000).toISOString(),rightsStatus:"link_only",evidenceStatus:"first_party_observed",kind:"technical_standard",value:"EN 10219"}];},
  getNetworkProducerCatalogLinks:async()=>{calls.catalog++;return [];}
 };
 globalThis.__sssD4Fixture=f;
 const previous=Object.fromEntries(["SUPER_AI1_INDUSTRIAL_CHAT_ENABLED","NEXT_PUBLIC_SUPABASE_URL","SUPER_AI1_INDUSTRIAL_CHAT_ACTORS","VERCEL_ENV","SUPER_AI1_V1_ENABLED","SUPER_AI1_V1_ACTORS"].map(k=>[k,process.env[k]]));
 delete process.env.SUPER_AI1_V1_ENABLED;delete process.env.SUPER_AI1_V1_ACTORS;
 Object.assign(process.env,envFor(scope,{VERCEL_ENV:"preview"}));
 return {scope,state,calls,f,restore:()=>{for(const [k,v] of Object.entries(previous))if(v===undefined)delete process.env[k];else process.env[k]=v;}};
}
async function withFixture(fn){const f=fixture();try{await fn(f);}finally{f.restore();}}
test("direct action disabled or wrong environment performs no Auth or supplier reads",async()=>withFixture(async f=>{
 process.env.NEXT_PUBLIC_SUPABASE_URL="https://production.example.test";assert.equal((await execute(input())).reason,"disabled");assert.equal(f.calls.auth,0);
 process.env.NEXT_PUBLIC_SUPABASE_URL="http://127.0.0.1:54321";process.env.SUPER_AI1_INDUSTRIAL_CHAT_ENABLED="0";assert.equal((await execute(input())).reason,"disabled");assert.equal(f.calls.auth,0);
}));
test("server action derives the mandate from actual authenticated scope and returns only candidate evidence",async()=>withFixture(async f=>{
 const r=await execute(input([row(),row("B")]));assert.equal(r.ok,true);assert.equal(r.result.reasoning.items.length,2);assert.equal(f.calls.directory,1);assert.equal(r.result.assessments[0].status,"all_lines_candidate_evidence");assert.equal(r.result.dispatchAuthorized,false);
 assert.equal(r.result.reasoning.supplierCoverage[0].allOriginalLinesExactDocumented,false);assert.equal(f.calls.catalog,1);
 assert.equal((await execute(input())).reason,"busy");
}));
test("actual buyer role, active account, legal terms and exact actor are revalidated",async()=>{
 for(const patch of [{role:"viewer"},{role:"unrecognized"},{user:null},{active:false},{legal:false},{suspended:true},{user:uid(999)}])await withFixture(async f=>{Object.assign(f.state,patch);const r=await execute(input());assert.equal(r.ok,false);assert.equal(r.reason,"locked");assert.equal(f.calls.directory,0);});
});
test("no producer PRO is denied and Europe uses distinct entitlement",async()=>{
 await withFixture(async f=>{f.state.italy=false;const r=await execute(input());assert.equal(r.reason,"locked");assert.equal(f.calls.directory,0);});
 await withFixture(async f=>{f.state.italy=false;const r=await execute(input([row()],"RO","en"));assert.equal(r.ok,true);assert.equal(f.calls.catalog,0);});
});
test("role revocation during evidence lookup withholds all results",async()=>withFixture(async f=>{
 const base=f.f.getProducerTechnicalClaims;f.f.getProducerTechnicalClaims=async(...a)=>{const v=await base(...a);f.state.role="viewer";return v;};const r=await execute(input());assert.deepEqual(r,{ok:false,reason:"locked",rows:[]});assert.equal(f.calls.catalog,0);
}));
test("invalid row or supplied tenant never reaches Auth",async()=>withFixture(async f=>{
 assert.equal((await execute({...input(),scope:f.scope})).reason,"invalid_input");assert.equal((await execute(input([row("A",{grade:"S355"})]))).reason,"review_lines");assert.equal(f.calls.auth,0);
}));
const enableV1=f=>Object.assign(process.env,v1Env(f.scope,{SUPER_AI1_INDUSTRIAL_CHAT_ENABLED:"0"}));
test("production V1 deterministic action retains canonical Auth, producer PRO and no-send result",async()=>{
 await withFixture(async f=>{enableV1(f);const r=await execute(input([row(),row("B")]));assert.equal(r.ok,true);assert.equal(r.result.reasoning.items.length,2);assert.equal(r.result.dispatchAuthorized,false);assert.equal(r.result.purchaseAuthorized,false);assert.equal(r.result.trainingAuthorized,false);assert.equal(f.calls.directory,1);});
 for(const patch of [{role:"viewer"},{role:"unrecognized"},{user:null},{active:false},{legal:false},{suspended:true},{user:uid(999)},{org:uid(998)},{italy:false}])await withFixture(async f=>{enableV1(f);Object.assign(f.state,patch);const r=await execute(input());assert.equal(r.ok,false);assert.equal(r.reason,"locked");assert.equal(f.calls.directory,0);});
 await withFixture(async f=>{enableV1(f);f.state.europe=false;const r=await execute(input([row()],"RO","en"));assert.equal(r.reason,"locked");assert.equal(f.calls.directory,0);});
 await withFixture(async f=>{enableV1(f);process.env.SUPER_AI1_V1_ENABLED="0";assert.equal((await execute(input())).reason,"disabled");assert.equal(f.calls.auth,0);});
 await withFixture(async f=>{enableV1(f);const original=f.f.getProducerTechnicalClaims;f.f.getProducerTechnicalClaims=async(...a)=>{const v=await original(...a);process.env.SUPER_AI1_V1_ACTORS=uid(999)+":"+uid(998);return v;};assert.deepEqual(await execute(input()),{ok:false,reason:"locked",rows:[]});assert.equal(f.calls.catalog,0);});
 await withFixture(async f=>{enableV1(f);const original=f.f.getProducerTechnicalClaims;f.f.getProducerTechnicalClaims=async(...a)=>{const v=await original(...a);f.state.role="viewer";return v;};assert.deepEqual(await execute(input()),{ok:false,reason:"locked",rows:[]});assert.equal(f.calls.catalog,0);});
});
test("the canonical screen has one existing composer and sheet; deterministic admission is server-derived and no RFQ writer added",()=>{
 const b=read("../components/buyer-distinta-builder.tsx"),p=read("../app/(italian)/(workspace)/rfq-hub/distinta/page.tsx"),a=read("../app/(italian)/(workspace)/rfq-hub/distinta/industrial-coverage-actions.ts"),ui=read("../components/super-ai1-industrial-coverage-panel.tsx");
 assert.equal((b.match(/<IndustrialCoveragePanel/g)||[]).length,1);assert.equal((b.match(/<DistintaSheet/g)||[]).length,1);assert.equal((b.match(/<DistintaSmartBox/g)||[]).length,1);
 assert.match(b,/analyze=\{analyzeIndustrialDistinta\}/);assert.match(b,/industrialChatPilot && workspace && authenticated/);assert.match(p,/industrialChatPilot=\{industrialChatAccessAllowed\(context\)\}/);assert.match(p,/generativeActions=\{hostedGenerativePilotAllowed\(context\)/);assert.match(p,/privatePdfPilot=\{privatePdfPilotAllowed\(context\)\}/);
 assert.match(a,/"use server"/);assert.match(a,/executeIndustrialChatCoverage\(input\)/);assert.doesNotMatch(a,/createBuyerRfq|saveBuyerDistinta|dispatch|\.insert\(/);
 assert.match(ui,/response\?\.key===key/);assert.match(ui,/projectCoverageDraft\(lines,requestedCountry,locale\)/);assert.match(ui,/rel="noopener noreferrer"/);assert.doesNotMatch(ui,/sessionStorage\.|localStorage\.|createBuyerRfqCampaign\(/);
});


test("A.6.7.B generic grade stays generic and strict exact analysis remains unchanged",()=>{
 const generic=row("A",{description:"Tubo tondo Ø 323,9 × 10 mm",grade:"S355",quantityMode:"meters",quantity:"500",barLengthM:""});
 assert.equal(normalize(input([generic])).ok,false);
 const result=normalizeExploratory(input([generic,row("B")]));
 assert.equal(result.ok,true);
 assert.deepEqual(result.batch.items.map(i=>[i.id,i.spec.grade,i.genericGrade]),[["A","S355",true],["B","S355J2H",false]]);
 assert.deepEqual(result.batch.items[0].spec.mm,[323.9,10]);
 for(const patch of [{description:"323,9x10"},{standard:""},{grade:"S355?"},{description:"Ø 323,9x10 o 300x10"},{quantityMode:{toString:"invalid"}}])
  assert.equal(normalizeExploratory(input([{...generic,...patch}])).ok,false,JSON.stringify(patch));
 assert.equal(normalizeExploratory(input([generic,generic])).reason,"review_lines");
 assert.equal(normalizeExploratory(input(Array.from({length:5},(_,i)=>({...generic,id:"R"+i})))).reason,"line_limit");
 assert.equal(normalizeExploratory({...input([generic]),organizationId:uid(1)}).reason,"invalid_input");
 assert.equal(normalizeExploratory(input([row()])).reason,"invalid_input");
});
test("A.6.7.B authenticated exploration ranks dimensional observations but never combines them into exact evidence",async()=>withFixture(async f=>{
 const generic=row("A",{description:"Tubo tondo Ø 323,9 × 10 mm",grade:"S355",quantityMode:"meters",quantity:"500",barLengthM:""});
 const existing=f.f.getProducerFilteredDirectory;
 f.f.getProducerFilteredDirectory=async a=>{assert.deepEqual(a.filters.standards,["EN 10219"]);assert.deepEqual(a.filters.grades,[]);return existing(a);};
 const source=(id,kind,value,company=10)=>({id:uid(id),companyId:uid(company),productScope:"structural",sourceUrl:"https://example.test/technical",sourceTitle:"Synthetic evidence",observedAt:new Date(Date.now()-10000).toISOString(),rightsStatus:"link_only",evidenceStatus:"first_party_observed",kind,value});
 f.f.getProducerTechnicalClaims=async()=>[
  source(20,"technical_standard","EN 10219"),source(21,"steel_grade","S355J2H"),source(22,"dimension_range","Ø 323,9 × 10 mm"),
  source(23,"dimension_range","Ø 323,9 × 10"),source(24,"dimension_range","Ø 100–323,9 × 10 mm"),
  source(25,"steel_grade","S235JRH",11),source(26,"section_shape","CHS",11)
 ];
 const r=await explore(input([generic,{...generic,id:"B"}]));
 assert.equal(r.ok,true);
 assert.equal(r.result.lines.length,2);
 assert.equal(r.result.lines[0].spec.grade,"S355");
 assert.equal(r.result.lines[0].producers[0].level,"dimension_observed");
 assert.deepEqual(r.result.lines[0].producers[0].observations.map(o=>o.id).sort(),[uid(20),uid(21),uid(22)].sort());
 assert.equal(r.result.lines[0].producers[1].level,"technical_clues");
 assert.equal(r.result.lines[0].producers[0].exactCombinationConfirmed,false);
 assert.equal(r.result.availabilityConfirmed,false);assert.equal(r.result.dispatchAuthorized,false);
 assert.equal(f.calls.directory,1);
 assert.equal((await execute(input())).reason,"busy");
}));
test("A.6.7.B exploration respects Auth, PRO, actor revocation and empty/unavailable separation",async()=>{
 const generic=row("A",{grade:"S355"});
 for(const patch of [{italy:false},{role:"viewer"},{suspended:true},{legal:false},{user:uid(999)}])await withFixture(async f=>{
  enableV1(f);Object.assign(f.state,patch);const r=await explore(input([generic]));
  assert.equal(r.reason,"locked");assert.equal(f.calls.directory,0);
 });
 await withFixture(async f=>{enableV1(f);const original=f.f.getProducerTechnicalClaims;
  f.f.getProducerTechnicalClaims=async(...a)=>{const v=await original(...a);f.state.role="viewer";return v;};
  assert.deepEqual(await explore(input([generic])),{ok:false,reason:"locked",rows:[]});
 });
 await withFixture(async f=>{enableV1(f);f.f.getProducerFilteredDirectory=async()=>null;
  assert.equal((await explore(input([generic]))).reason,"unavailable");
 });
 await withFixture(async f=>{enableV1(f);f.f.getProducerFilteredDirectory=async()=>({result:{status:"ready",data:{module:"producers",country:"IT",page:1,limit:18,total:0,items:[]}}});
  const r=await explore(input([generic]));assert.equal(r.ok,true);assert.deepEqual(r.result.lines[0].producers,[]);
 });
});

test("Mixed saved bill keeps both reviewed rows through exploratory search without selecting recipients",async()=>{
 const parser=compile("rfq-ai-v1-text");
 const {extractV1RfqText}=await import(parser);
 const {appendRfqTextProposals}=await import(compile("rfq-ai-conversation-intent",{"@/lib/rfq-ai-v1-text":parser}));
 const guidance=compile("buyer-tube-guidance",{"@/lib/international-tube-mass":mass});
 const {makeRfqAiIntakeBatch,normalizeRfqAiCandidate}=await import(compile("rfq-ai-intake-contract",{
   "@/lib/buyer-distinta":buyer,"@/lib/buyer-tube-guidance":guidance
 }));
 const {parseRfqReviewReply,canConfirmRfqAiCandidate}=await import(compile("rfq-ai-conversational-review",{
   "@/lib/buyer-distinta":buyer,"@/lib/commercial-rfq-line-correction":compile("commercial-rfq-line-correction")
 }));
 const {calculateBuyerDistintaLine,calculateBuyerDistintaTotals}=await import(buyer);
 const {projectSavedCampaignCoverage}=await import(compile("super-ai1-campaign-producer-search"));
 const {answerCampaignConversation}=await import(compile("super-ai1-commercial-continuity"));
 function draft(text,id){
   const {rows,warnings}=extractV1RfqText(text);
   const {candidates}=makeRfqAiIntakeBatch({sourceId:"text:"+uid(id),channel:"free_text"},"buyer_request",rows);
   return {candidates,warnings,rawById:Object.fromEntries(rows.map(r=>[r.candidateId,r.raw]))};
 }
 const a=draft("40 barre quadro 100x100x5 S355J2H da 12 m EN 10219",801);
 const b=draft("500 m di 323,9x10 s355",802);
 const {candidates,rawById}=appendRfqTextProposals(a,b,1);
 assert.equal(candidates.length,2);
 const [first,second]=candidates;
 assert.equal(canConfirmRfqAiCandidate(second),false);
 const fix=parseRfqReviewReply("EN 10219",candidates,rawById);
 assert.equal(fix.index,1);
 const corrected=normalizeRfqAiCandidate(second.source,second.candidateId,second.locator,second.sourceIntent,
   {...rawById[second.candidateId],...fix.patch});
 assert.ok([first,corrected].every(c=>canConfirmRfqAiCandidate(c)&&c.approvalState==="pending_human_review"));

 // Simulate the saved snapshot after both explicit approvals. No database or recipient writes.
 const lines=[first.proposedLine,corrected.proposedLine];
 const totals=calculateBuyerDistintaTotals(lines.map(calculateBuyerDistintaLine));
 assert.equal(totals.totalMeters,980);
 assert.ok(Math.abs(totals.totalTonnes-45.6228)<1e-6);
 const saved=projectSavedCampaignCoverage(lines.map((l,i)=>({
   id:uid(810+i),description:l.description,standard_code:l.standard,grade_code:l.grade,
   quantity_mode:l.quantityMode,quantity:l.quantity,bar_length_m:l.barLengthM||null
 })));
 assert.deepEqual(saved.map(l=>[l.quantityMode,l.quantity,l.barLengthM]),[["bars","40","12"],["meters","500",""]]);
 for(const role of ["admin","member"])await withFixture(async f=>{
   enableV1(f);f.state.role=role;
   const filters=[];
   const directory=f.f.getProducerFilteredDirectory;
   f.f.getProducerFilteredDirectory=async args=>{filters.push(args.filters.grades);return directory(args);};
   const response=await explore(project(saved,"IT","it"));
   assert.equal(response.ok,true);
   assert.deepEqual(filters,[["S355J2H"],[]]);
   assert.deepEqual(response.result.lines.map(l=>[l.lineId,l.spec.grade,l.genericGrade]),[
     [uid(810),"S355J2H",false],[uid(811),"S355",true]
   ]);
   assert.equal(response.result.dispatchAuthorized,false);
   assert.equal(response.result.availabilityConfirmed,false);
   const summary={phase:"suppliers",lineCount:saved.length,...totals,selectedNames:[]};
   assert.equal(answerCampaignConversation("Apri anteprima RFQ",summary,"it").open,"suppliers");
   const selected={...summary,selectedNames:["Synthetic recipient"]};
   assert.equal(answerCampaignConversation("Apri anteprima RFQ",selected,"it").open,"review");
   assert.equal(answerCampaignConversation("Invia RFQ",selected,"it").open,null);
   assert.deepEqual(summary.selectedNames,[]);
 });
});

test("broader discovery preserves the original standard and grade with a bounded authorized directory read",async()=>withFixture(async f=>{
 enableV1(f);
 const generic=row("A",{description:"Tubo tondo Ø 323,9 × 10 mm",standard:"EN 10210",grade:"S355",quantityMode:"meters",quantity:"500",barLengthM:""});
 const existing=f.f.getProducerFilteredDirectory;
 f.f.getProducerFilteredDirectory=async a=>{
  assert.deepEqual(a.filters.standards,[]);assert.deepEqual(a.filters.grades,[]);
  assert.equal(a.filters.documentedOnly,true);assert.equal(a.filters.includeMentions,false);
  return existing(a);
 };
 const claim={id:uid(20),companyId:uid(10),productScope:"carbon-welded",sourceUrl:"https://example.test/technical",sourceTitle:"Synthetic evidence",observedAt:new Date(Date.now()-10000).toISOString(),rightsStatus:"link_only",evidenceStatus:"first_party_observed",kind:"dimension_range",value:"Tondo: Ø 20–508 mm; sp. 1,5–12,5 mm"};
 f.f.getProducerTechnicalClaims=async()=>[claim];
 const before=JSON.stringify(generic);
 const r=await explore(input([generic,{...generic,id:"B"}]),"broader");
 assert.equal(r.ok,true);assert.equal(r.result.discoveryScope,"broader");
 assert.equal(r.result.lines.length,2);
 assert.ok(r.result.lines.every(l=>l.spec.standard==="EN 10210"&&l.spec.grade==="S355"));
 assert.equal(r.result.lines[0].producers[0].level,"range_axes_observed");
 assert.equal(r.result.lines[0].producers[1].level,"directory_only");
 assert.equal(r.result.availabilityConfirmed,false);assert.equal(r.result.dispatchAuthorized,false);
 assert.equal(f.calls.directory,1);assert.equal(JSON.stringify(generic),before);
 assert.equal((await explore(input([generic]),"broader")).reason,"busy");
}));
test("broader discovery also accepts explicit full grades, while preserving all access and error boundaries",async()=>{
 await withFixture(async f=>{enableV1(f);const r=await explore(input([row()]),"broader");assert.equal(r.ok,true);assert.equal(r.result.lines[0].spec.grade,"S355J2H");assert.equal(r.result.lines[0].genericGrade,false);assert.equal(f.calls.directory,1);});
 for(const patch of [{italy:false},{role:"viewer"},{suspended:true},{legal:false},{user:uid(999)}])await withFixture(async f=>{
  enableV1(f);Object.assign(f.state,patch);const r=await explore(input([row()]),"broader");assert.equal(r.reason,"locked");assert.equal(f.calls.directory,0);
 });
 await withFixture(async f=>{enableV1(f);f.f.getProducerFilteredDirectory=async()=>null;assert.equal((await explore(input([row()]),"broader")).reason,"unavailable");assert.equal(f.calls.directory,0);});
 await withFixture(async f=>{enableV1(f);assert.equal((await explore(input([row()],"RO","en"),"broader")).reason,"invalid_input");assert.equal((await explore(input([row()]),"anything")).reason,"invalid_input");assert.equal(f.calls.auth,0);});
 await withFixture(async f=>{enableV1(f);const original=f.f.getProducerTechnicalClaims;f.f.getProducerTechnicalClaims=async(...a)=>{const v=await original(...a);f.state.role="viewer";return v;};assert.deepEqual(await explore(input([row()]),"broader"),{ok:false,reason:"locked",rows:[]});assert.equal(f.calls.catalog,0);});
});
