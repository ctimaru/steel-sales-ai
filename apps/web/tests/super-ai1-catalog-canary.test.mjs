import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
const compile=path=>ts.transpileModule(read(path),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const url=s=>"data:text/javascript;base64,"+Buffer.from(s).toString("base64");
const c1=url(compile("../lib/super-ai1-catalog-learning.ts"));
const c2=url(compile("../lib/super-ai1-catalog-source.ts").replace('"./super-ai1-catalog-learning"',JSON.stringify(c1)));
const {prepareCatalogReview:prepare}=await import(url(compile("../lib/super-ai1-catalog-canary.ts").replace('"./super-ai1-catalog-source"',JSON.stringify(c2))));
const {parseIndustrialTubeRequest:parse,matchIndustrialEvidence:match}=await import(url(compile("../lib/super-ai1-industrial-evidence.ts")));
const uid=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const scope={organizationId:uid(1),userId:uid(2)};
const expected={catalogId:uid(3),companyId:uid(4)};
const fixture=process.env.SSS_C3_WORKER_FIXTURE;
const f=fixture?JSON.parse(readFileSync(fixture,"utf8")):null;
const run=(opts={})=>prepare(scope,expected,opts.snapshot??structuredClone(f.snapshot),opts.receipt??structuredClone(f.receipt),opts.gold??structuredClone(f.gold),opts.review??null,opts.now??f.now);
const review=(fingerprint,extra={})=>({fingerprint,reviewerId:uid(99),organizationId:scope.organizationId,reviewedAt:new Date(f.now).toISOString(),decision:"approved",...extra});
const ct=(name,fn)=>test(name,{skip:!f},fn);
ct("worker byte receipt, canonical private verification and independent gold agree 3/3",()=>{
  const r=run();assert.equal(r.status,"awaiting_review");assert.equal(r.exactRows,3);
  assert.match(r.fingerprint,/^[a-f0-9]{64}$/);assert.equal(r.canPublish,false);assert.deepEqual(r.joint,[]);
});
ct("review binds exact fingerprint and separate reviewer, no actual publication",()=>{
  const p=run();const r=run({review:review(p.fingerprint)});
  assert.equal(r.status,"reviewed_candidate");assert.equal(r.canPublish,false);
  assert.deepEqual(r.joint,[]);assert.equal(r.trainingAuthorized,false);
  assert.equal(run({review:review(p.fingerprint,{decision:"rejected"})}).status,"review_rejected");
  for(const extra of [{fingerprint:"a".repeat(64)},{reviewerId:scope.userId},{organizationId:uid(88)},{reviewedAt:new Date(f.now-1).toISOString()}])
    assert.equal(run({review:review(p.fingerprint,extra)}).status,"locked");
});
ct("changed bytes receipt, identity, revision and expiry cannot be accepted",()=>{
  for(const extra of [{documentSha256:"f".repeat(64)},{catalogId:uid(88)},{companyId:uid(88)},{edition:"2025"},{sourceUrl:"https://other.example.test/catalog.csv"},{publishedClaims:1},{checkedAt:new Date(f.now+1).toISOString()},{checkedAt:new Date(f.now-901000).toISOString()}])
    assert.equal(run({receipt:{...f.receipt,...extra}}).status,"locked");
  const s=structuredClone(f.snapshot);s.grant.status="revoked";
  assert.equal(run({snapshot:s}).status,"locked");
});
ct("no false exact claim from altered row, missing verification, or rejected source row",()=>{
  for(const part of ["receipt","gold"]){const v=structuredClone(f[part]);v.rows[0].dimensionsMm[2]=8;assert.equal(run({[part]:v}).status,"source_mismatch");}
  const s=structuredClone(f.snapshot);s.rows[0].verification=null;assert.equal(run({snapshot:s}).status,"source_mismatch");
  assert.equal(run({receipt:{...f.receipt,rejectedRows:1}}).status,"source_mismatch");
  assert.equal(run({receipt:{...f.receipt,rows:f.receipt.rows.slice(1)}}).status,"source_mismatch");
});
ct("duplicate or malformed facts and a self-authored gold set are blocked",()=>{
  const g=structuredClone(f.gold);g.rows.push(g.rows[0]);assert.equal(run({gold:g}).status,"source_mismatch");
  assert.equal(run({gold:{...f.gold,reviewerId:scope.userId}}).status,"locked");
  assert.equal(run({gold:{...f.gold,organizationId:uid(88)}}).status,"locked");
});
ct("only synthetic approved candidate feeds isolated B.1 query benchmark",()=>{
  const p=run();assert.equal(run({review:review(p.fingerprint)}).status,"reviewed_candidate");
  // This is a fixture-only joint projection. Production C.3 never emits joint
  // evidence or lets a private review bypass canonical publication.
  const joint=f.receipt.rows.map((r,i)=>({id:uid(20+i),companyId:expected.companyId,productScope:"structural tubes",sourceUrl:f.receipt.sourceUrl,sourceTitle:"Synthetic canary CSV",observedAt:f.receipt.checkedAt,rightsStatus:"link_only",kind:"exact",standard:r.standard,grade:r.grade,shape:r.shape,minMm:r.dimensionsMm,maxMm:[...r.dimensionsMm],locator:r.sourceLocator,evidenceStatus:"first_party_observed"}));
  const batch={...scope,country:"IT",directory:{status:"ready",data:{module:"producers",country:"IT",items:[{id:expected.companyId,name:"Synthetic mill",countryCode:"IT"}]}},claims:[],joint};
  for(const q of ["Chi produce 200x100x6 S355J2H EN 10219?","100x100x5 S235JRH EN 10219","Ø608x12 S355J2H EN 10210"]){
    const r=match(parse(q),scope,batch,f.now);assert.equal(r.matches[0].level,"exact_documented",q);
    assert.equal(r.matches[0].availability,"unknown");assert.equal(r.matches[0].manufacturerConfirmed,false);
    assert.equal(r.sources.length,1);
  }
  for(const q of ["200x100x8 S355J2H EN 10219","200x100x6 S235JRH EN 10219","200x100x6 S355J2H EN 10210"]){
    const r=match(parse(q),scope,batch,f.now);assert.equal(r.matches[0].level,"candidate",q);assert.deepEqual(r.sources,[]);
  }
  assert.equal(match(parse("200x100x6 S355J2H EN 10219"),{...scope,userId:uid(88)},batch,f.now).status,"locked");
});
test("production canary module has no publication or network route",()=>{
  assert.doesNotMatch(read("../lib/super-ai1-catalog-canary.ts"),/\b(fetch\(|\.rpc\(|\.insert\(|\.update\(|saveBuyerDistinta\(|createBuyerRfqCampaign\()/);
  assert.equal(prepare(scope,expected,null,null,null,null,0).status,"invalid_input");
});
