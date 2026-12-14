import { planAgentMission, type AgentScope } from "./super-ai1-agent-core";
import { matchIndustrialEvidence, parseIndustrialTubeRequest, requestOk, type AtomicClaim, type EvidenceResult, type TubeRequest } from "./super-ai1-industrial-evidence";

// Internal dependency boundary. Only the server wrapper may supply live readers.
// A directory result is a page of candidates, never proof of a combined SKU.
type Denial = "locked" | "unavailable";
export type ScopeRead = { status: "ready"; scope: AgentScope; writeRole?: "admin" | "member" } | { status: Denial };
type Directory = { module: string; country: string; page: number; limit: number; total: number; items: { id: string; name: string; countryCode: string }[] };
type DirectoryRead = { status: "ready"; data: Directory } | { status: Denial; data: null };
export type CatalogLink = { id: string; companyId: string; title: string; sourceUrl: string; documentType: "official_pdf" | "official_catalog_page"; languageCodes: string[]; editionYear: number | null; rightsStatus: "link_only"; sourceStatus: "official_link_observed" };
export type KnowledgeReaders = {
  isCountry: (country: string) => boolean;
  readScope: () => Promise<ScopeRead>;
  readAccess: (organizationId: string) => Promise<{ modules: { producers: { italy: boolean; europe: boolean } } } | null>;
  readDirectory: (organizationId: string, country: string, page: number, request: TubeRequest) => Promise<DirectoryRead | null>;
  readClaims: (organizationId: string, ids: readonly string[], country: string) => Promise<AtomicClaim[] | null>;
  readCatalogs: (organizationId: string, ids: readonly string[]) => Promise<CatalogLink[] | null>;
};
export type KnowledgeResult =
  | { status: Denial | "invalid_input"; matches: []; sources: []; observations: []; catalogs: [] }
  | { status: "ready"; request: TubeRequest; country: string; page: number; limit: number; totalDirectoryCandidates: number; hasMore: boolean; mode: "italy_documented_filters" | "europe_directory_page"; coverage: "page_only"; claimsAtLimit: boolean; catalogStatus: "ready" | "not_supported"; catalogsAtLimit: boolean; matches: EvidenceResult["matches"]; sources: EvidenceResult["sources"]; observations: AtomicClaim[]; catalogs: CatalogLink[]; exactCombinationConfirmed: false; availabilityConfirmed: false };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const validScope = (s: AgentScope) => !!s && UUID.test(s.organizationId) && UUID.test(s.userId);
const sameScope = (a: AgentScope, b: AgentScope) => validScope(a) && validScope(b) && a.organizationId === b.organizationId && a.userId === b.userId;
const empty = (status: Denial | "invalid_input"): KnowledgeResult => ({ status, matches: [], sources: [], observations: [], catalogs: [] });
const clean = (x: unknown, n: number): x is string => typeof x === "string" && x.trim().length > 0 && x.length <= n && !/[\x00-\x1f\x7f]/.test(x);
function catalogLinks(raw: CatalogLink[] | null, ids: ReadonlySet<string>): CatalogLink[] | null {
  if (!Array.isArray(raw) || raw.length > 60) return null;
  const seen = new Set<string>();
  const out: CatalogLink[] = [];
  for (const r of raw) {
    if (!r || typeof r.id !== "string" || !UUID.test(r.id) || seen.has(r.id) || !ids.has(r.companyId) || !clean(r.title, 220) || !clean(r.sourceUrl, 1200) || !["official_pdf", "official_catalog_page"].includes(r.documentType) || r.rightsStatus !== "link_only" || r.sourceStatus !== "official_link_observed" || !Array.isArray(r.languageCodes) || r.languageCodes.length > 30 || !r.languageCodes.every(c => clean(c, 8)) || (r.editionYear !== null && !Number.isSafeInteger(r.editionYear))) return null;
    try { const u = new URL(r.sourceUrl); if (u.protocol !== "https:" || u.username || u.password || !u.hostname) return null; } catch { return null; }
    seen.add(r.id);
    out.push({ id: r.id, companyId: r.companyId, title: r.title, sourceUrl: r.sourceUrl, documentType: r.documentType, languageCodes: [...r.languageCodes], editionYear: r.editionYear, rightsStatus: r.rightsStatus, sourceStatus: r.sourceStatus });
  }
  return out.sort((a, b) => a.id.localeCompare(b.id));
}

/** B.2 read-only search. No caller-supplied tenant ID, no joint evidence synthesis,
 * no write/send tool, no catalog download, no model call and no cross-request cache.
 * Every reader's DB RPC must independently enforce membership and PRO scope.
 */
