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
const {reasonMultiItemPurchase:run}=await import(compile("super-ai1-multi-item-reasoning",{"./super-ai1-agent-core":agent,"./super-ai1-industrial-evidence":evidence,"./super-ai1-industrial-reasoning":d1}));
const uid=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const scope={organizationId:uid(1),userId:uid(2)};
const NOW=Date.parse("2026-12-08T15:00:00Z");
const tools=["propose_distinta","find_industrial_evidence"];
const auth=(max=5)=>({authority:{...scope,active:true,allowedTools:[...tools],remainingSteps:max,nowMs:NOW},mandate:{...scope,id:uid(3),revoked:false,expiresAtMs:NOW+100000,allowedTools:[...tools],maxSteps:max},allowedCountries:["IT","RO"]});
const rhs={standard:"EN 10219",grade:"S355J2H",shape:"RHS",mm:[200,100,6]};
const shs={standard:"EN 10219",grade:"S235JRH",shape:"SHS",mm:[100,100,5]};
const chs={standard:"EN 10210",grade:"S355J2H",shape:"CHS",mm:[168.3,6.3]};
const spec=(s,mm)=>({...s,mm:[...mm]});
const alt=(id="A-alt",s=spec(rhs,[200,100,8]))=>({id,spec:s});
const row=(id="A",s=rhs,overrides={})=>({id,spec:structuredClone(s),quantity:{unit:"bars",value:40},barLengthM:12,targetEurT:900,...overrides});
const input=(items=[row(),row("B",shs,{quantity:{unit:"meters",value:100},barLengthM:null,targetEurT:null})],overrides={})=>({country:"IT",locale:"it-IT",purpose:"buyer_request",items,...overrides});
const source=(n,c)=>({id:uid(n),companyId:uid(c),productScope:"structural tubes",sourceTitle:"Synthetic source",sourceUrl:"https://example.test/catalog.pdf",observedAt:"2026-12-01T00:00:00Z",rightsStatus:"link_only",evidenceStatus:"first_party_observed"});
const joint=(n,c,s,extra={})=>({...source(n,c),kind:"exact",standard:s.standard,grade:s.grade,shape:s.shape,minMm:[...s.mm],maxMm:[...s.mm],locator:"pdf_page:1:line:2",...extra});
const batch=(q)=>({...scope,country:q.country,directory:{status:"ready",data:{module:"producers",country:q.country,items:[10,11,12].map(n=>({id:uid(n),name:"Synthetic "+n,countryCode:q.country}))}},claims:[{...source(201,12),kind:"technical_standard",value:q.spec.standard}],joint:[joint(101,10,q.spec),joint(102,11,q.spec,{evidenceStatus:"conflicting"})]});
function fixture(max=5,reader=async q=>batch(q)){
  const a=auth(max),calls=[];
  return {a,calls,runtime:{readAuthority:()=>a,readEvidence:async q=>{calls.push(structuredClone(q));return reader(q,a,calls);}}};
}
const close=(x,y)=>assert.ok(Math.abs(x-y)<=1e-8*Math.max(1,Math.abs(y)),x+" != "+y);
const noWrites=r=>{assert.equal(r.dispatchAuthorized,false);assert.equal(r.purchaseAuthorized,false);assert.equal(r.trainingAuthorized,false);assert.equal(r.humanReviewRequired,true);};
const blocked=r=>{assert.equal(r.status,"blocked");assert.deepEqual(r.items,[]);assert.equal(r.totals,null);assert.equal(r.search,null);assert.deepEqual(r.supplierCoverage,[]);noWrites(r);};
test("mixed original quantity units and independent golden totals without rounding",async()=>{
  const f=fixture(),r=await run(input(),f.runtime);
  const w2=(2*5*(200-10)-(4-Math.PI)*75)*7850/1e6;
  assert.equal(r.status,"ready_for_review");assert.equal(r.totals.totalMeters,580);
  close(r.totals.totalTonnes,12.672884280822446+w2/10);
  close(r.totals.pricedSubtotalEur,11405.595852740202);assert.equal(r.totals.targetTotalEur,null);
  assert.equal(r.totals.pricedLines,1);assert.equal(r.totals.estimatedLines,2);assert.equal(f.calls.length,2);noWrites(r);
});
test("all prices explicitly present are summed; tonnes retain original quantity basis",async()=>{
  const r=await run(input([row(),row("B",chs,{quantity:{unit:"tonnes",value:5},barLengthM:null,targetEurT:1000})]),fixture().runtime);
  close(r.totals.targetTotalEur,16405.595852740202);close(r.totals.totalTonnes,17.672884280822446);
  close(r.totals.totalMeters,480+5000/25.169529278691876);assert.equal(r.items[1].original.estimate.bars,null);
});
test("IT decimal commas and English dot decimal and explicit metric vocabulary",async()=>{
  const a=await run(input([row("A",spec(chs,["168,3","6,3"]),{quantity:{unit:"tonnellate",value:"2,5"},barLengthM:null,targetEurT:null})]),fixture().runtime);
  const b=await run(input([row("A",spec(chs,["168.3","6.3"]),{quantity:{unit:"tonnes",value:"2.5"},barLengthM:null,targetEurT:null})],{locale:"en-GB"}),fixture().runtime);
  assert.deepEqual(a.items[0].original.request,b.items[0].original.request);close(a.totals.totalTonnes,2.5);
  close(a.totals.totalMeters,2500/25.169529278691876);
});
test("unresolved originals are distinct from zero and partial subtotal is never full total",async()=>{
  const f=fixture(),r=await run(input([row(),row("B",shs,{barLengthM:null})]),f.runtime);
  assert.equal(r.status,"needs_clarification");assert.equal(r.items[1].original.estimate,null);
  assert.ok(r.items[1].original.issues.includes("bar_length_required"));assert.equal(r.totals.totalMeters,null);
  assert.equal(r.totals.totalTonnes,null);assert.equal(r.totals.targetTotalEur,null);assert.equal(r.totals.estimatedSubtotalMeters,480);
  assert.equal(r.totals.unresolvedLines,1);assert.equal(f.calls.length,1);
});
test("all invalid rows yield null subtotals, no search",async()=>{
  const f=fixture(),r=await run(input([row("A",rhs,{quantity:{unit:"tons",value:5}})]),f.runtime);
  assert.equal(r.status,"needs_clarification");assert.equal(r.totals.estimatedSubtotalMeters,null);
  assert.equal(r.totals.pricedSubtotalEur,null);assert.equal(r.search.attempted,0);assert.equal(f.calls.length,0);
});
test("ambiguous separators, unsupported unit, invalid optional numbers or unknown spec are not guessed",async()=>{
  for(const change of [
    {quantity:{unit:"metri",value:"1,000"}},{quantity:{unit:"metri",value:"1.000"}},
    {quantity:{unit:"tonnes",value:"1 000"}},{quantity:{unit:"tons",value:1}},
    {quantity:{unit:"bars",value:"1,5"}},{targetEurT:"bad"},{barLengthM:""},{spec:{...rhs,grade:"S355"}},
    {spec:{...rhs,standard:"ASTM A500"}},{spec:{...rhs,mm:[200,100,60]}},
    {spec:{...rhs,mm:[200,100,"6.5"]}}
  ]){
    const f=fixture(),r=await run(input([row("A",rhs,change)]),f.runtime);
    assert.equal(r.status,"needs_clarification",JSON.stringify(change));assert.equal(r.items[0].original.estimate,null);assert.equal(f.calls.length,0);
  }
});
test("technical alternative delta is calculated at original quantity, no inherited price or substitution",async()=>{
  const f=fixture(),r=await run(input([row("A",rhs,{alternatives:[alt()]})]),f.runtime);
  const a=r.items[0].alternatives[0],o=r.items[0].original;
  const w=(2*8*(300-16)-(4-Math.PI)*(400-144))*7850/1e6;
  close(a.estimate.weightKgM,w);close(a.delta.tonnes,(w-o.estimate.weightKgM)*480/1000);assert.equal(a.delta.meters,0);
  assert.deepEqual(a.changes,["dimensions"]);assert.equal(a.estimate.targetEurT,null);assert.equal(a.estimate.targetTotalEur,null);
  assert.equal(a.approvalState,"pending_human_review");assert.equal(a.applied,false);assert.equal(a.technicalEquivalenceConfirmed,false);assert.equal(a.engineeringReviewRequired,true);
  assert.deepEqual(o.request.spec,rhs);assert.equal(r.totals.alternativeIncluded,false);close(r.totals.totalTonnes,o.estimate.tonnes);assert.equal(f.calls.length,2);
});
test("tonnes-based alternative preserves tonnes and shows changed theoretical metres",async()=>{
  const r=await run(input([row("A",rhs,{quantity:{unit:"tonnes",value:10},barLengthM:null,alternatives:[alt()]})]),fixture().runtime);
  const a=r.items[0].alternatives[0];assert.equal(a.delta.tonnes,0);assert.ok(a.delta.meters<0);assert.equal(a.estimate.bars,null);
  assert.equal(r.totals.totalTonnes,10);
});
test("alternative norm and grade changes remain explicit even when mass identical",async()=>{
  const r=await run(input([row("A",rhs,{alternatives:[alt("alt-grade",{...rhs,grade:"S235JRH"}),alt("alt-norm",{...rhs,standard:"EN 10219-1"})]})]),fixture().runtime);
  assert.deepEqual(r.items[0].alternatives.map(a=>a.changes),[["grade"],["standard"]]);
  assert.ok(r.items[0].alternatives.every(a=>a.delta.tonnes===0&&!a.technicalEquivalenceConfirmed));
});
test("invalid or duplicate alternatives are isolated, do not invalidate original estimates",async()=>{
  const f=fixture(),r=await run(input([row("A",rhs,{alternatives:[alt("same",spec(rhs,[100,200,6])),alt("bad",{...rhs,mm:[200,100,55]})]})]),f.runtime);
  assert.equal(r.status,"needs_clarification");assert.equal(r.items[0].alternatives[0].issues[0],"duplicate_alternative");
  assert.ok(r.items[0].alternatives.every(a=>a.estimate===null));assert.equal(r.totals.totalMeters,480);assert.equal(f.calls.length,1);
});
test("unresolved original cannot be silently repaired using alternative",async()=>{
  const f=fixture(),r=await run(input([row("A",rhs,{barLengthM:null,alternatives:[alt()]})]),f.runtime);
  assert.equal(r.items[0].alternatives[0].issues[0],"original_unresolved");assert.equal(r.totals.totalMeters,null);assert.equal(f.calls.length,0);
});
test("duplicate spec lookups shared only within mission while original rows remain separate",async()=>{
  const f=fixture(2),r=await run(input([row(),row("B",spec(rhs,[100,200,6]),{quantity:{unit:"bars",value:20}})]),f.runtime);
  assert.equal(r.search.distinctSpecs,1);assert.equal(f.calls.length,1);assert.equal(r.items.length,2);
  assert.equal(r.totals.totalMeters,720);assert.ok(r.items.every(i=>i.original.evidenceState==="ready"));
  assert.deepEqual(r.supplierCoverage[0].exactLineIds,["A","B"]);assert.equal(r.supplierCoverage[0].allOriginalLinesExactDocumented,true);
  await run(input([row()]),f.runtime);assert.equal(f.calls.length,2,"no cross-request cache");
});
test("at most four page reads per five-step mandate, originals first and explicit skipped variants",async()=>{
  const f=fixture(),r=await run(input([row("A",rhs,{alternatives:[alt()]}),row("B",shs),row("C",chs),row("D",spec(rhs,[250,100,6])),row("E",spec(rhs,[300,150,6]))]),f.runtime);
  assert.equal(f.calls.length,4);assert.deepEqual(f.calls.map(x=>x.spec),[rhs,shs,chs,spec(rhs,[250,100,6])]);
  assert.deepEqual(r.search,{distinctSpecs:6,attempted:4,ready:4,unavailable:0,notSearchedBudget:2});
  assert.equal(r.items[4].original.evidenceState,"not_searched_budget");assert.equal(r.items[0].alternatives[0].evidenceState,"not_searched_budget");
  assert.ok(r.items[4].original.estimate);assert.equal(r.totals.totalMeters,2400);assert.equal(r.supplierCoverage[0].allOriginalLinesExactDocumented,false);
});
test("lower quota does not reset or silently run additional reads",async()=>{
  const f=fixture(2),r=await run(input(),f.runtime);
  assert.equal(f.calls.length,1);assert.equal(r.search.notSearchedBudget,1);assert.equal(r.items[1].original.evidenceState,"not_searched_budget");
  assert.equal(r.items[1].original.evidence,null);assert.ok(r.items[1].original.nextSteps.includes("expand_authorized_search"));
});
test("initial country denial or missing tool and step quota block all",async()=>{
  for(const change of [a=>{a.allowedCountries=["RO"];},a=>{a.authority.active=false;},a=>{a.mandate.revoked=true;},
    a=>{a.authority.remainingSteps=1;},a=>{a.mandate.allowedTools=["propose_distinta"];},a=>{a.authority.allowedTools=["find_industrial_evidence"];}]) {
    const f=fixture();change(f.a);blocked(await run(input(),f.runtime));assert.equal(f.calls.length,0);
  }
});
test("revocation, scope change, expiry, country and quota changes after first page discard every result",async()=>{
  for(const change of [
    a=>{a.mandate.revoked=true;},a=>{a.allowedCountries=[];},a=>{a.authority.nowMs=NOW+200000;},
    a=>{a.authority.nowMs=NOW-1;},a=>{a.authority.remainingSteps=2;},
    a=>{a.authority.userId=uid(90);a.mandate.userId=uid(90);},a=>{a.mandate.id=uid(91);}
  ]){
    const f=fixture(5,async(q,a)=>{change(a);return batch(q);});blocked(await run(input(),f.runtime));assert.equal(f.calls.length,1);
  }
});
test("second page foreign/locked denies first-page data too",async()=>{
  for(const bad of [q=>({...batch(q),organizationId:uid(99)}),q=>({...batch(q),userId:uid(99)}),q=>({...batch(q),country:"RO"}),q=>({...batch(q),directory:{status:"locked",data:null}})]){
    const f=fixture(5,async(q,a,c)=>c.length===1?batch(q):bad(q));blocked(await run(input(),f.runtime));assert.equal(f.calls.length,2);
  }
});
test("reader exception is unavailable, not empty supplier result or leaked diagnostic",async()=>{
  const f=fixture(5,async(q,a,c)=>{if(c.length===1)throw Error("private diagnostic");return batch(q);});
  const r=await run(input(),f.runtime);assert.equal(r.items[0].original.evidenceState,"unavailable");
  assert.equal(r.items[1].original.evidenceState,"ready");assert.equal(r.search.unavailable,1);assert.equal(r.search.notSearchedBudget,0);
  assert.equal(r.items[0].original.evidence,null);assert.doesNotMatch(JSON.stringify(r),/private diagnostic/);
  assert.ok(r.totals.totalTonnes>0);assert.equal(r.supplierCoverage[0].allOriginalLinesExactDocumented,false);
});
test("malformed evidence and unknown/future source cannot be promoted",async()=>{
  const f=fixture(5,async q=>{const b=batch(q);b.joint[0].observedAt="2099-01-01T00:00:00Z";return b;});
  const r=await run(input([row()]),f.runtime);assert.equal(r.items[0].original.evidenceState,"unavailable");assert.deepEqual(r.supplierCoverage,[]);
});
test("coverage is per original row, not cross-joining claims, alternative or unobserved evidence",async()=>{
  const f=fixture(5,async q=>{
    const b=batch(q);
    if(q.spec.mm[2]===5)b.joint=[joint(101,10,rhs),joint(102,11,q.spec,{evidenceStatus:"conflicting"})];
    if(q.spec.mm[2]===8)b.joint.push(joint(103,12,q.spec));
    return b;
  });
  const r=await run(input([row("A",rhs,{alternatives:[alt()]}),row("B",shs)]),f.runtime);
  const c=r.supplierCoverage.find(x=>x.companyId===uid(10));assert.deepEqual(c.exactLineIds,["A"]);assert.deepEqual(c.undocumentedLineIds,["B"]);
  assert.equal(c.allOriginalLinesExactDocumented,false);
  const other=r.supplierCoverage.find(x=>x.companyId===uid(12));assert.deepEqual(other.exactLineIds,[]);
  assert.deepEqual(other.candidateLineIds,["A","B"]);assert.ok(r.items[0].alternatives[0].evidence.matches.some(x=>x.companyId===uid(12)&&x.level==="exact_documented"));
  assert.equal(r.supplierCoverage.find(x=>x.companyId===uid(11)).conflictingLineIds.length,2);assert.equal(r.allSuppliersExhausted,false);
});
test("same company absent from another page is not observed rather than incapable",async()=>{
  const f=fixture(5,async(q,a,c)=>{const b=batch(q);if(c.length===2){b.directory.data.items=b.directory.data.items.filter(x=>x.id!==uid(10));b.joint=b.joint.filter(x=>x.companyId!==uid(10));}return b;});
  const r=await run(input(),f.runtime);const c=r.supplierCoverage.find(x=>x.companyId===uid(10));assert.deepEqual(c.notObservedLineIds,["B"]);assert.equal(c.allOriginalLinesExactDocumented,false);
});
test("provenance is bounded unverified locator, source ref never authorizes or leaks extras",async()=>{
  const r=await run(input([row("A",rhs,{source:{sourceId:"document-1",locator:{kind:"pdf_page",page:3}}})]),fixture().runtime);
  assert.deepEqual(r.items[0].provenance,{sourceId:"document-1",locator:{kind:"pdf_page",page:3},status:"unverified_reference"});
  for(const source of [{sourceId:"../secret",locator:{kind:"pdf_page",page:1}},{sourceId:"doc",locator:{kind:"pdf_page",page:0}},{sourceId:"doc",locator:{kind:"text_line",line:2},token:"secret"},{sourceId:"doc",locator:{kind:"email_part",part:"x"}}]){
    const f=fixture(),bad=await run(input([row("A",rhs,{source})]),f.runtime);assert.deepEqual(bad.items,[]);assert.equal(f.calls.length,0);
  }
});
test("invalid envelope, duplicate IDs, supplier quote and untrusted action fields rejected before read",async()=>{
  for(const x of [null,[],input([]),input(Array.from({length:13},(_,i)=>row("row-"+i))),input([row(),row()]),
    input([row("A",rhs,{alternatives:[alt("A")]})]),input([row("A",rhs,{alternatives:[{...alt(),targetEurT:100}]})]),
    input([row("A",rhs,{alternatives:[alt("x"),alt("y"),alt("z")]})]),input(undefined,{purpose:"supplier_quote"}),
    input(undefined,{organizationId:uid(99)}),input(undefined,{send:true}),input([row("A",rhs,{evidence:[]})])]){
    const f=fixture(),r=await run(x,f.runtime);assert.equal(r.status,"needs_clarification");assert.deepEqual(r.items,[]);assert.equal(f.calls.length,0);noWrites(r);
  }
});
test("reader arguments are detached from original request and other rows",async()=>{
  const f=fixture(5,async q=>{const b=batch(q);q.spec.mm[0]=1;q.scope.userId=uid(99);return b;});
  const x=input(),before=structuredClone(x),r=await run(x,f.runtime);
  assert.deepEqual(x,before);assert.deepEqual(r.items[0].original.request.spec,rhs);assert.equal(r.items[0].original.evidence.counts.exact,1);
});
test("scope Romania preserved and no lookup or state change beyond injected reader",async()=>{
  const f=fixture(),r=await run(input(undefined,{country:"RO"}),f.runtime);
  assert.ok(f.calls.every(q=>q.country==="RO"));assert.ok(r.items.every(i=>i.original.evidence.country==="RO"));noWrites(r);
  assert.doesNotMatch(read("../lib/super-ai1-multi-item-reasoning.ts"),/\b(?:fetch|createClient|saveBuyerDistinta|createBuyerRfqCampaign|sendRfq|generateText|streamText|localStorage|sessionStorage)\s*\(/);
});

test("initial lookup capacity cannot expand when the same mutable authority object gains quota",async()=>{
  const f=fixture(2);
  let reads=0;
  f.runtime.readAuthority=()=>{
    if(++reads===2){f.a.authority.remainingSteps=5;f.a.mandate.maxSteps=5;}
    return f.a;
  };
  const r=await run(input(),f.runtime);
  assert.equal(r.status,"ready_for_review");
  assert.equal(f.calls.length,1);
  assert.equal(r.search.notSearchedBudget,1);
  assert.equal(r.items[1].original.evidenceState,"not_searched_budget");
});
