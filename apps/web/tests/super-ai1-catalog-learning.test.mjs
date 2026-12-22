import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
const compile = path => ts.transpileModule(readFileSync(new URL(path, import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const url = s => "data:text/javascript;base64," + Buffer.from(s).toString("base64");
const { learnCatalogFacts: learn } = await import(url(compile("../lib/super-ai1-catalog-learning.ts")));
const { parseIndustrialTubeRequest: parse, matchIndustrialEvidence: match } = await import(url(compile("../lib/super-ai1-industrial-evidence.ts")));
const uid = n => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const scope = { organizationId: uid(1), userId: uid(2) };
const now = Date.parse("2026-12-08T14:00:00Z");
const doc = { id: uid(10), companyId: uid(11), title: "Synthetic approved catalog", sourceUrl: "https://example.test/catalog.pdf", sourceStatus: "official_link_observed", rightsStatus: "link_only", documentSha256: "a".repeat(64), observedAt: "2026-12-01T12:00:00Z", revisionStatus: "current" };
const grant = { id: uid(12), catalogId: doc.id, companyId: doc.companyId, sourceUrl: doc.sourceUrl, documentSha256: doc.documentSha256, purpose: "derive_facts", status: "active", validFrom: "2026-11-30T00:00:00Z", expiresAt: "2027-01-01T00:00:00Z" };
const row = { id: uid(20), page: 4, row: 2, rowSha256: "b".repeat(64), basis: "explicit_row_cells", standard: "EN10219", grade: "s355j2h", shape: "RHS", unit: "mm", width: "100", height: "200", diameter: null, thickness: "6,0" };
const batch = (extra = {}) => ({ ...scope, authorizedCompanyIds: [doc.companyId], document: { ...doc }, grant: { ...grant }, rows: [{ ...row }], reviews: [], ...extra });
const run = b => learn(scope, b, now);
const review = (b, decision = "approved") => ({ rowId: b.rows[0].id, fingerprint: run(b).facts[0].fingerprint, grantId: grant.id, reviewerId: uid(99), reviewedAt: "2026-12-07T12:00:00Z", decision });
const matched = r => match(parse("Chi produce 200x100x6 S355J2H EN 10219?"), scope, { ...scope, country: "IT", directory: { status:"ready", data:{module:"producers",country:"IT",items:[{id:doc.companyId,name:"Synthetic mill",countryCode:"IT"}]} }, claims: [], joint:r.joint }, now);
test("complete row is a proposal, not exact knowledge before independent review", () => {
  const b = batch(); const r = run(b);
  assert.equal(r.status,"ready"); assert.equal(r.facts[0].disposition,"awaiting_review"); assert.deepEqual(r.facts[0].dimensionsMm,[200,100]); assert.equal(r.facts[0].thicknessMm,6); assert.deepEqual(r.joint,[]);
});
test("approved same-row evidence integrates with B.1 matcher", () => {
  const b = batch(); b.reviews = [review(b)]; const r = run(b);
  assert.equal(r.facts[0].disposition,"approved"); assert.deepEqual(r.joint[0].minMm,[200,100,6]); assert.equal(r.joint[0].locator,"page 4 row 2");
  assert.equal(matched(r).matches[0].level,"exact_documented"); assert.equal(matched(r).matches[0].availability,"unknown");
  assert.equal(r.trainingAuthorized,false); assert.equal(r.manufacturerConfirmed,false);
});
test("legacy size index never inherits grade or thickness", () => {
  const b = batch({rows:[{...row,basis:"legacy_pdf_size_only",grade:null,thickness:null}]}); b.reviews=[review(b)];
  const r=run(b); assert.equal(r.facts[0].disposition,"partial"); assert.deepEqual(r.facts[0].missing,["grade","thickness"]); assert.deepEqual(r.joint,[]);
  for(const extra of [{grade:"S355J2H"},{thickness:6}]) assert.equal(run(batch({rows:[{...b.rows[0],...extra}]})).status,"invalid_input");
});
test("partial explicit cells stay partial and never join separate rows", () => {
  const b=batch({rows:[{...row,grade:null},{...row,id:uid(21),row:3,thickness:null}]}); const r=run(b);
  assert.equal(r.status,"ready"); assert.equal(r.facts.length,2); assert.ok(r.facts.every(f=>f.disposition==="partial")); assert.deepEqual(r.joint,[]);
});
test("separate fact grant required; official link alone does not permit learning", () => {
  for(const g of [null,{...grant,status:"revoked"},{...grant,purpose:"link_only"},{...grant,purpose:"train_model"},{...grant,expiresAt:"2026-12-08T14:00:00Z"},{...grant,validFrom:"2026-12-09T00:00:00Z"},{...grant,documentSha256:"c".repeat(64)},{...grant,catalogId:uid(99)},{...grant,sourceUrl:"https://other.test"}]) { const r=run(batch({grant:g})); assert.equal(r.status,"locked"); assert.deepEqual(r.facts,[]); }
});
test("superseded revision and foreign company or scope are denied", () => {
  for(const b of [batch({document:{...doc,revisionStatus:"superseded"}}),batch({authorizedCompanyIds:[uid(99)]}),batch({organizationId:uid(99)}),batch({userId:uid(99)})]) assert.equal(run(b).status,"locked");
});
test("malformed source, future date and bad hashes denied", () => {
  for(const extra of [{sourceUrl:"http://example.test"},{sourceUrl:"https://user:pass@example.test"},{sourceUrl:"https://example.test/#other"},{observedAt:"2027-01-01T00:00:00Z"},{documentSha256:"fake"},{sourceStatus:"unknown"}]) assert.equal(run(batch({document:{...doc,...extra}})).status,"invalid_input");
});
test("strict shapes and decimal mm; no weights or ambiguous grades as thickness", () => {
  for(const extra of [{unit:"inch"},{thickness:"6-8"},{thickness:"6 kg/m"},{thickness:60},{thickness:6.0001},{grade:"S355/S235"},{standard:"EN 10219/10210"},{shape:"CHS"},{shape:"SHS"},{width:0},{page:0},{rowSha256:"missing"},{basis:"inferred_header"}]) assert.equal(run(batch({rows:[{...row,...extra}]})).status,"invalid_input",JSON.stringify(extra));
});
test("round and square normalize explicit geometry", () => {
  const b=batch({rows:[{...row,shape:"CHS",width:null,height:null,diameter:"608,5",thickness:10},{...row,id:uid(21),row:3,shape:"SHS",width:100,height:100,thickness:5}]});const r=run(b);
  assert.equal(r.status,"ready"); assert.deepEqual(r.facts.map(f=>f.dimensionsMm),[[608.5],[100,100]]);
});
test("exact replay deduplicated; conflicting same row locator blocked", () => {
  const a=run(batch({rows:[{...row},{...row}]})); assert.equal(a.replays,1); assert.equal(a.facts.length,1);
  for(const other of [{...row,id:uid(21)},{...row,thickness:8},{...row,row:3}]) {const r=run(batch({rows:[{...row},other]}));assert.equal(r.status,"conflicting");assert.deepEqual(r.joint,[]);}
});
test("review binds current digest, normalized fact, grant, time and distinct record", () => {
  const b=batch(); const r=review(b);
  for(const extra of [{fingerprint:"d".repeat(64)},{grantId:uid(99)},{reviewerId:"unknown"},{reviewedAt:"2026-11-29T00:00:00Z"},{reviewedAt:"2027-01-01T00:00:00Z"},{rowId:uid(99)}]) assert.equal(run({...b,reviews:[{...r,...extra}]}).status,"invalid_input");
  assert.equal(run({...b,reviews:[r,r]}).status,"invalid_input");
  assert.equal(run({...b,rows:[{...row,thickness:8}],reviews:[r]}).status,"invalid_input");
});
test("removed evidence withheld, conflicting review blocks B.1 exact selection", () => {
  const b=batch(); const removed=run({...b,reviews:[review(b,"removed")]});assert.equal(removed.removed,1);assert.deepEqual(removed.facts,[]);assert.deepEqual(removed.joint,[]);
  const conflict=run({...b,reviews:[review(b,"conflicting")]});assert.equal(conflict.joint[0].evidenceStatus,"conflicting");assert.equal(matched(conflict).matches[0].level,"conflicting");
});
test("bounded input and no raw text, private notes or training payload emitted", () => {
  const b=batch();b.rows[0].privateNote="private content";b.document.rawText="full copyrighted page";b.grant.secret="private credential";
  const r=run(b);assert.equal(r.status,"ready");assert.doesNotMatch(JSON.stringify(r),/private content|full copyrighted page|private credential/);
  assert.equal(run(batch({rows:Array.from({length:161},()=>row)})).status,"invalid_input");
});
