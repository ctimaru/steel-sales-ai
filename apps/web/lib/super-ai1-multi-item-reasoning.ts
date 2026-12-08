import { authorizeAgentTool, type AgentScope } from "./super-ai1-agent-core";
import { matchIndustrialEvidence, type EvidenceResult, type TubeRequest } from "./super-ai1-industrial-evidence";
import { parseReasoningRequest, estimateRequest, assemble, type ReasoningRequest, type ReasoningRuntime, type ReasoningAuthority, type ReasoningResult } from "./super-ai1-industrial-reasoning";
import type { RfqAiLocator } from "./rfq-ai-intake-contract";

/** D.2 is an offline review orchestrator, not an Auth issuer, document parser,
 * database client or commercial writer. Trusted server integration must bind
 * buyer intent, provenance, authority, current country/PRO rights, and the
 * canonical evidence reader. No caller assertion grants those rights.
 */
export const MULTI_ITEM_REASONING_CONTRACT = "super-ai1-multi-item-reasoning/v1";
export const MAX_REASONING_ITEMS = 12;
const MAX_ALTERNATIVES = 2;
const MAX_LOOKUPS = 4;
type Locale = "it-IT" | "en-GB";
type Estimate = NonNullable<ReturnType<typeof estimateRequest>>;
type Issue = ReasoningResult["issues"][number] | "duplicate_alternative" | "original_unresolved" | "invalid_batch";
type EvidenceState = "ready" | "unavailable" | "not_searched_budget" | "not_applicable";
type Provenance = { sourceId: string; locator: RfqAiLocator; status: "unverified_reference" };
type Variant = { id: string; request: ReasoningRequest | null; estimate: Estimate | null; issues: Issue[]; evidence: ReasoningResult["evidence"]; evidenceState: EvidenceState; nextSteps: ReasoningResult["nextSteps"] };
type Alternative = Variant & {
  approvalState: "pending_human_review"; applied: false; technicalEquivalenceConfirmed: false;
  engineeringReviewRequired: true;
  changes: ("standard" | "grade" | "shape" | "dimensions")[];
  delta: { weightKgM: number; meters: number; tonnes: number } | null;
};
type Item = { id: string; provenance: Provenance | null; original: Variant; alternatives: Alternative[] };
type Coverage = {
  companyId: string; name: string | null;
  exactLineIds: string[]; rangeLineIds: string[]; candidateLineIds: string[];
  undocumentedLineIds: string[]; conflictingLineIds: string[]; notObservedLineIds: string[];
  allOriginalLinesExactDocumented: boolean; availabilityConfirmed: false;
};
export type MultiItemResult = {
  contract: typeof MULTI_ITEM_REASONING_CONTRACT;
  status: "ready_for_review" | "needs_clarification" | "blocked" | "unavailable";
  issues: Issue[];
  items: Item[];
  totals: null | {
    requestedLines: number; estimatedLines: number; unresolvedLines: number; pricedLines: number;
    estimatedSubtotalMeters: number | null; estimatedSubtotalTonnes: number | null;
    totalMeters: number | null; totalTonnes: number | null;
    pricedSubtotalEur: number | null; targetTotalEur: number | null;
    alternativeIncluded: false; basis: "original_requests_only_theoretical";
  };
  search: { distinctSpecs: number; attempted: number; ready: number; unavailable: number; notSearchedBudget: number } | null;
  supplierCoverage: Coverage[];
  coverageBasis: "observed_original_lines_only";
  allSuppliersExhausted: false; humanReviewRequired: true;
  dispatchAuthorized: false; purchaseAuthorized: false; trainingAuthorized: false;
};
type RowInput = { id: string; provenance: Provenance | null; raw: Record<string, unknown>; alternatives: Record<string, unknown>[] };
type Batch = { country: string; locale: Locale; rows: RowInput[] };
const record = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const only = (x: Record<string, unknown>, keys: readonly string[]) => Object.keys(x).every(k => keys.includes(k));
const idOk = (x: unknown): x is string => typeof x === "string" && /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(x);
const countryOk = (x: unknown): x is string => typeof x === "string" && /^[A-Z]{2}$/.test(x) && x !== "US";
const scopeMatches = (a: AgentScope, b: AgentScope) => a.organizationId === b.organizationId && a.userId === b.userId;
const indexOk = (x: unknown, max: number): x is number => typeof x === "number" && Number.isSafeInteger(x) && x >= 1 && x <= max;

