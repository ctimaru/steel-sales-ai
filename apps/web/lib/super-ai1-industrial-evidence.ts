import type { AgentAdapter, AgentScope } from "./super-ai1-agent-core";

// B.1: pure evidence matcher. Input must come from authorized server readers,
// never directly from a client or LLM. No database, crawler, provider or writes.
export type TubeRequest = { standard: string; grade: string; shape: "CHS" | "RHS" | "SHS"; mm: number[] };
type Source = { id: string; companyId: string; productScope: string; sourceUrl: string; sourceTitle: string; observedAt: string; rightsStatus: "link_only" };
export type AtomicClaim = Source & { kind: "manufacturing_process" | "technical_standard" | "steel_grade" | "section_shape" | "dimension_range"; value: string; evidenceStatus: "first_party_observed" };
// Future governed catalog-row contract. Never construct this by joining atomic claims.
export type JointEvidence = Source & { kind: "exact" | "range"; standard: string; grade: string; shape: TubeRequest["shape"]; minMm: number[]; maxMm: number[]; locator: string; evidenceStatus: "first_party_observed" | "conflicting" };
export type EvidenceBatch = AgentScope & { country: string; directory: { status: "ready"; data: { module: "producers"; country: string; items: { id: string; name: string; countryCode: string }[] } } | { status: "locked" | "unavailable"; data: null }; claims: AtomicClaim[] | null; joint: JointEvidence[] };
export type EvidenceMatch = { companyId: string; name: string; level: "exact_documented" | "range_compatible" | "candidate" | "conflicting"; reason: "joint_exact" | "joint_range" | "atomic_only" | "no_matching_evidence" | "conflict"; sourceIds: string[]; availability: "unknown"; manufacturerConfirmed: false };
export type EvidenceResult = { status: "ready" | "invalid_input" | "locked" | "unavailable"; matches: EvidenceMatch[]; sources: (AtomicClaim | JointEvidence)[] };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const std = (v: string) => v.trim().toUpperCase().replace(/\s+/g, " ");
const grade = (v: string) => v.trim().toUpperCase();
const standardOk = (v: string) => /^EN 102(?:10|19)(?:-[12])?$/.test(std(v));
const gradeOk = (v: string) => /^S(?:235|275|355|420|460)(?:JRH|J0H|J2H|K2H|NH|NLH|MH|MLH|H)?$/.test(grade(v));
const shortText = (v: unknown, n: number): v is string => typeof v === "string" && v.trim().length > 0 && v.length <= n && !/[\x00-\x1f\x7f]/.test(v);
const idOk = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
const same = (a: AgentScope, b: AgentScope) => idOk(a.organizationId) && idOk(a.userId) && a.organizationId === b.organizationId && a.userId === b.userId;
function axesOk(shape: TubeRequest["shape"], mm: number[]): boolean {
  return ["CHS", "RHS", "SHS"].includes(shape) && Array.isArray(mm) && mm.length === (shape === "CHS" ? 2 : 3) && mm.every(n => Number.isFinite(n) && n > 0 && n <= 10000) && (shape !== "SHS" || mm[0] === mm[1]) && (shape !== "RHS" || mm[0] > mm[1]);
}
export function requestOk(q: TubeRequest): boolean {
  return !!q && typeof q.standard === "string" && typeof q.grade === "string" && standardOk(q.standard) && gradeOk(q.grade) && axesOk(q.shape, q.mm) && q.mm[q.mm.length - 1] * 2 < Math.min(...q.mm.slice(0, -1));
}
// Deliberately narrow single-line EN tube query; multi-line and ambiguous requests need review.
export function parseIndustrialTubeRequest(input: string): TubeRequest | null {
  if (typeof input !== "string" || input.length > 12000 || /[\r\n\x00]/.test(input)) return null;
  const s = input.normalize("NFKC").toUpperCase();
  const standards = Array.from(s.matchAll(/\bEN\s*102(?:10|19)(?:-[12])?(?![\d-])/g));
  const grades = Array.from(s.matchAll(/\bS(?:235|275|355|420|460)(?:JRH|J0H|J2H|K2H|NH|NLH|MH|MLH|H)?\b/g));
  const triples = Array.from(s.matchAll(/(?<![\d.,+\-])([0-9]{1,5}(?:[.,]\d+)?)\s*[X×]\s*([0-9]{1,5}(?:[.,]\d+)?)\s*[X×]\s*([0-9]{1,5}(?:[.,]\d+)?)(?![\d.,]|\s*[X×])/g));
  const circles = Array.from(s.matchAll(/(?:[Ø⌀]|DIAMETR[OA]|DIAMETER)\s*([0-9]{1,5}(?:[.,]\d+)?)\s*[X×]\s*([0-9]{1,5}(?:[.,]\d+)?)(?![\d.,]|\s*[X×])/g));
  if (standards.length !== 1 || grades.length !== 1 || triples.length + circles.length !== 1 || /\b(?:INCH(?:ES)?|POLLIC[EI]|CM)\b|["″]/.test(s)) return null;
  const found = (triples[0] ?? circles[0]);
  if (/[X×]\s*$/.test(s.slice(0, found.index))) return null;
  const mm = found.slice(1).map(n => Number(n.replace(",", ".")));
  if (triples.length && mm[0] < mm[1]) [mm[0], mm[1]] = [mm[1], mm[0]];
  const q: TubeRequest = { standard: std(standards[0][0].replace(/^EN\s*/, "EN ")), grade: grade(grades[0][0]), shape: circles.length ? "CHS" : mm[0] === mm[1] ? "SHS" : "RHS", mm };
  return requestOk(q) ? q : null;
}
function sourceOk(row: Source, ids: Set<string>, now: number): boolean {
  if (!row || !idOk(row.id) || !ids.has(row.companyId) || !shortText(row.productScope, 96) || !shortText(row.sourceTitle, 160) || !shortText(row.sourceUrl, 1200) || row.rightsStatus !== "link_only" || typeof row.observedAt !== "string" || !Number.isFinite(Date.parse(row.observedAt)) || Date.parse(row.observedAt) > now) return false;
  try { const u = new URL(row.sourceUrl); return u.protocol === "https:" && !u.username && !u.password && !!u.hostname; } catch { return false; }
}
function jointOk(row: JointEvidence): boolean {
  return ["exact", "range"].includes(row.kind) && ["first_party_observed", "conflicting"].includes(row.evidenceStatus) && shortText(row.locator, 160) && typeof row.standard === "string" && typeof row.grade === "string" && standardOk(row.standard) && gradeOk(row.grade) && axesOk(row.shape, row.minMm) && axesOk(row.shape, row.maxMm) && row.minMm.every((n, i) => n <= row.maxMm[i] && (row.kind !== "exact" || n === row.maxMm[i]));
}
const atomicKinds = new Set(["manufacturing_process", "technical_standard", "steel_grade", "section_shape", "dimension_range"]);
const rank = { exact_documented: 0, range_compatible: 1, candidate: 2, conflicting: 3 };
export function matchIndustrialEvidence(q: TubeRequest, scope: AgentScope, batch: EvidenceBatch, now: number): EvidenceResult {
  const empty = (status: EvidenceResult["status"]): EvidenceResult => ({ status, matches: [], sources: [] });
  if (!requestOk(q) || !Number.isSafeInteger(now) || now < 0) return empty("invalid_input");
  try {
    if (!same(scope, batch) || !/^[A-Z]{2}$/.test(batch.country) || batch.directory.status === "locked") return empty("locked");
    if (batch.directory.status !== "ready" || batch.claims === null) return empty("unavailable");
    const d = batch.directory.data;
    if (d.module !== "producers" || d.country !== batch.country || !Array.isArray(d.items) || d.items.length > 24 || !Array.isArray(batch.claims) || batch.claims.length > 160 || !Array.isArray(batch.joint) || batch.joint.length > 160) return empty("unavailable");
    const ids = new Set<string>();
    for (const c of d.items) { if (!idOk(c.id) || ids.has(c.id) || c.countryCode !== d.country || !shortText(c.name, 600)) return empty("unavailable"); ids.add(c.id); }
    const seen = new Set<string>();
    for (const row of [...batch.claims, ...batch.joint]) { if (!sourceOk(row, ids, now) || seen.has(row.id)) return empty("unavailable"); seen.add(row.id); }
    if (!batch.claims.every(c => atomicKinds.has(c.kind) && shortText(c.value, 200) && c.evidenceStatus === "first_party_observed") || !batch.joint.every(jointOk)) return empty("unavailable");
    const matches: EvidenceMatch[] = [];
    const sources: EvidenceResult["sources"] = [];
    for (const c of d.items) {
      const atoms = batch.claims.filter(a => a.companyId === c.id && ((a.kind === "technical_standard" && std(a.value) === std(q.standard)) || (a.kind === "steel_grade" && grade(a.value) === grade(q.grade)) || (a.kind === "section_shape" && grade(a.value) === q.shape)));
      const joints = batch.joint.filter(j => j.companyId === c.id && j.shape === q.shape && std(j.standard) === std(q.standard) && grade(j.grade) === grade(q.grade) && q.mm.every((n, i) => n >= j.minMm[i] && n <= j.maxMm[i]));
      const conflict = joints.filter(j => j.evidenceStatus === "conflicting");
      const exact = joints.filter(j => j.kind === "exact" && j.evidenceStatus === "first_party_observed");
      const range = joints.filter(j => j.kind === "range" && j.evidenceStatus === "first_party_observed");
      const used = conflict.length ? joints : exact.length ? exact : range.length ? range : atoms;
      const level = conflict.length ? "conflicting" : exact.length ? "exact_documented" : range.length ? "range_compatible" : "candidate";
      const reason = conflict.length ? "conflict" : exact.length ? "joint_exact" : range.length ? "joint_range" : atoms.length ? "atomic_only" : "no_matching_evidence";
      matches.push({ companyId: c.id, name: c.name, level, reason, sourceIds: used.map(r => r.id).sort(), availability: "unknown", manufacturerConfirmed: false });
      // Project allowlisted fields only, never spread an untrusted source object.
      for (const r of used) {
        const source = { id: r.id, companyId: r.companyId, productScope: r.productScope, sourceUrl: r.sourceUrl, sourceTitle: r.sourceTitle, observedAt: r.observedAt, rightsStatus: r.rightsStatus, evidenceStatus: r.evidenceStatus };
        if (r.kind === "exact" || r.kind === "range") sources.push({ ...source, kind: r.kind, standard: r.standard, grade: r.grade, shape: r.shape, minMm: [...r.minMm], maxMm: [...r.maxMm], locator: r.locator });
        else { const a = r as AtomicClaim; sources.push({ ...source, kind: a.kind, value: a.value, evidenceStatus: a.evidenceStatus }); }
      }
    }
    matches.sort((a, b) => rank[a.level] - rank[b.level] || a.companyId.localeCompare(b.companyId));
    sources.sort((a, b) => a.id.localeCompare(b.id));
    return { status: "ready", matches, sources };
  } catch { return empty("unavailable"); }
}
// A.1 integration, offline only: authorized evidence is supplied by the caller.
// Return company references for exact/range only; never RFQ recipients or stock claims.
export function createIndustrialEvidenceAdapter(scope: AgentScope, batch: EvidenceBatch, now: number): AgentAdapter {
  return ({ input, intent, scope: current }) => {
    if (!same(scope, current)) throw new Error("industrial_evidence_scope_denied");
    if (intent.intent !== "industry_search") return [];
    const q = parseIndustrialTubeRequest(input);
    if (!q) return [];
    const result = matchIndustrialEvidence(q, scope, batch, now);
    if (result.status !== "ready") throw new Error("industrial_evidence_unavailable");
    return result.matches.filter(m => m.level === "exact_documented" || m.level === "range_compatible").map(m => ({ scope: "shared", kind: "company_evidence", id: m.companyId }));
  };
}