export async function retrieveIndustrialKnowledge(input: unknown, country: unknown, page: unknown, readers: KnowledgeReaders, now: () => number = Date.now): Promise<KnowledgeResult> {
  if (typeof input !== "string" || typeof country !== "string" || !/^[A-Z]{2}$/.test(country) || country === "US" || typeof page !== "number" || !Number.isSafeInteger(page) || page < 1 || page > 10000) return empty("invalid_input");
  try {
    if (!readers.isCountry(country)) return empty("invalid_input");
    const plan = planAgentMission(input);
    const q = parseIndustrialTubeRequest(input);
    if (plan.intent !== "industry_search" || plan.missing.length || !q) return empty("invalid_input");
    return await retrieveIndustrialKnowledgeForSpec(q, country, page, readers, now);
  } catch { return empty("unavailable"); }
}

/** Internal typed bridge for a trusted reasoning caller. Never replaces the
 * session or grants access based on the expected scope. */
export async function checkKnowledgeScope(scope: AgentScope, country: string, readers: KnowledgeReaders): Promise<"ready" | Denial> {
  try {
    if (!validScope(scope) || !/^[A-Z]{2}$/.test(country) || country === "US" || !readers.isCountry(country)) return "locked";
    const current = await readers.readScope();
    if (current.status !== "ready") return current.status;
    if (!sameScope(scope, current.scope)) return "locked";
    const access = await readers.readAccess(scope.organizationId);
    const grant = country === "IT" ? access?.modules?.producers?.italy : access?.modules?.producers?.europe;
    if (grant !== true) return grant === false ? "locked" : "unavailable";
    // Recheck identity after the asynchronous entitlement read as well.
    const final = await readers.readScope();
    return final.status !== "ready" ? final.status : sameScope(scope, final.scope) ? "ready" : "locked";
  } catch { return "unavailable"; }
}

export async function retrieveIndustrialKnowledgeForSpec(
  spec: TubeRequest, country: string, page: number, readers: KnowledgeReaders,
  now: () => number = Date.now, expectedScope?: AgentScope,
): Promise<KnowledgeResult> {
  try {
    if (!requestOk(spec) || typeof country !== "string" || !/^[A-Z]{2}$/.test(country) || country === "US" ||
        !Number.isSafeInteger(page) || page < 1 || page > 10000 || !readers.isCountry(country)) return empty("invalid_input");
    const q: TubeRequest = { standard: spec.standard, grade: spec.grade, shape: spec.shape, mm: [...spec.mm] };
    const first = await readers.readScope();
    if (first.status !== "ready") return empty(first.status);
    const scope = { ...first.scope };
    if (!validScope(scope)) return empty("unavailable");
    if (expectedScope && !sameScope(expectedScope, scope)) return empty("locked");
    const guard = () => checkKnowledgeScope(scope, country, readers);
    const before = await guard();
    if (before !== "ready") return empty(before);
    const directory = await readers.readDirectory(scope.organizationId, country, page, q);
    if (!directory) return empty("unavailable");
    if (directory.status !== "ready") return empty(directory.status);
    const d = directory.data;
    if (d.module !== "producers" || d.country !== country || d.page !== page || !Number.isSafeInteger(d.limit) || d.limit < 1 || d.limit > 24 || !Number.isSafeInteger(d.total) || d.total < 0 || !Array.isArray(d.items) || d.items.length !== Math.min(d.limit, Math.max(0, d.total - (page - 1) * d.limit))) return empty("unavailable");
    const ids = d.items.map(c => c.id);
    const idSet = new Set(ids);
    if (idSet.size !== ids.length || d.items.some(c => typeof c.id !== "string" || !UUID.test(c.id) || c.countryCode !== country || !clean(c.name, 600))) return empty("unavailable");
    const afterDirectory = await guard();
    if (afterDirectory !== "ready") return empty(afterDirectory);
    const claims = ids.length ? await readers.readClaims(scope.organizationId, ids, country) : [];
    if (!Array.isArray(claims)) return empty("unavailable");
    // Existing atomic claims are deliberately never turned into joint rows.
    const result = matchIndustrialEvidence(q, scope, { ...scope, country, directory: { status: "ready", data: { module: "producers", country, items: d.items } }, claims, joint: [] }, now());
    if (result.status !== "ready") return empty(result.status === "locked" ? "locked" : "unavailable");
    // All atomic values are separately labelled observations, not matching dimensions.
    // The matcher above has validated all rows; project only the documented fields.
    const observations = claims.map(c => ({ id: c.id, companyId: c.companyId, productScope: c.productScope, kind: c.kind, value: c.value, sourceUrl: c.sourceUrl, sourceTitle: c.sourceTitle, observedAt: c.observedAt, rightsStatus: c.rightsStatus, evidenceStatus: c.evidenceStatus })).sort((a, b) => a.id.localeCompare(b.id));
    const afterClaims = await guard();
    if (afterClaims !== "ready") return empty(afterClaims);
    const catalogs = country === "IT" ? catalogLinks(ids.length ? await readers.readCatalogs(scope.organizationId, ids) : [], idSet) : [];
    if (!catalogs) return empty("unavailable");
    const beforeReturn = await guard();
    if (beforeReturn !== "ready") return empty(beforeReturn);
    return { status: "ready", request: q, country, page, limit: d.limit, totalDirectoryCandidates: d.total, hasMore: page * d.limit < d.total, mode: country === "IT" ? "italy_documented_filters" : "europe_directory_page", coverage: "page_only", claimsAtLimit: claims.length === 160, catalogStatus: country === "IT" ? "ready" : "not_supported", catalogsAtLimit: catalogs.length === 60, matches: result.matches, sources: result.sources, observations, catalogs, exactCombinationConfirmed: false, availabilityConfirmed: false };
  } catch { return empty("unavailable"); }
}