function provenance(x: unknown): Provenance | null {
  if (!record(x) || !only(x, ["sourceId", "locator"]) || !idOk(x.sourceId) || !record(x.locator)) return null;
  const l = x.locator;
  let locator: RfqAiLocator;
  if (l.kind === "text_line" && only(l, ["kind","line"]) && indexOk(l.line, 100000)) locator = { kind: l.kind, line: l.line };
  else if (l.kind === "pdf_page" && only(l, ["kind","page"]) && indexOk(l.page, 10000)) locator = { kind: l.kind, page: l.page };
  else if (l.kind === "spreadsheet_row" && only(l, ["kind","sheet","row"]) && typeof l.sheet === "string" &&
    /^[\p{L}\p{N} _.-]{1,60}$/u.test(l.sheet) && indexOk(l.row, 1000000)) locator = { kind: l.kind, sheet: l.sheet, row: l.row };
  else if (l.kind === "extracted_observation" && only(l, ["kind","observationIndex"]) && typeof l.observationIndex === "number" &&
    Number.isSafeInteger(l.observationIndex) && l.observationIndex >= 0 && l.observationIndex < 500) locator = { kind: l.kind, observationIndex: l.observationIndex };
  else return null;
  return { sourceId: x.sourceId, locator, status: "unverified_reference" };
}
function decodeBatch(x: unknown): Batch | null {
  if (!record(x) || !only(x, ["country","locale","purpose","items"]) || x.purpose !== "buyer_request" ||
    !countryOk(x.country) || (x.locale !== "it-IT" && x.locale !== "en-GB") ||
    !Array.isArray(x.items) || x.items.length < 1 || x.items.length > MAX_REASONING_ITEMS) return null;
  const ids = new Set<string>(), rows: RowInput[] = [];
  for (const raw of x.items) {
    if (!record(raw) || !only(raw, ["id","source","spec","quantity","barLengthM","targetEurT","alternatives"]) || !idOk(raw.id) || ids.has(raw.id)) return null;
    ids.add(raw.id);
    const ref = raw.source == null ? null : provenance(raw.source);
    if (raw.source != null && !ref) return null;
    const alts = raw.alternatives === undefined ? [] : raw.alternatives;
    if (!Array.isArray(alts) || alts.length > MAX_ALTERNATIVES) return null;
    const alternatives: Record<string, unknown>[] = [];
    for (const a of alts) {
      // Alternative quantity, length or price overrides are never inferred
      // or accepted in a technical substitution comparison.
      if (!record(a) || !only(a, ["id","spec"]) || !idOk(a.id) || ids.has(a.id)) return null;
      ids.add(a.id); alternatives.push(a);
    }
    rows.push({ id: raw.id, provenance: ref, raw, alternatives });
  }
  return { country: x.country, locale: x.locale, rows };
}
/** Explicit locale, decimal-only strings. As in RFQAI, reject a single
 * separator followed by three digits after a nonzero 1–3 digit prefix:
 * it is ambiguous with grouping. Use already normalized numeric values
 * for legitimate 3-decimal inputs. No thousand separator guessing.
 */
