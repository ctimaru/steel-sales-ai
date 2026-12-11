import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
const compile = path => ts.transpileModule(readFileSync(new URL(path, import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const url = s => "data:text/javascript;base64," + Buffer.from(s).toString("base64");
const intentUrl = url(compile("../lib/commercial-ai-native-intent.ts"));
const { runAgentMission: run } = await import(url(compile("../lib/super-ai1-agent-core.ts").replace('"./commercial-ai-native-intent"', JSON.stringify(intentUrl))));
const { parseIndustrialTubeRequest: parse, matchIndustrialEvidence: match, createIndustrialEvidenceAdapter: adapter } = await import(url(compile("../lib/super-ai1-industrial-evidence.ts")));
const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const scope = { organizationId: uuid(1), userId: uuid(2) };
const now = Date.parse("2026-12-08T12:00:00Z");
const query = "Chi produce 200x100x6 S355J2H EN 10219?";
const q = parse(query);
const source = (n, c = 10) => ({ id: uuid(n), companyId: uuid(c), productScope: "structural tubes", sourceUrl: "https://example.test/catalog.pdf", sourceTitle: "Synthetic catalog", observedAt: "2026-12-01T00:00:00Z", rightsStatus: "link_only", evidenceStatus: "first_party_observed" });
const exact = (n = 101, c = 10) => ({ ...source(n, c), kind: "exact", shape: "RHS", standard: "EN 10219", grade: "S355J2H", minMm: [200, 100, 6], maxMm: [200, 100, 6], locator: "page 4 row 2" });
const range = (n = 102, c = 11) => ({ ...exact(n, c), kind: "range", minMm: [150, 80, 4], maxMm: [300, 150, 10] });
const atom = (n, kind, value, c = 12) => ({ ...source(n, c), kind, value });
const batch = () => ({ ...scope, country: "IT", directory: { status: "ready", data: { module: "producers", country: "IT", items: [10, 11, 12, 13].map(c => ({ id: uuid(c), name: `Fixture ${c}`, countryCode: "IT" })) } }, claims: [atom(201, "technical_standard", "EN 10219"), atom(202, "steel_grade", "S355J2H"), atom(203, "section_shape", "RHS"), atom(204, "dimension_range", "200x100x6")], joint: [exact(), range()] });
const result = b => match(q, scope, b, now);
function runtime(b, overrides = {}) {
  const a = { ...scope, active: true, allowedTools: ["find_industrial_evidence"], remainingSteps: 1, nowMs: now, ...overrides };
  return { readAuthority: () => ({ authority: a, mandate: { organizationId: a.organizationId, userId: a.userId, id: uuid(3), revoked: false, expiresAtMs: now + 1000, allowedTools: a.allowedTools, maxSteps: 1 } }), adapters: { find_industrial_evidence: adapter(scope, b, now) } };
}
test("single rectangular, square and circular tube requests", () => {
  assert.deepEqual(q, { standard: "EN 10219", grade: "S355J2H", shape: "RHS", mm: [200, 100, 6] });
  assert.deepEqual(parse("Who makes Ø608,5x10 EN 10219 S355J2H?").mm, [608.5, 10]);
  assert.equal(parse("Chi produce 100x100x5 S235JRH EN10210?").shape, "SHS");
  assert.deepEqual(parse("Chi produce 100x200x6 S355J2H EN 10219?").mm, [200, 100, 6]);
});
test("incomplete, invalid geometry, multiple specs and non-mm inputs need review", () => {
  for (const s of ["Chi produce Ø608?", "200x100x60 S355 EN 10219", "200x100x6 e 100x50x4 S355 EN 10219", "200x100x6 S355 EN 10219 EN 10210", "200x100x6 S355 S235 EN 10219", "200x100x6 cm S355 EN 10219", "1x200x100x6 S355 EN 10219", "200x100x6 S355 EN 10219-3", "200x100x6 S355 EN 10219\n100x50x4"]) assert.equal(parse(s), null, s);
});
test("exact, range and candidate ranking; no stock or manufacturer certification", () => {
  const r = result(batch());
  assert.equal(r.status, "ready");
  assert.deepEqual(r.matches.map(x => x.level), ["exact_documented", "range_compatible", "candidate", "candidate"]);
  assert.deepEqual(r.matches.map(x => x.reason), ["joint_exact", "joint_range", "atomic_only", "no_matching_evidence"]);
  assert.ok(r.matches.every(x => x.availability === "unknown" && x.manufacturerConfirmed === false));
});
test("independent claims, even on the same PDF, never prove a joint row", () => {
  const b = batch(); b.joint = [];
  const r = result(b); assert.ok(r.matches.every(x => x.level === "candidate"));
  assert.equal(r.matches.find(x => x.companyId === uuid(12)).reason, "atomic_only");
  assert.deepEqual(run(query, runtime(b)).references, []);
});
test("grade and standard parts are not treated as equivalent", () => {
  const b = batch(); b.joint[0].grade = "S355"; b.joint[1].standard = "EN 10219-1";
  assert.ok(result(b).matches.every(x => x.level === "candidate"));
});
test("one out-of-range dimension cannot match", () => {
  const b = batch(); b.joint = [{ ...range(), maxMm: [300, 150, 5.9] }];
  assert.ok(result(b).matches.every(x => x.level === "candidate"));
});
test("matching conflict takes precedence and is excluded from agent references", () => {
  const b = batch(); b.joint.push({ ...exact(103), evidenceStatus: "conflicting" });
  const r = result(b); const c = r.matches.find(x => x.companyId === uuid(10));
  assert.equal(c.level, "conflicting"); assert.deepEqual(c.sourceIds, [uuid(101), uuid(103)]);
  assert.deepEqual(run(query, runtime(b)).references.map(x => x.id), [uuid(11)]);
});
test("unrelated conflict cannot erase a documented exact combination", () => {
  const b = batch(); b.joint.push({ ...exact(103), grade: "S235JRH", evidenceStatus: "conflicting" });
  assert.equal(result(b).matches[0].level, "exact_documented");
});
test("registry includes source locator, date and rights and strips private extra fields", () => {
  const b = batch(); b.joint[0].secret = "private commercial note";
  const r = result(b); const s = r.sources.find(x => x.id === uuid(101));
  assert.equal(s.locator, "page 4 row 2"); assert.equal(s.observedAt, "2026-12-01T00:00:00Z"); assert.equal(s.rightsStatus, "link_only");
  assert.doesNotMatch(JSON.stringify(r), /private commercial note/);
});
test("foreign producer row, duplicate evidence, malformed bounds, locator and URLs fail closed", () => {
  for (const mutate of [b => b.joint[0].companyId = uuid(99), b => b.joint.push(exact()), b => b.joint[0].maxMm = [200,100,7], b => b.joint[0].locator = "", b => b.joint[0].sourceUrl = "http://example.test", b => b.joint[0].sourceUrl = "https://user:pass@example.test", b => b.joint[0].observedAt = "2027-01-01", b => b.joint[0].rightsStatus = "unknown", b => b.directory.data.items[0].countryCode = "RO"]) {
    const b = batch(); mutate(b); const r = result(b); assert.equal(r.status, "unavailable"); assert.deepEqual(r.sources, []); assert.deepEqual(r.matches, []);
  }
});
test("locked and unavailable readers differ from authorized empty results", () => {
  const b = batch(); b.directory = { status: "locked", data: null }; assert.equal(result(b).status, "locked");
  const c = batch(); c.claims = null; assert.equal(result(c).status, "unavailable");
  const d = batch(); d.directory.data.items = []; d.claims = []; d.joint = []; assert.deepEqual(result(d), { status: "ready", matches: [], sources: [] });
});
test("scope mismatch does not expose producer data", () => {
  const b = batch(); b.organizationId = uuid(9); assert.deepEqual(result(b), { status: "locked", matches: [], sources: [] });
  const c = batch(); c.userId = uuid(9); assert.equal(result(c).status, "locked");
});
test("agent integrates evidence references, excludes unsupported candidates", () => {
  const r = run(query, runtime(batch())); assert.equal(r.status, "completed");
  assert.deepEqual(r.references, [10, 11].map(c => ({ scope: "shared", kind: "company_evidence", id: uuid(c) })));
});
test("agent authority must match adapter scope and grant", () => {
  for (const a of [{ organizationId: uuid(9) }, { userId: uuid(9) }, { allowedTools: [] }, { active: false }]) { const r = run(query, runtime(batch(), a)); assert.equal(r.status, "blocked"); assert.deepEqual(r.references, []); }
});
test("reader failure blocks mission instead of fabricating candidates", () => {
  const b = batch(); b.claims = null; const r = run(query, runtime(b)); assert.equal(r.status, "blocked"); assert.deepEqual(r.references, []);
});
