import { learnCatalogFacts, type CatalogLearningResult, type ExtractedCatalogRow } from "./super-ai1-catalog-learning";
import type { AgentScope } from "./super-ai1-agent-core";

// C.2: internal projection of a canonical maintenance snapshot, not an
// authentication mechanism, customer reader, server action, or public API.
// Only an authorized server-side maintenance caller may supply this input.
// No privileges, download, training, publication or write are granted here.
const uuid = (x: unknown): x is string => typeof x === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
const sha = (x: unknown): x is string => typeof x === "string" && /^[0-9a-f]{64}$/.test(x);
const str = (x: unknown, max: number): x is string => typeof x === "string" && x.trim().length > 0 && x.length <= max && !/[\x00-\x1f\x7f]/.test(x);
const instant = (x: unknown) => typeof x === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|[+-]\d\d:\d\d)$/.test(x) ? Date.parse(x) : NaN;
const plain = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const rights = ["extract", "store_derived", "use_in_producer_search"];
const shapeOk = (x: unknown): x is ExtractedCatalogRow["shape"] => x === "CHS" || x === "SHS" || x === "RHS";
type VerifiedCsv = { id: string; sourceLocator: string; standard: string; grade: string; shape: ExtractedCatalogRow["shape"]; dimensionsMm: number[]; verifiedAt: string };
export type CanonicalCatalogProjection = {
  status: "ready_private" | "locked" | "invalid_input" | "conflicting";
  pdfFacts: CatalogLearningResult["facts"]; verifiedCsv: VerifiedCsv[];
  joint: []; canPublish: false; trainingAuthorized: false; availabilityConfirmed: false;
};
const empty = (status: CanonicalCatalogProjection["status"]): CanonicalCatalogProjection => ({ status, pdfFacts: [], verifiedCsv: [], joint: [], canPublish: false, trainingAuthorized: false, availabilityConfirmed: false });

function dimensions(x: unknown, shape: ExtractedCatalogRow["shape"]): number[] | null {
  if (!Array.isArray(x) || x.length !== (shape === "CHS" ? 2 : 3) || !x.every(v => typeof v === "number" && Number.isFinite(v) && v > 0 && v <= 10000 && Math.abs(v * 1000 - Math.round(v * 1000)) < 1e-6)) return null;
  if (shape === "SHS" && x[0] !== x[1] || shape === "RHS" && x[0] === x[1] || 2*x[x.length-1] >= Math.min(...x.slice(0,-1))) return null;
  return shape === "RHS" ? [Math.max(x[0],x[1]),Math.min(x[0],x[1]),x[2]] : [...x];
}

/**
 * Current owner-submitted/issuer-verified path only. Signed licences without
 * the canonical source-match submission require a different governed path.
 * scope is the trusted maintenance actor, NOT the producer submitting the
 * source and not an arbitrary PRO customer. Never return to client code.
 */
