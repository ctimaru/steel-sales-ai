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
const {integrateSupplierCoverage:run}=await import(integration);
const uid=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const scope={organizationId:uid(1),userId:uid(2)};
const NOW=Date.parse("2026-12-08T15:00:00Z");
const tools=["propose_distinta","find_industrial_evidence"];
const rhs={standard:"EN 10219",grade:"S355J2H",shape:"RHS",mm:[200,100,6]};
const shs={standard:"EN 10219",grade:"S235JRH",shape:"SHS",mm:[100,100,5]};
const chs={standard:"EN 10210",grade:"S355J2H",shape:"CHS",mm:[168.3,6.3]};
const row=(id="A",spec=rhs,other={})=>({id,spec:structuredClone(spec),quantity:{unit:"bars",value:40},barLengthM:12,targetEurT:900,...other});
const input=(items=[row(),row("B",shs)],country="IT")=>({country,locale:"it-IT",purpose:"buyer_request",items});
const source=(n,c,kind,value)=>({id:uid(n),companyId:uid(c),productScope:"structural tubes",sourceTitle:"Fixture source",sourceUrl:"https://example.test/technical",observedAt:"2026-12-01T00:00:00Z",rightsStatus:"link_only",evidenceStatus:"first_party_observed",kind,value});
const catalog=(n=301,c=10)=>({id:uid(n),companyId:uid(c),title:"Fixture catalogue",sourceUrl:"https://example.test/catalog.pdf",documentType:"official_pdf",languageCodes:["it"],editionYear:2026,rightsStatus:"link_only",sourceStatus:"official_link_observed"});
function fixture(country="IT",max=5) {
  const calls=[];
  const state={scope:{...scope},scopeStatus:"ready",access:{italy:true,europe:true},
    auth:{authority:{...scope,active:true,allowedTools:[...tools],remainingSteps:max,nowMs:NOW},mandate:{...scope,id:uid(3),revoked:false,expiresAtMs:NOW+100000,allowedTools:[...tools],maxSteps:max},allowedCountries:["IT","RO","DE"]}};
  const items=[10,11,12].map(n=>({id:uid(n),name:"Fixture "+n,countryCode:country}));
  const readers={
    isCountry:c=>["IT","RO","DE"].includes(c),
    readScope:async()=>state.scopeStatus==="ready"?{status:"ready",scope:{...state.scope}}:{status:state.scopeStatus},
    readAccess:async org=>{assert.equal(org,scope.organizationId);return state.access===null?null:{modules:{producers:{...state.access}}};},
    readDirectory:async(org,c,p,q)=>{assert.equal(org,scope.organizationId);assert.equal(c,country);assert.equal(p,1);calls.push({type:"directory",spec:structuredClone(q)});return {status:"ready",data:{module:"producers",country:c,page:p,limit:3,total:4,items:structuredClone(items)}};},
    readClaims:async(org,ids,c)=>{assert.equal(org,scope.organizationId);assert.equal(c,country);assert.deepEqual(ids,items.map(i=>i.id));calls.push({type:"claims"});const q=calls.filter(x=>x.type==="directory").at(-1).spec;
      return [source(201,10,"technical_standard",q.standard),source(202,10,"steel_grade",q.grade),source(203,10,"section_shape",q.shape),source(204,10,"dimension_range",q.mm.join("x")),...(q.shape==="RHS"?[source(205,11,"steel_grade",q.grade)]:[])];},
    readCatalogs:async(org,ids)=>{assert.equal(org,scope.organizationId);assert.deepEqual(ids,items.map(i=>i.id));calls.push({type:"catalog"});return [catalog()];},
  };
  return {state,readers,calls,authority:()=>state.auth,run:(i=input())=>run(i,()=>state.auth,readers)};
}
const dirs=f=>f.calls.filter(x=>x.type==="directory");
const denied=(r,status="blocked")=>{assert.equal(r.status,status);assert.equal(r.reasoning,null);assert.deepEqual(r.lookups,[]);assert.deepEqual(r.assessments,[]);assert.equal(r.dispatchAuthorized,false);assert.equal(r.purchaseAuthorized,false);assert.equal(r.trainingAuthorized,false);};
test("actual B.2 to D.2 composition: atomic claims and links are only candidates, never full SKU",async()=>{
 const f=fixture(),r=await f.run();
 assert.equal(r.status,"ready_for_review");assert.equal(r.reasoning.items.length,2);
 assert.equal(r.reasoning.totals.totalMeters,960);assert.equal(dirs(f).length,2);
 assert.deepEqual(r.assessments.map(a=>[a.companyId,a.status,a.supportedOriginalLines]),[[uid(10),"all_lines_candidate_evidence",2],[uid(11),"partial_evidence",1],[uid(12),"no_matching_evidence",0]]);
 assert.ok(r.reasoning.supplierCoverage.every(c=>!c.allOriginalLinesExactDocumented));
 assert.ok(r.lookups.every(l=>l.status==="ready"&&l.hasMore&&l.totalDirectoryCandidates===4&&l.observedCompanies===3&&l.jointEvidenceStatus==="not_connected"&&l.catalogs[0].rightsStatus==="link_only"));
 assert.equal(r.coverageBasis,"observed_authorized_first_pages");assert.equal(r.allSuppliersExhausted,false);assert.equal(r.availabilityConfirmed,false);
 assert.equal(r.reasoning.items[0].original.evidence.matches[0].reason,"atomic_only");
});
test("identical originals share one canonical page but count distinct original lines",async()=>{
 const f=fixture(),r=await f.run(input([row("A"),row("B")]));
 assert.equal(dirs(f).length,1);assert.equal(r.lookups.length,1);assert.equal(r.assessments[0].supportedOriginalLines,2);
});
test("alternatives never count as original coverage; original-first and capacity are preserved",async()=>{
 const f=fixture("IT",2),r=await f.run(input([row("A",rhs,{alternatives:[{id:"A-alt",spec:chs}]}),row("B",shs)]));
 assert.equal(dirs(f).length,1);assert.deepEqual(dirs(f)[0].spec,rhs);
 assert.equal(r.reasoning.items[1].original.evidenceState,"not_searched_budget");assert.equal(r.reasoning.items[0].alternatives[0].evidenceState,"not_searched_budget");
 assert.ok(!r.assessments.some(a=>a.status==="all_lines_candidate_evidence"));assert.equal(r.reasoning.totals.alternativeIncluded,false);
});
test("initial capacity cannot expand during asynchronous Auth preflight",async()=>{
 const f=fixture("IT",2);const base=f.readers.readScope;f.readers.readScope=async()=>{f.state.auth.authority.remainingSteps=5;f.state.auth.mandate.maxSteps=5;return base();};
 const r=await f.run();assert.equal(r.status,"ready_for_review");assert.equal(dirs(f).length,1);
});
test("European PRO uses EU page and skips Italy catalog links",async()=>{
 const f=fixture("RO");f.state.access.italy=false;const r=await f.run(input([row()],"RO"));
 assert.equal(r.status,"ready_for_review");assert.equal(r.lookups[0].mode,"europe_directory_page");assert.equal(r.lookups[0].catalogStatus,"not_supported");assert.deepEqual(r.lookups[0].catalogs,[]);assert.equal(f.calls.filter(c=>c.type==="catalog").length,0);
});
test("unsupported country never queries readers",async()=>{const f=fixture();const r=await f.run(input([row()],"US"));denied(r,"needs_clarification");assert.deepEqual(f.calls,[]);});
test("no producer entitlement, missing actor and foreign session deny all output before directory",async()=>{
 for(const change of [f=>{f.state.access.italy=false;},f=>{f.state.scopeStatus="locked";},f=>{f.state.scope.userId=uid(99);},f=>{f.state.auth.allowedCountries=["RO"];},f=>{f.state.auth.mandate.revoked=true;}]){
   const f=fixture();change(f);denied(await f.run());assert.deepEqual(f.calls,[]);
 }
});
test("unknown entitlement or Auth is not an empty market",async()=>{
 for(const change of [f=>{f.state.access=null;},f=>{f.state.scopeStatus="unavailable";}]){
   const f=fixture();change(f);denied(await f.run(),"unavailable");assert.deepEqual(f.calls,[]);
 }
});
test("scope switch on second page withholds earlier observations, estimates and catalog links",async()=>{
 const f=fixture();const base=f.readers.readClaims;f.readers.readClaims=async(...a)=>{const v=await base(...a);if(dirs(f).length===2)f.state.scope.organizationId=uid(98);return v;};denied(await f.run());
});
test("entitlement revocation after second catalog read withholds entire batch",async()=>{
 const f=fixture();const base=f.readers.readCatalogs;f.readers.readCatalogs=async(...a)=>{const v=await base(...a);if(dirs(f).length===2)f.state.access.italy=false;return v;};denied(await f.run());
});
test("mandate revocation between directory and claims stops further reads",async()=>{
 const f=fixture();const base=f.readers.readDirectory;f.readers.readDirectory=async(...a)=>{const v=await base(...a);f.state.auth.mandate.revoked=true;return v;};denied(await f.run());assert.equal(f.calls.filter(c=>c.type==="claims").length,0);
});
test("temporary authorization uncertainty in later read suppresses prior results",async()=>{
 const f=fixture();const base=f.readers.readClaims;f.readers.readClaims=async(...a)=>{const v=await base(...a);if(dirs(f).length===2)f.state.access=null;return v;};denied(await f.run(),"unavailable");
});
test("unavailable evidence page with valid authorization stays different from empty page and no match",async()=>{
 const f=fixture();const base=f.readers.readDirectory;f.readers.readDirectory=async(...a)=>{const v=await base(...a);return dirs(f).length===2?null:v;};const r=await f.run();assert.equal(r.status,"ready_for_review");assert.equal(r.lookups[1].status,"unavailable");assert.equal(r.reasoning.items[1].original.evidenceState,"unavailable");assert.ok(!r.assessments.some(a=>a.status==="all_lines_candidate_evidence"));
});
test("actual authorized empty page reports zero observed companies without exhaustion claim",async()=>{
 const f=fixture();f.readers.readDirectory=async(org,c,p)=>({status:"ready",data:{module:"producers",country:c,page:p,limit:3,total:0,items:[]}});const r=await f.run(input([row()]));assert.equal(r.status,"ready_for_review");assert.equal(r.lookups[0].status,"ready");assert.equal(r.lookups[0].observedCompanies,0);assert.equal(r.lookups[0].hasMore,false);assert.deepEqual(r.assessments,[]);assert.equal(r.allSuppliersExhausted,false);
});
test("foreign atomic observation cannot leak as an authorized source",async()=>{
 const f=fixture();f.readers.readClaims=async()=>[source(201,999,"technical_standard","EN 10219")];const r=await f.run(input([row()]));assert.equal(r.lookups[0].status,"unavailable");assert.deepEqual(r.assessments,[]);assert.doesNotMatch(JSON.stringify(r),new RegExp(uid(999)));
});
test("same invocation does not authorize next invocation, no cross-request cache",async()=>{
 const f=fixture();assert.equal((await f.run(input([row()]))).status,"ready_for_review");const count=dirs(f).length;f.state.access.italy=false;denied(await f.run(input([row()])));assert.equal(dirs(f).length,count);
});
test("server composition uses B.2 real readers and remains server-only",()=>{
 const s=read("../lib/super-ai1-coverage-server.ts");assert.match(s,/import "server-only"/);assert.match(s,/integrateSupplierCoverage\(input, readAuthority, createWorkspaceKnowledgeReaders\(\)\)/);assert.doesNotMatch(s,/"use server"|service_role|\.insert\(|\.update\(|fetch\(/);
});