function decimal(v: unknown, locale: Locale): number {
  if (typeof v === "number") return v;
  if (typeof v !== "string" || v.length > 32) return NaN;
  const s = v.trim();
  if (!/^[0-9]+(?:[.,][0-9]{1,3})?$/.test(s) ||
      (locale === "it-IT" ? s.includes(".") : s.includes(",")) ||
      /^[1-9]\d{0,2}[.,]\d{3}$/.test(s)) return NaN;
  return Number(s.replace(",", "."));
}
function unit(v: unknown): unknown {
  if (typeof v !== "string" || v.length > 24) return null;
  const s = v.trim().toLowerCase();
  if (["bars","bar","barre","barra","pz","pcs","pezzi"].includes(s)) return "bars";
  if (["m","meters","meter","metres","metre","metri","metro"].includes(s)) return "meters";
  if (["t","tonne","tonnes","tonnellata","tonnellate"].includes(s)) return "tonnes";
  return null; // ambiguous US/UK "tons" never becomes metric tonnes
}
function normalizedSpec(s: unknown, locale: Locale): unknown {
  if (!record(s) || !only(s, ["standard","grade","shape","mm"])) return null;
  return { standard:s.standard, grade:s.grade, shape:s.shape, mm:Array.isArray(s.mm) && s.mm.length <= 3 ? Array.from(s.mm,n=>decimal(n,locale)) : null };
}
function normalizedQuantity(q: unknown, locale: Locale): unknown {
  return record(q) && only(q, ["unit","value"]) ? { unit:unit(q.unit), value:decimal(q.value,locale) } : null;
}
function optionalNumber(v: unknown, locale: Locale): number | null {
  return v == null ? null : decimal(v, locale);
}
const key = (q: ReasoningRequest) => JSON.stringify([q.country,q.spec.standard,q.spec.grade,q.spec.shape,q.spec.mm]);
const copySpec = (s: TubeRequest): TubeRequest => ({ standard:s.standard, grade:s.grade, shape:s.shape, mm:[...s.mm] });
function variant(id: string, raw: unknown): Variant {
  const p = parseReasoningRequest(raw);
  const v: Variant = { id, request:null, estimate:null, issues:[], evidence:null, evidenceState:"not_applicable", nextSteps:[] };
  if (!p.ok) { v.issues = p.issues; return v; }
  const estimate = estimateRequest(p.request);
  v.request = p.request;
  if (!estimate) { v.issues = ["unsupported_section"]; return v; }
  v.estimate = estimate;
  return v;
}
function makeItems(b: Batch): Item[] {
  return b.rows.map(row => {
    const original = variant(row.id, {
      country:b.country,spec:normalizedSpec(row.raw.spec,b.locale),quantity:normalizedQuantity(row.raw.quantity,b.locale),
      barLengthM:optionalNumber(row.raw.barLengthM,b.locale),targetEurT:optionalNumber(row.raw.targetEurT,b.locale),
    });
    const seen = new Set(original.request ? [key(original.request)] : []);
    const alternatives = row.alternatives.map(a => {
      const o = original.request;
      let v: Variant = original.estimate && o
        ? variant(a.id as string,{ country:b.country,spec:normalizedSpec(a.spec,b.locale),quantity:{...o.quantity},barLengthM:o.barLengthM,targetEurT:null })
        : { id:a.id as string,request:null,estimate:null,issues:["original_unresolved"],evidence:null,evidenceState:"not_applicable",nextSteps:[] };
      if (v.request && seen.has(key(v.request))) v = {...v,request:null,estimate:null,issues:["duplicate_alternative"]};
      if (v.request) seen.add(key(v.request));
      const changes: Alternative["changes"] = [];
      if (o && v.request) {
        const s=o.spec, t=v.request.spec;
        if(s.standard!==t.standard) changes.push("standard");
        if(s.grade!==t.grade) changes.push("grade");
        if(s.shape!==t.shape) changes.push("shape");
        if(JSON.stringify(s.mm)!==JSON.stringify(t.mm)) changes.push("dimensions");
      }
      const delta = original.estimate && v.estimate ? {
        weightKgM:v.estimate.weightKgM-original.estimate.weightKgM,
        meters:v.estimate.meters-original.estimate.meters, tonnes:v.estimate.tonnes-original.estimate.tonnes,
      } : null;
      const out: Alternative = { ...v,approvalState:"pending_human_review",applied:false,technicalEquivalenceConfirmed:false,engineeringReviewRequired:true,changes,delta };
      return out;
    });
    return { id:row.id,provenance:row.provenance,original,alternatives };
  });
}
function totals(items: Item[]): NonNullable<MultiItemResult["totals"]> {
  const estimates=items.flatMap(i=>i.original.estimate?[i.original.estimate]:[]);
  const priced=estimates.flatMap(e=>e.targetTotalEur===null?[]:[e.targetTotalEur]);
  const sum=(xs: number[])=>xs.length?xs.reduce((a,b)=>a+b,0):null;
  const m=sum(estimates.map(e=>e.meters)), t=sum(estimates.map(e=>e.tonnes)), p=sum(priced);
  return { requestedLines:items.length,estimatedLines:estimates.length,unresolvedLines:items.length-estimates.length,pricedLines:priced.length,
    estimatedSubtotalMeters:m,estimatedSubtotalTonnes:t,totalMeters:estimates.length===items.length?m:null,
    totalTonnes:estimates.length===items.length?t:null,pricedSubtotalEur:p,targetTotalEur:priced.length===items.length?p:null,
    alternativeIncluded:false,basis:"original_requests_only_theoretical" };
}
function coverage(items: Item[]): Coverage[] {
  const companies=new Map<string,Coverage>();
  for (const item of items) {
    for(const m of item.original.evidence?.matches??[]) {
      let c=companies.get(m.companyId);
      if(!c) {
        c={companyId:m.companyId,name:m.name,exactLineIds:[],rangeLineIds:[],candidateLineIds:[],undocumentedLineIds:[],
          conflictingLineIds:[],notObservedLineIds:[],allOriginalLinesExactDocumented:false,availabilityConfirmed:false};
        companies.set(m.companyId,c);
      } else if(c.name!==m.name) c.name=null; // conflicting labels cannot be silently merged
      if(m.level==="exact_documented") c.exactLineIds.push(item.id);
      else if(m.level==="range_compatible") c.rangeLineIds.push(item.id);
      else if(m.level==="conflicting") c.conflictingLineIds.push(item.id);
      else if(m.reason==="atomic_only") c.candidateLineIds.push(item.id);
      else c.undocumentedLineIds.push(item.id);
    }
  }
  for(const c of companies.values()) {
    const observed=new Set([...c.exactLineIds,...c.rangeLineIds,...c.candidateLineIds,...c.undocumentedLineIds,...c.conflictingLineIds]);
    c.notObservedLineIds=items.filter(i=>!observed.has(i.id)).map(i=>i.id);
    c.allOriginalLinesExactDocumented=c.name!==null && c.exactLineIds.length===items.length;
  }
  return Array.from(companies.values()).sort((a,b)=>b.exactLineIds.length-a.exactLineIds.length||b.rangeLineIds.length-a.rangeLineIds.length||a.companyId.localeCompare(b.companyId));
}
function empty(status:MultiItemResult["status"],issues:Issue[]):MultiItemResult {
  return {contract:MULTI_ITEM_REASONING_CONTRACT,status,issues,items:[],totals:null,search:null,supplierCoverage:[],
    coverageBasis:"observed_original_lines_only",allSuppliersExhausted:false,humanReviewRequired:true,
    dispatchAuthorized:false,purchaseAuthorized:false,trainingAuthorized:false};
}
function allowed(a:ReasoningAuthority,country:string,reads:number):boolean {
  return Array.isArray(a.allowedCountries) && a.allowedCountries.length<=50 && a.allowedCountries.every(countryOk) &&
    a.allowedCountries.includes(country) && authorizeAgentTool("propose_distinta",a.authority,a.mandate,0) &&
    Array.from({length:reads},(_,i)=>i+1).every(i=>authorizeAgentTool("find_industrial_evidence",a.authority,a.mandate,i));
}

