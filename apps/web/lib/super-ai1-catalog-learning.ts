import { createHash } from "node:crypto";
import type { AgentScope } from "./super-ai1-agent-core";
import type { JointEvidence, TubeRequest } from "./super-ai1-industrial-evidence";

// C.1: internal, offline, fact-only learning contract. The future server caller
// must establish identity, directory scope, document digest, rights and reviewer
// authority independently. A public catalog link alone is NOT permission.
// No fetching, OCR, LLM, persistence, training, or publication in this module.
type Shape = TubeRequest["shape"];
type Cell = string | number | null;
export type CatalogDocument = {
  id: string; companyId: string; title: string; sourceUrl: string;
  sourceStatus: "official_link_observed"; rightsStatus: "link_only";
  documentSha256: string; observedAt: string; revisionStatus: "current" | "superseded";
};
export type CatalogFactGrant = {
  id: string; catalogId: string; companyId: string; sourceUrl: string; documentSha256: string;
  purpose: "derive_facts"; status: "active" | "revoked"; validFrom: string; expiresAt: string;
};
export type ExtractedCatalogRow = {
  id: string; page: number; row: number; rowSha256: string;
  basis: "explicit_row_cells" | "legacy_pdf_size_only";
  standard: string | null; grade: string | null; shape: Shape; unit: "mm";
  width: Cell; height: Cell; diameter: Cell; thickness: Cell;
};
export type FactReview = {
  rowId: string; fingerprint: string; grantId: string; reviewerId: string;
  reviewedAt: string; decision: "approved" | "removed" | "conflicting";
};
export type CatalogLearningInput = AgentScope & {
  authorizedCompanyIds: readonly string[];
  document: CatalogDocument;
  grant: CatalogFactGrant | null;
  rows: readonly ExtractedCatalogRow[];
  reviews: readonly FactReview[];
};
type Fact = {
  id: string; companyId: string; catalogId: string; documentSha256: string;
  rowSha256: string; page: number; row: number; fingerprint: string;
  basis: ExtractedCatalogRow["basis"]; standard: string | null; grade: string | null;
  shape: Shape; dimensionsMm: number[]; thicknessMm: number | null;
  missing: ("standard" | "grade" | "thickness")[];
  disposition: "partial" | "awaiting_review" | "approved" | "conflicting";
};
export type CatalogLearningResult = {
  status: "ready" | "locked" | "invalid_input" | "conflicting";
  facts: Fact[]; joint: JointEvidence[];
  removed: number; replays: number;
  availabilityConfirmed: false; manufacturerConfirmed: false; trainingAuthorized: false;
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SHA = /^[0-9a-f]{64}$/;
const id = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
const digest = (v: unknown): v is string => typeof v === "string" && SHA.test(v);
const clean = (v: unknown, n: number): v is string => typeof v === "string" && v.trim().length > 0 && v.length <= n && !/[\x00-\x1f\x7f]/.test(v);
const date = (v: unknown): number => typeof v === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(v) ? Date.parse(v) : NaN;
const hash = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");
const empty = (status: CatalogLearningResult["status"]): CatalogLearningResult => ({ status, facts: [], joint: [], removed: 0, replays: 0, availabilityConfirmed: false, manufacturerConfirmed: false, trainingAuthorized: false });
function urlOk(v: unknown): v is string {
  if (!clean(v, 1200)) return false;
  try { const u = new URL(v); return u.protocol === "https:" && !u.username && !u.password && !!u.hostname && !u.hash; } catch { return false; }
}
function number(v: Cell): number | null {
  if (v === null) return null;
  if (typeof v === "string" && !/^\d{1,5}(?:[.,]\d{1,3})?$/.test(v.trim())) throw Error("number");
  if (typeof v !== "string" && typeof v !== "number") throw Error("number");
  const n = typeof v === "string" ? Number(v.trim().replace(",", ".")) : v;
  if (!Number.isFinite(n) || n <= 0 || n > 10000 || Math.abs(n * 1000 - Math.round(n * 1000)) > 1e-6) throw Error("number");
  return n;
}
function normStandard(v: string | null): string | null {
  if (v === null) return null;
  if (!clean(v, 32)) throw Error("standard");
  const n = v.trim().toUpperCase().replace(/^EN\s*/, "EN ");
  if (!/^EN 102(?:10|19)(?:-[12])?$/.test(n)) throw Error("standard");
  return n;
}
function normGrade(v: string | null): string | null {
  if (v === null) return null;
  if (!clean(v, 32)) throw Error("grade");
  const n = v.trim().toUpperCase();
  if (!/^S(?:235|275|355|420|460)(?:JRH|J0H|J2H|K2H|NH|NLH|MH|MLH|H)?$/.test(n)) throw Error("grade");
  return n;
}
function normalize(row: ExtractedCatalogRow, doc: CatalogDocument, grant: CatalogFactGrant): Fact {
  if (!row || !id(row.id) || !digest(row.rowSha256) || !Number.isSafeInteger(row.page) || row.page < 1 || row.page > 1000 || !Number.isSafeInteger(row.row) || row.row < 1 || row.row > 10000 || !["explicit_row_cells", "legacy_pdf_size_only"].includes(row.basis) || !["CHS", "RHS", "SHS"].includes(row.shape) || row.unit !== "mm") throw Error("row");
  const standard = normStandard(row.standard);
  const grade = normGrade(row.grade);
  const w = number(row.width), h = number(row.height), d = number(row.diameter), t = number(row.thickness);
  let dimensions: number[];
  if (row.shape === "CHS") {
    if (w !== null || h !== null || d === null) throw Error("shape");
    dimensions = [d];
  } else {
    if (d !== null || w === null || h === null || (row.shape === "SHS" ? w !== h : w === h)) throw Error("shape");
    dimensions = [Math.max(w, h), Math.min(w, h)];
  }
  if (t !== null && 2 * t >= Math.min(...dimensions)) throw Error("geometry");
  // Existing PDF size index does not establish a thickness column or grade.
  if (row.basis === "legacy_pdf_size_only" && (grade !== null || t !== null)) throw Error("unproven legacy association");
  const missing: Fact["missing"] = [];
  if (standard === null) missing.push("standard");
  if (grade === null) missing.push("grade");
  if (t === null) missing.push("thickness");
  const fingerprint = hash([doc.id, doc.companyId, doc.sourceUrl, doc.documentSha256, grant.id, row.id, row.page, row.row, row.rowSha256, row.basis, standard, grade, row.shape, dimensions, t]);
  return { id: row.id, companyId: doc.companyId, catalogId: doc.id, documentSha256: doc.documentSha256, rowSha256: row.rowSha256, page: row.page, row: row.row, fingerprint, basis: row.basis, standard, grade, shape: row.shape, dimensionsMm: dimensions, thicknessMm: t, missing, disposition: missing.length ? "partial" : "awaiting_review" };
}

/** Normalize a single current, authorized document revision.
 * Review records MUST come from a separate governed server reader. A caller
 * may not turn user/LLM-supplied review fields into trusted authorization.
 */
export function learnCatalogFacts(scope: AgentScope, input: CatalogLearningInput, now: number): CatalogLearningResult {
  try {
    if (!scope || !input || !id(scope.organizationId) || !id(scope.userId) || !Number.isSafeInteger(now) || now < 0) return empty("invalid_input");
    if (scope.organizationId !== input.organizationId || scope.userId !== input.userId) return empty("locked");
    const doc = input.document, grant = input.grant;
    if (!doc || !id(doc.id) || !id(doc.companyId) || !clean(doc.title, 220) || !urlOk(doc.sourceUrl) || !digest(doc.documentSha256) || !Number.isFinite(date(doc.observedAt)) || date(doc.observedAt) > now || doc.sourceStatus !== "official_link_observed" || doc.rightsStatus !== "link_only" || !["current", "superseded"].includes(doc.revisionStatus)) return empty("invalid_input");
    if (!Array.isArray(input.authorizedCompanyIds) || input.authorizedCompanyIds.length > 24 || !input.authorizedCompanyIds.every(id)) return empty("invalid_input");
    if (!input.authorizedCompanyIds.includes(doc.companyId) || doc.revisionStatus !== "current" || !grant || grant.status !== "active" || grant.purpose !== "derive_facts") return empty("locked");
    if (!id(grant.id) || grant.catalogId !== doc.id || grant.companyId !== doc.companyId || grant.sourceUrl !== doc.sourceUrl || grant.documentSha256 !== doc.documentSha256 || !Number.isFinite(date(grant.validFrom)) || !Number.isFinite(date(grant.expiresAt)) || date(grant.validFrom) > now || date(grant.expiresAt) <= now || date(grant.validFrom) >= date(grant.expiresAt)) return empty("locked");
    if (!Array.isArray(input.rows) || input.rows.length > 160 || !Array.isArray(input.reviews) || input.reviews.length > 160) return empty("invalid_input");
    const facts = new Map<string, Fact>(), locators = new Map<string, Fact>();
    let replays = 0, removed = 0;
    for (const raw of input.rows) {
      const fact = normalize(raw, doc, grant);
      const locator = fact.page + ":" + fact.row;
      const previous = facts.get(fact.id) ?? locators.get(locator);
      if (previous) {
        if (previous.id !== fact.id || previous.fingerprint !== fact.fingerprint) return empty("conflicting");
        replays++; continue;
      }
      facts.set(fact.id, fact); locators.set(locator, fact);
    }
    const reviews = new Map<string, FactReview>();
    for (const r of input.reviews) {
      const fact = r && facts.get(r.rowId);
      if (!fact || reviews.has(r.rowId) || !id(r.reviewerId) || r.grantId !== grant.id || !digest(r.fingerprint) || r.fingerprint !== fact.fingerprint || !Number.isFinite(date(r.reviewedAt)) || date(r.reviewedAt) < Math.max(date(doc.observedAt), date(grant.validFrom)) || date(r.reviewedAt) > now || !["approved", "removed", "conflicting"].includes(r.decision)) return empty("invalid_input");
      reviews.set(r.rowId, r);
    }
    const result = empty("ready");
    for (const fact of facts.values()) {
      const review = reviews.get(fact.id);
      if (review?.decision === "removed") { removed++; continue; }
      if (review?.decision === "conflicting") fact.disposition = "conflicting";
      else if (!fact.missing.length && review?.decision === "approved") fact.disposition = "approved";
      result.facts.push(fact);
      if (!fact.missing.length && fact.standard !== null && fact.grade !== null && fact.thicknessMm !== null && (fact.disposition === "approved" || fact.disposition === "conflicting")) {
        const mm = [...fact.dimensionsMm, fact.thicknessMm];
        result.joint.push({ id: fact.id, companyId: doc.companyId, productScope: "structural tubes", sourceUrl: doc.sourceUrl, sourceTitle: doc.title.trim().slice(0, 160), observedAt: doc.observedAt, rightsStatus: "link_only", kind: "exact", standard: fact.standard, grade: fact.grade, shape: fact.shape, minMm: mm, maxMm: [...mm], locator: "page " + fact.page + " row " + fact.row, evidenceStatus: fact.disposition === "approved" ? "first_party_observed" : "conflicting" });
      }
    }
    result.facts.sort((a, b) => a.page - b.page || a.row - b.row);
    result.joint.sort((a, b) => a.id.localeCompare(b.id));
    result.removed = removed; result.replays = replays;
    return result;
  } catch { return empty("invalid_input"); }
}
