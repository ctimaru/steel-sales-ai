import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const compile = path => ts.transpileModule(read(path), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const url = s => "data:text/javascript;base64," + Buffer.from(s).toString("base64");
const intentUrl = url(compile("../lib/commercial-ai-native-intent.ts"));
const coreUrl = url(compile("../lib/super-ai1-agent-core.ts").replace('"./commercial-ai-native-intent"', JSON.stringify(intentUrl)));
const evidenceUrl = url(compile("../lib/super-ai1-industrial-evidence.ts"));
const { retrieveIndustrialKnowledge: retrieve, retrieveIndustrialKnowledgeForSpec: retrieveSpec, assessDimensionalObservation: assessDimension, classifyExploratoryLine: classify, organizeExploratoryCatalogs: organize } = await import(url(compile("../lib/super-ai1-knowledge-retrieval.ts").replace('"./super-ai1-agent-core"', JSON.stringify(coreUrl)).replace('"./super-ai1-industrial-evidence"', JSON.stringify(evidenceUrl))));
const uid = n => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const scope = { organizationId: uid(1), userId: uid(2) };
const query = "Chi produce 200x100x6 S355J2H EN 10219?";
const time = () => Date.parse("2026-12-08T12:00:00Z");
const atom = (n, kind, value, companyId = uid(10)) => ({ id: uid(n), companyId, productScope: "structural tubes", kind, value, sourceUrl: "https://example.test/technical", sourceTitle: "Fixture source", observedAt: "2026-12-01T00:00:00Z", rightsStatus: "link_only", evidenceStatus: "first_party_observed" });
const catalog = (n = 301, companyId = uid(10)) => ({ id: uid(n), companyId, title: "Synthetic catalogue", sourceUrl: "https://example.test/catalog.pdf", documentType: "official_pdf", languageCodes: ["it"], editionYear: 2026, rightsStatus: "link_only", sourceStatus: "official_link_observed" });
function fixture(country = "IT", page = 1, total = 19) {
  const calls = [];
  let access = { italy: true, europe: true };
  let current = { ...scope };
  const count = Math.min(18, Math.max(0, total - (page - 1) * 18));
  const items = Array.from({ length: count }, (_, i) => ({ id: uid(10 + i), name: `Fixture ${i + 1}`, countryCode: country }));
  const claims = items.length ? [atom(201, "technical_standard", "EN 10219"), atom(202, "steel_grade", "S355J2H"), atom(203, "dimension_range", "200x100x6")] : [];
  const catalogs = items.length ? [catalog()] : [];
  const readers = {
    isCountry: c => ["IT", "RO", "DE", "US"].includes(c),
    readScope: async () => ({ status: "ready", scope: current }),
    readAccess: async org => { calls.push(["access", org]); return { modules: { producers: access } }; },
    readDirectory: async (org, c, p, q) => { calls.push(["directory", org, c, p, q]); return { status: "ready", data: { module: "producers", country, page, total, limit: 18, items } }; },
    readClaims: async (org, ids, c) => { calls.push(["claims", org, ids, c]); return claims; },
    readCatalogs: async (org, ids) => { calls.push(["catalogs", org, ids]); return catalogs; },
  };
  return { readers, calls, items, claims, catalogs, setAccess: a => { access = a; }, setScope: s => { current = s; } };
}
const run = (f, country = "IT", page = 1, input = query) => retrieve(input, country, page, f.readers, time);
const denied = (status) => ({ status, matches: [], sources: [], observations: [], catalogs: [] });
test("Italy reads canonical candidate page, atomic observations and catalog links, never promotes them", async () => {
  const f = fixture(); const r = await run(f);
  assert.equal(r.status, "ready"); assert.equal(r.coverage, "page_only"); assert.equal(r.totalDirectoryCandidates, 19); assert.equal(r.hasMore, true); assert.equal(r.matches.length, 18);
  assert.ok(r.matches.every(m => m.level === "candidate" && m.availability === "unknown" && !m.manufacturerConfirmed));
  assert.equal(r.exactCombinationConfirmed, false); assert.equal(r.availabilityConfirmed, false); assert.equal(r.mode, "italy_documented_filters");
  assert.equal(r.observations.find(c => c.kind === "dimension_range").value, "200x100x6"); assert.equal(r.catalogs[0].sourceUrl, catalog().sourceUrl);
  assert.deepEqual(f.calls.filter(c => c[0] === "claims")[0], ["claims", scope.organizationId, f.items.map(c => c.id), "IT"]);
});
test("Europe checks Europe PRO and never calls the Italy-only catalog index", async () => {
  const f = fixture("RO"); f.setAccess({ italy: false, europe: true }); const r = await run(f, "RO");
  assert.equal(r.status, "ready"); assert.equal(r.mode, "europe_directory_page"); assert.equal(r.catalogStatus, "not_supported"); assert.deepEqual(r.catalogs, []); assert.ok(!f.calls.some(c => c[0] === "catalogs"));
});
test("Italy-only entitlement cannot read Europe even with a valid tenant", async () => {
  const f = fixture("RO"); f.setAccess({ italy: true, europe: false }); assert.deepEqual(await run(f, "RO"), denied("locked")); assert.ok(!f.calls.some(c => c[0] === "directory"));
});
test("Unknown access is unavailable, explicit absence is locked", async () => {
  const f = fixture(); f.readers.readAccess = async () => null; assert.deepEqual(await run(f), denied("unavailable"));
  const g = fixture(); g.setAccess({ italy: false, europe: true }); assert.deepEqual(await run(g), denied("locked"));
});
test("Invalid query, page, country and RFQ intents do not read anything", async () => {
  const f = fixture();
  for (const [c,p,q] of [["US",1,query],["ZZ",1,query],["it",1,query],["IT",0,query],["IT",1.1,query],["IT",10001,query],["IT",1,"Chi produce Ø608?"],["IT",1,"Invia RFQ ai fornitori 200x100x6 S355 EN 10219"]]) assert.deepEqual(await run(f,c,p,q), denied("invalid_input"));
  assert.deepEqual(f.calls, []);
});
test("Unauthenticated or unavailable session does not call PRO reader", async () => {
  for (const status of ["locked", "unavailable"]) { const f = fixture(); f.readers.readScope = async () => ({ status }); assert.deepEqual(await run(f), denied(status)); assert.deepEqual(f.calls, []); }
});
test("Scope switch during retrieval withholds all records", async () => {
  const f = fixture(); const original = f.readers.readClaims; f.readers.readClaims = async (...a) => { const r = await original(...a); f.setScope({ ...scope, organizationId: uid(99) }); return r; };
  assert.deepEqual(await run(f), denied("locked")); assert.ok(!f.calls.some(c => c[0] === "catalogs"));
});
test("Revocation after catalog read withholds all records", async () => {
  const f = fixture(); const original = f.readers.readCatalogs; f.readers.readCatalogs = async (...a) => { const r = await original(...a); f.setAccess({ italy: false, europe: true }); return r; };
  assert.deepEqual(await run(f), denied("locked"));
});
test("Unknown or locked directory is never interpreted as an empty successful page", async () => {
  for (const [value,status] of [[null,"unavailable"],[{status:"locked",data:null},"locked"],[{status:"unavailable",data:null},"unavailable"]]) { const f = fixture(); f.readers.readDirectory = async () => value; assert.deepEqual(await run(f), denied(status)); assert.ok(!f.calls.some(c => c[0] === "claims")); }
});
test("Wrong country, malformed page length or duplicate IDs fail closed before claims", async () => {
  for (const mutate of [f => f.items[0].countryCode = "RO", f => f.items.pop(), f => f.items[1].id = f.items[0].id]) { const f = fixture(); mutate(f); assert.deepEqual(await run(f), denied("unavailable")); assert.ok(!f.calls.some(c => c[0] === "claims")); }
});
test("Foreign claim and foreign catalog are rejected, not exposed", async () => {
  const a = fixture(); a.claims.push(atom(210,"steel_grade","S355",uid(999))); assert.deepEqual(await run(a), denied("unavailable"));
  const b = fixture(); b.catalogs.push(catalog(302,uid(999))); assert.deepEqual(await run(b), denied("unavailable"));
});
test("Unavailable claims/catalogs or malformed link fail closed", async () => {
  const a = fixture(); a.readers.readClaims = async () => null; assert.deepEqual(await run(a), denied("unavailable"));
  const b = fixture(); b.readers.readCatalogs = async () => null; assert.deepEqual(await run(b), denied("unavailable"));
  const c = fixture(); c.catalogs[0].sourceUrl = "https://user:pass@example.test"; assert.deepEqual(await run(c), denied("unavailable"));
});
test("Claim and catalog caps explicitly indicate possible truncation", async () => {
  const f = fixture(); f.claims.length = 0; f.catalogs.length = 0;
  for(let i=0;i<160;i++) f.claims.push(atom(1000+i,"dimension_range","200x100x6"));
  for(let i=0;i<60;i++) f.catalogs.push(catalog(2000+i));
  const r = await run(f); assert.equal(r.status,"ready"); assert.equal(r.claimsAtLimit,true); assert.equal(r.catalogsAtLimit,true);
});
test("Authorized empty and last pages are distinguishable; no unnecessary claim reads", async () => {
  const a = fixture("IT",1,0); const r = await run(a); assert.equal(r.status,"ready"); assert.equal(r.totalDirectoryCandidates,0); assert.equal(r.hasMore,false); assert.deepEqual(r.matches,[]); assert.ok(!a.calls.some(c => c[0] === "claims" || c[0] === "catalogs"));
  const b = fixture("IT",2,19); const last = await run(b,"IT",2); assert.equal(last.status,"ready"); assert.equal(last.matches.length,1); assert.equal(last.hasMore,false);
});
test("Evidence and catalog extra fields do not cross the result boundary", async () => {
  const f = fixture(); f.claims[0].secret = "private note"; f.catalogs[0].secret = "private note"; const r = await run(f); assert.equal(r.status,"ready"); assert.doesNotMatch(JSON.stringify(r), /private note/);
});
test("Server entrypoint uses canonical readers, real getUser, active membership and no writer", () => {
  const source = read("../lib/super-ai1-knowledge-server.ts");
  assert.match(source, /import "server-only"/); assert.match(source, /\.auth\.getUser\(\)/); assert.match(source,/\.eq\("status", "active"\)/);
  for(const name of ["getNetworkProAccess","getNetworkProScopedDirectory","getProducerFilteredDirectory","getProducerTechnicalClaims","getNetworkProducerCatalogLinks","lr5_account_lifecycle_state","lr5_current_legal_acceptance_state"]) assert.ok(source.includes(name),name);
  assert.doesNotMatch(source,/service_role|\.insert\(|\.update\(|\.delete\(|\.upsert\(|claim_pending_organization_invitations|\.signOut\(|"use server"|fetch\(/);
  assert.match(source,/includeMentions: false/); assert.match(source,/filtered\?\.result \?\? null/);
});

// Exercise the actual server wrapper against substituted auth/RPC readers.
// This is an offline contract test, not a hosted authentication or RLS proof.
const names = ["createClient", "isNetworkFrontendEnabled", "isSupportedNetworkCountry", "getNetworkProAccess", "getNetworkProScopedDirectory", "getProducerFilteredDirectory", "getProducerTechnicalClaims", "getNetworkProducerCatalogLinks"];
const bridge = url(names.map(n => `export const ${n} = (...a) => globalThis.__sssB2Fixture.${n}(...a);`).join("\n"));
const retrievalUrl = url(compile("../lib/super-ai1-knowledge-retrieval.ts").replace('"./super-ai1-agent-core"', JSON.stringify(coreUrl)).replace('"./super-ai1-industrial-evidence"', JSON.stringify(evidenceUrl)));
const serverCompiled = compile("../lib/super-ai1-knowledge-server.ts").replace('import "server-only";', "").replace(/"@\/lib\/[^"\n]+"/g, JSON.stringify(bridge)).replace('"./super-ai1-knowledge-retrieval"', JSON.stringify(retrievalUrl));
const { readIndustrialKnowledgeForWorkspace: liveWrapper } = await import(url(serverCompiled));
function wrapperFixture(country = "IT") {
  const f = fixture(country, 1, 1);
  const calls = [];
  const state = { user: { id: scope.userId }, life: { authenticated: true, access_suspended: false }, legal: { authenticated: true, accepted: true }, memberships: [{ organization_id: scope.organizationId, is_default: true, status: "active" }], org: { id: scope.organizationId, onboarding_status: "active" }, enabled: true };
  const db = {
    auth: { getUser: async () => ({ data: { user: state.user }, error: null }) },
    rpc: async name => ({ data: name === "lr5_account_lifecycle_state" ? state.life : state.legal, error: null }),
    from: table => { const builder = { select: () => builder, eq: () => builder, maybeSingle: async () => ({ data: state.org, error: null }), then: resolve => resolve({ data: state.memberships, error: null }) }; assert.ok(["organizations", "organization_memberships"].includes(table)); return builder; },
  };
  globalThis.__sssB2Fixture = {
    createClient: async () => db,
    isNetworkFrontendEnabled: () => state.enabled,
    isSupportedNetworkCountry: f.readers.isCountry,
    getNetworkProAccess: f.readers.readAccess,
    getNetworkProScopedDirectory: async a => { calls.push(["europe", a]); return f.readers.readDirectory(a.organizationId,a.country,a.page,{}); },
    getProducerFilteredDirectory: async a => { calls.push(["italy", a]); return { result: await f.readers.readDirectory(a.organizationId,"IT",a.page,{}) }; },
    getProducerTechnicalClaims: f.readers.readClaims,
    getNetworkProducerCatalogLinks: f.readers.readCatalogs,
  };
  return { f, state, calls };
}
test("Server wrapper derives tenant from active session and applies documented-only IT filters", async () => {
  const { calls } = wrapperFixture(); const r = await liveWrapper(query,"IT"); assert.equal(r.status,"ready");
  const [kind,a] = calls[0]; assert.equal(kind,"italy"); assert.equal(a.organizationId,scope.organizationId); assert.equal(a.q,""); assert.deepEqual(a.filters.standards,["EN 10219"]); assert.deepEqual(a.filters.grades,["S355J2H"]); assert.equal(a.filters.documentedOnly,true); assert.equal(a.filters.includeMentions,false);
});
test("Server wrapper routes European country through scoped producer RPC", async () => {
  const { calls } = wrapperFixture("DE"); const r = await liveWrapper(query,"DE"); assert.equal(r.status,"ready"); assert.deepEqual(calls,[["europe",{ organizationId:scope.organizationId,module:"producers",country:"DE",page:1 }]]);
});
test("Server wrapper denies missing session, suspended account/organization and unaccepted legal terms", async () => {
  for(const mutate of [s=>s.user=null,s=>s.life.access_suspended=true,s=>s.legal.accepted=false,s=>s.org.onboarding_status="suspended"]) { const {state,calls}=wrapperFixture(); mutate(state); assert.deepEqual(await liveWrapper(query,"IT"),denied("locked")); assert.deepEqual(calls,[]); }
});
test("Server wrapper refuses ambiguous memberships and does not choose an arbitrary tenant", async () => {
  const {state,calls}=wrapperFixture(); state.memberships=[{organization_id:uid(1),is_default:false,status:"active"},{organization_id:uid(9),is_default:false,status:"active"}]; assert.deepEqual(await liveWrapper(query,"IT"),denied("locked")); assert.deepEqual(calls,[]);
});
test("Server wrapper respects Network rollback switch", async () => {
  const {state,calls}=wrapperFixture(); state.enabled=false; assert.deepEqual(await liveWrapper(query,"IT"),denied("unavailable")); assert.deepEqual(calls,[]);
});


// A.6.8: representative shapes and source scopes observed in the production
// ledger; deliberately synthetic identities, dates and URLs.
const roundSpec={standard:"EN 10219",grade:"S355",shape:"CHS",mm:[323.9,10]};
const dim=(n,value,productScope="en-10219-structural",companyId=uid(10))=>({...atom(n,"dimension_range",value,companyId),productScope});
test("A.6.8 first-party dimensional envelopes distinguish both axes, outer only and outside",()=>{
  assert.equal(assessDimension(dim(1,"Tondo: Ø 20–508 mm; sp. 1,5–12,5 mm"),roundSpec),"within_outer_and_wall_ranges");
  assert.equal(assessDimension(dim(2,"Tondo: Ø 16,75–406,4 mm; sp. 1,3–16 mm","carbon-welded"),roundSpec),"within_outer_and_wall_ranges");
  assert.equal(assessDimension(dim(3,"Tondo: Ø 12–355,6 mm","en-10219-carbon"),roundSpec),"within_outer_range_only");
  assert.equal(assessDimension(dim(4,"Tondo: Ø 21,3–114,3 mm (gamma EN10219)"),roundSpec),"outside_reported_range");
  assert.equal(assessDimension(dim(5,"Tondo: Ø 12–355,6 mm; sp. 1–8 mm"),roundSpec),"outside_reported_range");
  assert.equal(assessDimension(dim(6,"Round tube outside diameter Ø16–323.9 mm (published range)","welded-steel-tubes"),roundSpec),"within_outer_range_only");
  assert.equal(assessDimension(dim(7,"Ø 323,9 × 10 mm"),roundSpec),"dimension_observed");
  assert.equal(assessDimension(dim(8,"CHS: outside diameter 14–168.3 mm"),roundSpec),"outside_reported_range");
});
test("A.6.8 shape-specific metric ranges reject ambiguous, mixed-scope and non-joint claims",()=>{
  const rhs={...roundSpec,shape:"RHS",mm:[200,100,6]};
  const shs={...roundSpec,shape:"SHS",mm:[100,100,6]};
  assert.equal(assessDimension(dim(1,"Rettangolare: 20×10–400×200 mm; sp. 1,5–12,5 mm"),rhs),"within_outer_and_wall_ranges");
  assert.equal(assessDimension(dim(2,"RHS: 20×10–200×100 mm"),rhs),"within_outer_range_only");
  assert.equal(assessDimension(dim(3,"Quadro: 15×15–300×300 mm; sp. 1,5–12,5 mm"),shs),"within_outer_and_wall_ranges");
  assert.equal(assessDimension(dim(4,"SHS: 14×14–150×150 mm"),shs),"within_outer_range_only");
  for(const [value,scope,spec] of [
    ["Tondo: Ø 6–323,9 mm; sp. 1–6 mm","inox-welded-sections",roundSpec],
    ["Tondo: Ø 20–508 mm; sp. 1,5–12,5 mm","en-10210-structural",roundSpec],
    ["Tondo: Ø 20–508 mm (gamma EN10210)","carbon-welded",roundSpec],
    ["Gamma aggregata tubi saldati: 8–406,4 mm; sp. 0,3–16 mm","carbon-welded",roundSpec],
    ["Spessore famiglia carbonio: 1,25–12,5 mm","en-10219-carbon",roundSpec],
    ["7in HFI mill: OD 2–7 5/8 inches; wall 3–10 mm","hfi-structural-tubes",roundSpec],
    ["Tondo: Ø 508–20 mm","en-10219-structural",roundSpec],
    ["Tondo: Ø 20–508 mm; sp. 12–1 mm","en-10219-structural",roundSpec],
    ["Tondo: Ø 20–1.000 mm","en-10219-structural",roundSpec],
    ["Tondo: Ø 20–508 mm; esclusi diametri 300–400 mm","en-10219-structural",roundSpec],
    ["Tondo: Ø 20–508 mm; sp. 1,5–12,5 mm","unknown",roundSpec],
    ["Rettangolare: 10×20–400×200 mm","en-10219-structural",rhs],
    ["Quadro: 15×15–300×250 mm","en-10219-structural",shs],
    ["Quadro: 15×15–300×300 mm","en-10219-structural",roundSpec]
  ])assert.equal(assessDimension(dim(9,value,scope),spec),null,value);
});
test("A.6.8 range ranking retains provenance, does not fuse family thickness, and never confirms a SKU",async()=>{
  const f=fixture("IT",1,4);
  f.claims.length=0;f.catalogs.length=0;
  f.claims.push(
    dim(201,"Tondo: Ø 21,3–114,3 mm","en-10219-structural",uid(10)),
    dim(202,"Tondo: Ø 20–508 mm; sp. 1,5–12,5 mm","en-10219-structural",uid(11)),
    dim(203,"Tondo: Ø 16,75–406,4 mm; sp. 1,3–16 mm","carbon-welded",uid(12)),
    dim(204,"Tondo: Ø 12–355,6 mm","en-10219-carbon",uid(13)),
    dim(205,"Spessore famiglia carbonio: 1,25–12,5 mm","en-10219-carbon",uid(13)),
    dim(206,"Tondo: Ø 6–323,9 mm; sp. 1–6 mm","inox-welded-sections",uid(13))
  );
  const r=await retrieveSpec(roundSpec,"IT",1,f.readers,time,scope);
  assert.equal(r.status,"ready");
  const x=classify("row",true,r);
  assert.deepEqual(x.producers.map(p=>[p.companyId,p.level]),[
    [uid(11),"range_axes_observed"],[uid(12),"range_axes_observed"],[uid(13),"range_outer_observed"],[uid(10),"outside_observed_range"]
  ]);
  assert.ok(x.producers.every(p=>!p.exactCombinationConfirmed&&!p.availabilityConfirmed));
  assert.deepEqual(x.producers[2].dimensions,[{sourceId:uid(204),status:"within_outer_range_only"}]);
  assert.equal(x.producers[2].observations.length,1);
  assert.equal(r.exactCombinationConfirmed,false);
});
test("A.6.8 source-linked documents first, title hints second and other documents retained",()=>{
  const a={...catalog(401),title:"Tubi saldati",sourceUrl:"https://example.test/technical"};
  const b={...catalog(402),title:"Structural tubes catalogue",sourceUrl:"https://example.test/structural.pdf"};
  const c={...catalog(403),title:"Inox catalogue",sourceUrl:"https://example.test/inox.pdf"};
  const d={...catalog(404),title:"Carbon Footprint ISO 14064",sourceUrl:"https://example.test/environment.pdf"};
  const e={...catalog(405),title:"General catalogue",sourceUrl:"https://example.test/general.pdf"};
  const x=organize([d,c,e,b,a],[dim(1,"Tondo: Ø 20–508 mm")],roundSpec);
  assert.deepEqual(x.catalogs.map(c=>c.id),[a.id,b.id]);
  assert.deepEqual(new Set(x.otherCatalogs.map(c=>c.id)),new Set([c.id,d.id,e.id]));
  assert.equal(x.catalogs.length+x.otherCatalogs.length,5);
});
