import { createHash } from "node:crypto";
import { projectCanonicalCatalog } from "./super-ai1-catalog-source";
import type { AgentScope } from "./super-ai1-agent-core";

// C.3: a private release-review plan only. The byte receipt must be produced
// by the trusted worker in the same governed operation. The gold set and review
// must come from an independent authorized reviewer, not the document or LLM.
// This is NOT a reviewer authorization service or a publication writer.
type Row = { sourceLocator: string; standard: string; grade: string; shape: "RHS" | "SHS" | "CHS"; dimensionsMm: number[] };
type Review = { fingerprint: string; reviewerId: string; organizationId: string; reviewedAt: string; decision: "approved" | "rejected" };
type Result = { status: "locked" | "invalid_input" | "source_mismatch" | "awaiting_review" | "review_rejected" | "reviewed_candidate"; fingerprint: string | null; exactRows: number; rejectedRows: number; canPublish: false; joint: []; trainingAuthorized: false };
const empty = (status: Result["status"]): Result => ({status,fingerprint:null,exactRows:0,rejectedRows:0,canPublish:false,joint:[],trainingAuthorized:false});
const uuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const sha = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{64}$/.test(v);
const plain = (v: unknown): v is Record<string,unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const timestamp = (v: unknown) => typeof v==="string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|[+-]\d\d:\d\d)$/.test(v) ? Date.parse(v) : NaN;
const hash = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");
function rows(v: unknown): Row[] | null {
  if (!Array.isArray(v) || v.length<1 || v.length>160) return null;
  const seen=new Set<string>(), result: Row[]=[];
  for(const r of v) {
    if(!plain(r) || typeof r.sourceLocator!=="string" || !/^csv_row:(?:[2-9]|[1-9]\d{1,2}|1000)$/.test(r.sourceLocator) || seen.has(r.sourceLocator) ||
       typeof r.standard!=="string" || !/^EN 102(?:10|19)(?:-[12])?$/.test(r.standard) || typeof r.grade!=="string" || !/^S(?:235|275|355|420|460)(?:JR|J0|J2|M|ML|N|NL)?H$/.test(r.grade) ||
       (r.shape!=="CHS" && r.shape!=="SHS" && r.shape!=="RHS") || !Array.isArray(r.dimensionsMm) || r.dimensionsMm.length!==(r.shape==="CHS"?2:3) || !r.dimensionsMm.every(n=>typeof n==="number"&&Number.isFinite(n)&&n>0&&n<=10000&&Math.abs(n*1000-Math.round(n*1000))<1e-6)) return null;
    const d=r.dimensionsMm;
    if((r.shape==="RHS"&&d[0]<=d[1])||(r.shape==="SHS"&&d[0]!==d[1])||2*d[d.length-1]>=Math.min(...d.slice(0,-1))) return null;
    seen.add(r.sourceLocator);result.push({sourceLocator:r.sourceLocator,standard:r.standard,grade:r.grade,shape:r.shape,dimensionsMm:[...d]});
  }
  return result.sort((a,b)=>a.sourceLocator.localeCompare(b.sourceLocator));
}
export function prepareCatalogReview(scope: AgentScope, expected: {catalogId:string;companyId:string}, snapshot: unknown, byteReceipt: unknown, benchmark: unknown, review: Review | null, now: number): Result {
  try {
    if(!scope||!uuid(scope.organizationId)||!uuid(scope.userId)||!expected||!uuid(expected.catalogId)||!uuid(expected.companyId)||!Number.isSafeInteger(now)||now<0) return empty("invalid_input");
    const canonical=projectCanonicalCatalog(scope,expected,snapshot,now);
    if(canonical.status==="locked") return empty("locked");
    if(canonical.status!=="ready_private" || !plain(snapshot)||!plain(snapshot.grant)||!plain(byteReceipt)||!plain(benchmark)) return empty("invalid_input");
    const g=snapshot.grant;
    const checked=timestamp(byteReceipt.checkedAt);
    if(g.document_format!=="csv"||byteReceipt.contract!=="super-ai1-c3-byte-receipt-v1"||byteReceipt.catalogId!==expected.catalogId||byteReceipt.companyId!==expected.companyId||!sha(byteReceipt.documentSha256)||byteReceipt.documentSha256!==g.document_sha256||byteReceipt.sourceUrl!==g.source_url||byteReceipt.edition!==g.edition||byteReceipt.publishedClaims!==0||!Number.isFinite(checked)||checked>now||now-checked>15*60*1000||checked<timestamp(g.verified_at)) return empty("locked");
    if(typeof byteReceipt.rejectedRows!=="number"||!Number.isSafeInteger(byteReceipt.rejectedRows)||byteReceipt.rejectedRows<0||byteReceipt.rejectedRows>500) return empty("invalid_input");
    if(benchmark.contract!=="super-ai1-c3-gold-v1"||benchmark.catalogId!==expected.catalogId||benchmark.companyId!==expected.companyId||benchmark.documentSha256!==g.document_sha256||!uuid(benchmark.reviewerId)||benchmark.reviewerId===scope.userId||benchmark.organizationId!==scope.organizationId) return empty("locked");
    const extracted=rows(byteReceipt.rows), gold=rows(benchmark.rows), verified=rows(canonical.verifiedCsv);
    if(!extracted||!gold||!verified||byteReceipt.rejectedRows!==0||JSON.stringify(extracted)!==JSON.stringify(gold)||JSON.stringify(extracted)!==JSON.stringify(verified)) return {...empty("source_mismatch"),rejectedRows:byteReceipt.rejectedRows};
    // Bind review to exact bytes, scope, revision, current rights and all verified
    // canonical row IDs/verification dates, not just an LLM's extracted values.
    const fp=hash([scope.organizationId,scope.userId,expected.catalogId,expected.companyId,g.document_sha256,g.source_url,g.edition,g.verified_at,g.expires_at,benchmark.reviewerId,extracted,canonical.verifiedCsv.map(v=>[v.id,v.sourceLocator,v.verifiedAt]).sort((a,b)=>a[0].localeCompare(b[0]))]);
    const plan={...empty("awaiting_review"),fingerprint:fp,exactRows:extracted.length};
    if(review===null) return plan;
    const at=timestamp(review.reviewedAt);
    if(!plain(review)||!uuid(review.reviewerId)||review.reviewerId!==benchmark.reviewerId||review.organizationId!==scope.organizationId||review.fingerprint!==fp||!Number.isFinite(at)||at<checked||at>now||!["approved","rejected"].includes(review.decision)) return empty("locked");
    return review.decision==="rejected"?{...empty("review_rejected"),fingerprint:fp}:{...plan,status:"reviewed_candidate"};
  } catch {return empty("invalid_input");}
}