/** One calculation step + one counted step per distinct exact country/spec
 * page, never reset D.1's per-mission quota. Original items get priority over
 * alternatives. Excess specs remain unsearched, not "no match". All caches
 * are local to this invocation; each read must enforce actual access/timeout.
 */
export async function reasonMultiItemPurchase(input:unknown,runtime:ReasoningRuntime):Promise<MultiItemResult> {
  try {
    const b=decodeBatch(input);
    if(!b) return empty("needs_clarification",["invalid_batch"]);
    const initial=runtime.readAuthority();
    // Require both tools even if there is no complete row.
    if(!allowed(initial,b.country,1)) return empty("blocked",["authority_denied"]);
    const scope={organizationId:initial.authority.organizationId,userId:initial.authority.userId};
    const mandate=initial.mandate.id;
    // Snapshot the initial capacity before any subsequent authority read.
    let capacity=0;
    for(let n=1;n<=MAX_LOOKUPS;n++) if(allowed(initial,b.country,n)) capacity=n; else break;
    let last=initial.authority.nowMs;
    let plannedReads=1;
    const guard=():number|null=>{
      const a=runtime.readAuthority();
      if(!scopeMatches(scope,a.authority)||a.mandate.id!==mandate||a.authority.nowMs<last||!allowed(a,b.country,plannedReads)) return null;
      last=a.authority.nowMs;return last;
    };
    if(guard()===null) return empty("blocked",["authority_changed"]);
    const items=makeItems(b);
    const variants=[...items.map(i=>i.original),...items.flatMap(i=>i.alternatives)];
    const distinct=new Map<string,ReasoningRequest>();
    for(const v of variants) if(v.request&&v.estimate&&!distinct.has(key(v.request))) distinct.set(key(v.request),v.request);
    const planned=Array.from(distinct.entries()).slice(0,capacity);
    plannedReads=Math.max(1,planned.length);
    if(guard()===null) return empty("blocked",["authority_changed"]);
    const pages=new Map<string,EvidenceResult|null>();
    for(const [k,q] of planned) {
      if(guard()===null) return empty("blocked",["authority_changed"]);
      let page;
      try {page=await runtime.readEvidence({scope:{...scope},country:q.country,spec:copySpec(q.spec)});}
      catch {
        if(guard()===null)return empty("blocked",["authority_changed"]);
        pages.set(k,null);continue;
      }
      const now=guard();
      if(now===null)return empty("blocked",["authority_changed"]);
      if(!page||!scopeMatches(scope,page)||page.country!==q.country)return empty("blocked",["evidence_scope_denied"]);
      const result=matchIndustrialEvidence(q.spec,scope,page,now);
      if(guard()===null)return empty("blocked",["authority_changed"]);
      if(result.status==="locked")return empty("blocked",["evidence_locked"]);
      pages.set(k,result.status==="ready"?result:null);
    }
    for(const v of variants) {
      if(!v.request||!v.estimate)continue;
      const k=key(v.request);
      if(!pages.has(k)) {
        v.evidenceState="not_searched_budget";
        v.nextSteps=["review_theoretical_quantity","expand_authorized_search","verify_delivery_certification_and_terms"];
        if(v.request.targetEurT!==null)v.nextSteps.push("buyer_target_not_supplier_offer");
        continue;
      }
      const matched=pages.get(k)??null;
      const review=assemble(v.request,v.estimate,matched);
      v.evidence=review.evidence;v.evidenceState=matched?"ready":"unavailable";
      v.nextSteps=review.nextSteps;v.issues=[...v.issues,...review.issues];
    }
    const sums=totals(items);
    const result=empty(sums.unresolvedLines||items.some(i=>i.alternatives.some(a=>!a.estimate))?"needs_clarification":"ready_for_review",[]);
    result.items=items;result.totals=sums;result.supplierCoverage=coverage(items);
    result.search={distinctSpecs:distinct.size,attempted:pages.size,ready:Array.from(pages.values()).filter(v=>v!==null).length,
      unavailable:Array.from(pages.values()).filter(v=>v===null).length,notSearchedBudget:distinct.size-pages.size};
    if(guard()===null)return empty("blocked",["authority_changed"]);
    return result;
  }catch{return empty("unavailable",["evidence_unavailable"]);}
}