/** An exploratory result never promotes atomic observations to joint evidence.
 * Matching a dimension tuple is evidence about that tuple alone, not stock,
 * grade, standard, manufacturing capability or commercial eligibility. */
type ReadyKnowledge=Extract<KnowledgeResult,{status:"ready"}>;
export type ExploratoryProducer={
  companyId:string;name:string;level:"dimension_observed"|"technical_clues"|"directory_only";
  observations:AtomicClaim[];catalogs:CatalogLink[];
  exactCombinationConfirmed:false;availabilityConfirmed:false;
};
export type ExploratoryLineResult={
  lineId:string;spec:TubeRequest;genericGrade:boolean;totalDirectoryCandidates:number;
  hasMore:boolean;claimsAtLimit:boolean;catalogsAtLimit:boolean;producers:ExploratoryProducer[];
};
export type ExploratorySearchResult={country:string;lines:ExploratoryLineResult[];coverage:"first_pages_only";availabilityConfirmed:false;dispatchAuthorized:false};

/** Only an unambiguous single explicit mm tuple can count as a dimensional
 * observation. Arbitrary ranges, prose, inch values or unrelated axes cannot. */
function dimensionObserved(value:string,spec:TubeRequest):boolean{
  const match=/^(Ø|⌀)?\s*(\d{1,5}(?:[.,]\d{1,3})?)\s*[x×]\s*(\d{1,5}(?:[.,]\d{1,3})?)(?:\s*[x×]\s*(\d{1,5}(?:[.,]\d{1,3})?))?\s*mm$/iu.exec(value.trim());
  if(!match)return false;
  const round=Boolean(match[1]);
  if(round===Boolean(match[4])||(round!==(spec.shape==="CHS")))return false;
  const raw=[match[2],match[3],...(match[4]?[match[4]]:[])];
  if(raw.some(x=>/^[1-9]\d{0,2}[.,]\d{3}$/.test(x)))return false;
  const mm=raw.map(x=>Number(x.replace(",", ".")));
  if(!round&&mm[0]<mm[1])[mm[0],mm[1]]=[mm[1],mm[0]];
  return mm.length===spec.mm.length&&mm.every((n,i)=>n===spec.mm[i]);
}
export function classifyExploratoryLine(lineId:string,genericGrade:boolean,result:ReadyKnowledge):ExploratoryLineResult{
  const q=result.request;
  const normalize=(s:string)=>s.trim().toUpperCase().replace(/\s+/g," ");
  const classOf=(s:string)=>/^(S(?:235|275|355|420|460))(?:JRH|J0H|J2H|K2H|NH|NLH|MH|MLH)?$/.exec(normalize(s))?.[1]??null;
  const producers:ExploratoryProducer[]=result.matches.map(m=>{
    const atoms=result.observations.filter(a=>a.companyId===m.companyId&&(
      a.kind==="technical_standard"&&normalize(a.value)===normalize(q.standard)||
      a.kind==="steel_grade"&&(genericGrade?classOf(a.value)===q.grade:normalize(a.value)===q.grade)||
      a.kind==="section_shape"&&normalize(a.value)===q.shape||
      a.kind==="dimension_range"&&dimensionObserved(a.value,q)
    ));
    const dimensional=atoms.some(a=>a.kind==="dimension_range");
    return {companyId:m.companyId,name:m.name,level:dimensional?"dimension_observed":atoms.length?"technical_clues":"directory_only",
      observations:atoms,catalogs:result.catalogs.filter(c=>c.companyId===m.companyId),exactCombinationConfirmed:false,availabilityConfirmed:false};
  });
  const rank={dimension_observed:0,technical_clues:1,directory_only:2};
  producers.sort((a,b)=>rank[a.level]-rank[b.level]||
    new Set(b.observations.map(c=>c.kind)).size-new Set(a.observations.map(c=>c.kind)).size||a.companyId.localeCompare(b.companyId));
  return {lineId,spec:q,genericGrade,totalDirectoryCandidates:result.totalDirectoryCandidates,hasMore:result.hasMore,
    claimsAtLimit:result.claimsAtLimit,catalogsAtLimit:result.catalogsAtLimit,producers};
}