export function projectCanonicalCatalog(scope: AgentScope, expected: { catalogId: string; companyId: string }, snapshot: unknown, now: number): CanonicalCatalogProjection {
  try {
    if (!scope || !uuid(scope.organizationId) || !uuid(scope.userId) || !expected || !uuid(expected.catalogId) || !uuid(expected.companyId) || !Number.isSafeInteger(now) || now < 0 || !plain(snapshot) || snapshot.contract !== "super-ai1-c2-canonical-snapshot-v1") return empty("invalid_input");
    if (snapshot.status === "ineligible") return empty("locked");
    if (snapshot.status !== "eligible" || !plain(snapshot.grant) || !plain(snapshot.submission) || !plain(snapshot.producer)) return empty("invalid_input");
    const g = snapshot.grant, s = snapshot.submission, p = snapshot.producer;
    if (g.catalog_id !== expected.catalogId || g.company_id !== expected.companyId || s.catalog_id !== g.catalog_id || s.company_id !== g.company_id || p.id !== g.company_id || !sha(g.document_sha256) || s.document_sha256 !== g.document_sha256 || s.source_match_sha256 !== g.document_sha256 || s.source_url !== g.source_url || s.edition !== g.edition || s.document_format !== g.document_format) return empty("locked");
    if (!str(g.source_url,1200) || !str(g.edition,80) || !str(p.website_domain,253) || !["pdf","csv"].includes(String(g.document_format)) || !str(p.name,220)) return empty("invalid_input");
    const u = new URL(g.source_url);
    const domain = (v: string) => v.toLowerCase().replace(/^www\./,"");
    if (u.protocol !== "https:" || u.username || u.password || u.port || u.hash || domain(u.hostname) !== domain(p.website_domain) || !/^[a-z0-9.-]+$/.test(p.website_domain)) return empty("locked");
    if (g.status !== "approved" || g.revoked_at !== null || g.verification_method !== "verified_company_authorization" || !Array.isArray(g.rights) || g.rights.length !== rights.length || !rights.every(r => g.rights instanceof Array && g.rights.includes(r))) return empty("locked");
    if (s.state !== "in_analysis" || s.withdrawn_at !== null || p.country_code !== "IT" || p.publication_status !== "published" || p.archived_at !== null || p.role_active !== true || p.owner_authority_current !== true) return empty("locked");
    const times = [instant(s.uploaded_at),instant(s.source_checked_at),instant(g.verified_at),instant(g.expires_at)];
    const [uploaded, checked, verified, expires] = times;
    if (!times.every(Number.isFinite) || uploaded > checked || checked > verified || verified > now || expires <= now || expires <= verified) return empty("locked");
    if (!Array.isArray(snapshot.rows) || snapshot.rows.length > 160) return empty("invalid_input");
    const output = empty("ready_private");
    const ids = new Set<string>(), locators = new Set<string>();
    const pdf: ExtractedCatalogRow[] = [];
    for (const raw of snapshot.rows) {
      if (!plain(raw) || !uuid(raw.id) || !str(raw.source_locator,80) || raw.catalog_id !== g.catalog_id || raw.company_id !== g.company_id || raw.document_sha256 !== g.document_sha256 || raw.evidence_status !== "pending_verification" || !shapeOk(raw.shape) || !str(raw.standard,32) || !/^EN102(?:10|19)(?:-[12])?$/.test(raw.standard) || !str(raw.grade,32) || !/^S(?:235|275|355|420|460)(?:JR|J0|J2|M|ML|N|NL)?H$/.test(raw.grade) || !Number.isFinite(instant(raw.observed_at)) || instant(raw.observed_at) < verified || instant(raw.observed_at) > now) return empty("invalid_input");
      if (ids.has(raw.id) || locators.has(raw.source_locator)) return empty("conflicting");
      ids.add(raw.id); locators.add(raw.source_locator);
      const mm = dimensions(raw.dimensions_mm,raw.shape);
      if (!mm) return empty("invalid_input");
      if (g.document_format === "pdf") {
        if (raw.extraction_method !== "pypdf_layout_exact_line_v1" || raw.verification !== null || !sha(raw.source_line_sha256) || typeof raw.source_page !== "number" || !Number.isInteger(raw.source_page) || raw.source_page<1 || raw.source_page>15 || typeof raw.source_line !== "number" || !Number.isInteger(raw.source_line) || raw.source_line<1 || raw.source_line>500 || raw.source_locator !== "pdf_page:"+raw.source_page+":line:"+raw.source_line) return empty("invalid_input");
        const round = raw.shape === "CHS";
        pdf.push({ id: raw.id, page: raw.source_page, row: raw.source_line, rowSha256: raw.source_line_sha256, basis:"explicit_row_cells", standard:raw.standard,grade:raw.grade,shape:raw.shape,unit:"mm", width:round?null:mm[0],height:round?null:mm[1],diameter:round?mm[0]:null,thickness:mm[mm.length-1] });
      } else {
        if (!/^csv_row:(?:[2-9]|[1-9]\d{1,2}|1000)$/.test(raw.source_locator) || raw.source_page !== null || raw.source_line !== null || raw.source_line_sha256 !== null || raw.extraction_method !== null) return empty("invalid_input");
        if (raw.verification === null) continue;
        const v = raw.verification;
        if (!plain(v) || v.candidate_row_id !== raw.id || v.catalog_id !== g.catalog_id || v.company_id !== g.company_id || v.document_sha256 !== g.document_sha256 || v.source_locator !== raw.source_locator || v.verification_method !== "licensed_csv_exact_row_v1" || v.evidence_status !== "source_verified" || v.stale_at !== null || !Number.isFinite(instant(v.verified_at)) || instant(v.verified_at)<instant(raw.observed_at) || instant(v.verified_at)>now) return empty("invalid_input");
        output.verifiedCsv.push({id:raw.id,sourceLocator:raw.source_locator,standard:raw.standard.replace(/^EN/,"EN "),grade:raw.grade,shape:raw.shape,dimensionsMm:mm,verifiedAt:new Date(instant(v.verified_at)).toISOString()});
      }
    }
    if (g.document_format === "pdf") {
      // The canonical grant primary key is catalog_id, not a catalog-links ID.
      // No fictitious independent review is created from a PDF extraction.
      const doc = {id:expected.catalogId,companyId:expected.companyId,title:"Authorized producer catalogue",sourceUrl:g.source_url,sourceStatus:"official_link_observed" as const,rightsStatus:"link_only" as const,documentSha256:g.document_sha256,observedAt:new Date(checked).toISOString(),revisionStatus:"current" as const};
      const grant = {id:expected.catalogId,catalogId:expected.catalogId,companyId:expected.companyId,sourceUrl:g.source_url,documentSha256:g.document_sha256,purpose:"derive_facts" as const,status:"active" as const,validFrom:new Date(verified).toISOString(),expiresAt:new Date(expires).toISOString()};
      const r = learnCatalogFacts(scope,{...scope,authorizedCompanyIds:[expected.companyId],document:doc,grant,rows:pdf,reviews:[]},now);
      if (r.status !== "ready" || r.joint.length || r.facts.some(f=>f.disposition==="approved")) return empty("invalid_input");
      output.pdfFacts = r.facts;
    }
    return output;
  } catch { return empty("invalid_input"); }
}
