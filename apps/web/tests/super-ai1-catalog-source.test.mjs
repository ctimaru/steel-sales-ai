import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
const compile = path => ts.transpileModule(readFileSync(new URL(path,import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const url = s => "data:text/javascript;base64,"+Buffer.from(s).toString("base64");
const c1 = url(compile("../lib/super-ai1-catalog-learning.ts"));
const {projectCanonicalCatalog:project} = await import(url(compile("../lib/super-ai1-catalog-source.ts").replace('"./super-ai1-catalog-learning"',JSON.stringify(c1))));
const uid=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const scope={organizationId:uid(1),userId:uid(2)};
const expected={catalogId:uid(3),companyId:uid(4)};
const now=Date.parse("2026-12-08T15:00:00Z");
const doc="a".repeat(64), source="https://mill.example.test/catalog.pdf";
const before="2026-12-01T10:00:00Z", checked="2026-12-01T10:02:00+00:00", verified="2026-12-01T10:02:00+00:00", observed="2026-12-02T10:00:00Z";
const row={id:uid(5),catalog_id:expected.catalogId,company_id:expected.companyId,document_sha256:doc,source_locator:"pdf_page:4:line:2",source_page:4,source_line:2,source_line_sha256:"b".repeat(64),standard:"EN10219",grade:"S355J2H",shape:"RHS",dimensions_mm:[100,200,6],evidence_status:"pending_verification",extraction_method:"pypdf_layout_exact_line_v1",observed_at:observed,verification:null};
const batch=()=>({contract:"super-ai1-c2-canonical-snapshot-v1",status:"eligible",grant:{catalog_id:expected.catalogId,company_id:expected.companyId,document_sha256:doc,source_url:source,edition:"2026",document_format:"pdf",rights:["extract","store_derived","use_in_producer_search"],verification_method:"verified_company_authorization",verified_at:verified,expires_at:"2027-01-01T00:00:00Z",status:"approved",revoked_at:null},submission:{catalog_id:expected.catalogId,company_id:expected.companyId,document_sha256:doc,source_url:source,edition:"2026",document_format:"pdf",state:"in_analysis",uploaded_at:before,source_checked_at:checked,source_match_sha256:doc,withdrawn_at:null},producer:{id:expected.companyId,name:"Synthetic producer",country_code:"IT",website_domain:"mill.example.test",publication_status:"published",archived_at:null,role_active:true,owner_authority_current:true},rows:[structuredClone(row)]});
const run=b=>project(scope,expected,b,now);
function csv() {
  const b=batch();b.grant.document_format=b.submission.document_format="csv";b.grant.source_url=b.submission.source_url="https://mill.example.test/catalog.csv";
  Object.assign(b.rows[0],{source_locator:"csv_row:2",source_page:null,source_line:null,source_line_sha256:null,extraction_method:null,verification:{candidate_row_id:row.id,catalog_id:row.catalog_id,company_id:row.company_id,document_sha256:doc,source_locator:"csv_row:2",verification_method:"licensed_csv_exact_row_v1",evidence_status:"source_verified",verified_at:"2026-12-03T10:00:00Z",stale_at:null}});
  return b;
}
test("canonical PDF candidate enters C.1 without fabricated review",()=>{const r=run(batch());assert.equal(r.status,"ready_private");assert.equal(r.pdfFacts[0].disposition,"awaiting_review");assert.deepEqual(r.pdfFacts[0].dimensionsMm,[200,100]);assert.equal(r.pdfFacts[0].thicknessMm,6);assert.deepEqual(r.joint,[]);assert.equal(r.canPublish,false);assert.equal(r.trainingAuthorized,false);});
test("canonical CSV source verification remains private and preserves locator",()=>{const r=run(csv());assert.equal(r.status,"ready_private");assert.equal(r.verifiedCsv.length,1);assert.equal(r.verifiedCsv[0].sourceLocator,"csv_row:2");assert.deepEqual(r.verifiedCsv[0].dimensionsMm,[200,100,6]);assert.deepEqual(r.joint,[]);assert.deepEqual(r.pdfFacts,[]);});
test("unverified CSV excluded",()=>{const b=csv();b.rows[0].verification=null;assert.deepEqual(run(b).verifiedCsv,[]);});
test("empty or ineligible snapshot returns no rights",()=>{assert.equal(run({contract:"super-ai1-c2-canonical-snapshot-v1",status:"ineligible"}).status,"locked");assert.equal(run(null).status,"invalid_input");});
test("exact grant/submission/revision binding",()=>{for(const [part,k,v] of [["grant","catalog_id",uid(9)],["submission","source_match_sha256","c".repeat(64)],["submission","edition","2025"],["submission","source_url","https://else.test"],["producer","id",uid(9)],["grant","status","revoked"],["grant","revoked_at",before],["grant","verification_method","producer_signed_license"],["grant","rights",["extract"]],["grant","expires_at","2026-12-08T15:00:00Z"],["submission","withdrawn_at",before],["submission","state","withdrawn"],["producer","owner_authority_current",false],["producer","role_active",false],["producer","publication_status","draft"],["producer","website_domain","other.test"]]){const b=batch();b[part][k]=v;assert.equal(run(b).status,"locked",part+"."+k);}});
test("verified and observed timestamps cannot be in future or out of sequence",()=>{for(const [part,key,val] of [["grant","verified_at","2026-12-09T10:00:00Z"],["submission","source_checked_at","2026-11-30T00:00:00Z"],["grant","expires_at","not a date"]]){const b=batch();b[part][key]=val;assert.equal(run(b).status,"locked");}});
test("PDF row provenance cannot be borrowed or self-promoted",()=>{for(const extra of [{company_id:uid(9)},{document_sha256:"c".repeat(64)},{source_line:3},{source_line_sha256:"missing"},{source_page:16},{evidence_status:"stale"},{verification:{evidence_status:"source_verified"}},{extraction_method:"llm_guess"},{standard:"EN10219/10210"},{dimensions_mm:[200,100,60]},{observed_at:"2026-11-30T00:00:00Z"}]){const b=batch();Object.assign(b.rows[0],extra);assert.equal(run(b).status,"invalid_input",JSON.stringify(extra));}});
test("CSV verification must bind row identity, current digest and source locator",()=>{for(const extra of [{source_locator:"csv_row:3"},{candidate_row_id:uid(9)},{document_sha256:"c".repeat(64)},{stale_at:before},{evidence_status:"stale"},{verification_method:"model_review"},{verified_at:"2026-12-09T00:00:00Z"}]){const b=csv();Object.assign(b.rows[0].verification,extra);assert.equal(run(b).status,"invalid_input");}});
test("duplicates and overlong batches fail closed",()=>{const a=batch();a.rows.push(structuredClone(row));assert.equal(run(a).status,"conflicting");const b=batch();b.rows=Array.from({length:161},()=>row);assert.equal(run(b).status,"invalid_input");});
test("no submission private IDs, license refs or raw content escape projection",()=>{const b=batch();b.grant.verification_reference="private-reference";b.submission.object_path="private-object";b.submission.submitted_by=uid(99);b.rows[0].raw_text="full raw page";const r=run(b);assert.equal(r.status,"ready_private");assert.doesNotMatch(JSON.stringify(r),/private-reference|private-object|full raw page|000000000099/);});
test("no implicit customer projection or writes",()=>{const s=readFileSync(new URL("../lib/super-ai1-catalog-source.ts",import.meta.url),"utf8");assert.doesNotMatch(s,/fetch\(|\.rpc\(|\.insert\(|\.update\(|"use server"/);});

test("disposable PostgreSQL snapshots project through the same C.2 adapter",{skip:!process.env.SSS_C2_SQL_FIXTURES},()=>{
  const read=name=>JSON.parse(readFileSync(process.env.SSS_C2_SQL_FIXTURES+"/"+name,"utf8"));
  const at=Date.now();
  const pdf=project(scope,expected,read("c2-pdf.json"),at);
  const csvResult=project(scope,{catalogId:uid(6),companyId:expected.companyId},read("c2-csv.json"),at);
  assert.equal(pdf.status,"ready_private");assert.equal(pdf.pdfFacts[0].disposition,"awaiting_review");assert.deepEqual(pdf.joint,[]);
  assert.equal(csvResult.status,"ready_private");assert.equal(csvResult.verifiedCsv[0].sourceLocator,"csv_row:2");assert.deepEqual(csvResult.joint,[]);
  for(const name of ["c2-denied.json","c2-revoked.json","c2-owner-lost.json"]) assert.equal(project(scope,expected,read(name),at).status,"locked");
});
