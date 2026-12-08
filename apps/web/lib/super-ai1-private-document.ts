import { makeRfqAiBatchFromParserV4, type ParserV4Observation } from "@/lib/rfq-ai-parser-v4-adapter";
import type { RfqAiLocator, RfqAiSourceIntent } from "@/lib/rfq-ai-intake-contract";
import type { AgentScope } from "./super-ai1-agent-core";

// Private document interpretation boundary. The caller must independently
// authenticate membership and exact attachment ownership and bind the parser
// receipt to the attachment bytes. This is not a storage reader or Auth gate.
// Never reuse private observations in catalog learning/shared embeddings.
type Purpose = "distinta" | "rfq" | "company_catalog";
type Receipt = AgentScope & {
  contract: "super-ai1-private-document-v1"; sourceId: string; documentSha256: string;
  parserSha256: string; state: "ready" | "revoked"; purpose: Purpose;
  intent: RfqAiSourceIntent; observedAt: string; expiresAt: string;
  observations: readonly ParserV4Observation[];
  locators?: readonly (RfqAiLocator | null)[];
};
type Result = { status: "locked" | "invalid_input" | "manual_review" | "catalog_requires_governed_submission" | "ready_for_review"; visibility:"tenant_private"; batch: ReturnType<typeof makeRfqAiBatchFromParserV4> | null; sharedKnowledge: false; trainingAuthorized: false; dispatchAuthorized: false };
const empty=(status:Result["status"]):Result=>({status,visibility:"tenant_private",batch:null,sharedKnowledge:false,trainingAuthorized:false,dispatchAuthorized:false});
const uuid=(x:unknown):x is string=>typeof x==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
const digest=(x:unknown):x is string=>typeof x==="string"&&/^[0-9a-f]{64}$/.test(x);
const instant=(x:unknown)=>typeof x==="string"&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(x)?Date.parse(x):NaN;
function knownLocator(x: RfqAiLocator | null): RfqAiLocator | null {
  if(x===null) return null;
  if(!x||typeof x!=="object") throw Error("locator");
  const integer=(n:unknown,max:number):n is number=>typeof n==="number"&&Number.isSafeInteger(n)&&n>=1&&n<=max;
  if(x.kind==="pdf_page"&&integer(x.page,10000)) return {kind:"pdf_page",page:x.page};
  if(x.kind==="spreadsheet_row"&&integer(x.row,1000000)&&typeof x.sheet==="string"&&x.sheet.length>0&&x.sheet.length<=80&&!/[\x00-\x1f\x7f]/.test(x.sheet)) return {kind:"spreadsheet_row",sheet:x.sheet,row:x.row};
  if(x.kind==="text_line"&&integer(x.line,1000000)) return {kind:"text_line",line:x.line};
  throw Error("locator");
}
export function preparePrivateDocumentIntake(scope:AgentScope, expectedSourceId:string, receipt:Receipt, now:number):Result {
  try {
    if(!scope||!uuid(scope.organizationId)||!uuid(scope.userId)||!uuid(expectedSourceId)||!receipt||receipt.contract!=="super-ai1-private-document-v1"||!Number.isSafeInteger(now)||now<0) return empty("invalid_input");
    if(receipt.organizationId!==scope.organizationId||receipt.userId!==scope.userId||receipt.sourceId!==expectedSourceId||receipt.state!=="ready"||!digest(receipt.documentSha256)||receipt.parserSha256!==receipt.documentSha256||!Number.isFinite(instant(receipt.observedAt))||!Number.isFinite(instant(receipt.expiresAt))||instant(receipt.observedAt)>now||instant(receipt.expiresAt)<=now||instant(receipt.expiresAt)-instant(receipt.observedAt)>24*60*60*1000) return empty("locked");
    if(!["distinta","rfq","company_catalog"].includes(receipt.purpose)) return empty("invalid_input");
    if(receipt.purpose==="company_catalog") return empty("catalog_requires_governed_submission");
    if(receipt.intent!=="buyer_request") return empty("manual_review");
    if(!Array.isArray(receipt.observations)||receipt.observations.length<1||receipt.observations.length>500||receipt.observations.some(x=>!x||typeof x!=="object"||Array.isArray(x))) return empty("invalid_input");
    if(receipt.locators!==undefined&&(!Array.isArray(receipt.locators)||receipt.locators.length!==receipt.observations.length)) return empty("invalid_input");
    // Prevent any offered/unknown item from being silently treated as a buyer line.
    if(receipt.observations.some(x=>typeof x.item_role!=="string"||!["requested","request","rfq","buyer_request"].includes(x.item_role.trim().toLowerCase()))) return empty("manual_review");
    const batch=makeRfqAiBatchFromParserV4({sourceId:expectedSourceId,channel:"uploaded_file",sha256:receipt.documentSha256},"buyer_request",receipt.observations,receipt.locators?.map(knownLocator));
    return {...empty("ready_for_review"),batch};
  } catch {return empty("invalid_input");}
}
