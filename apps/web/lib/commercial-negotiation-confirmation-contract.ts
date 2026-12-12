/** Strict public review selection. The database independently revalidates all
 * fields; this contract is not permission or an email payload. */
export type AssistedReviewInput=Readonly<{
  reviewKey:string;rfqId:string;snapshotId:string;supplierId:string;quoteId:string;revisionNo:number;
  originalCents:number;proposedCents:number;
  targets:readonly {lineId:string;basis:"eur_t"|"eur_m";value:string}[];
}>;
export type AssistedPreparation={status:"ready";operationId:string;expiresAt:string}|{status:"blocked"};
export type AssistedConfirmation={status:"accepted"|"registered_uncertain"|"already_confirmed"|"uncertain"|"blocked"};
export const uuid=(x:unknown):x is string=>typeof x==="string"&&/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(x);
export const record=(x:unknown):x is Record<string,unknown>=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const cents=(x:unknown):x is number=>typeof x==="number"&&Number.isSafeInteger(x)&&x>=0;
const rate=(x:unknown):x is string=>typeof x==="string"&&/^(0|[1-9]\d{0,11})\.\d{6}$/.test(x)&&x!=="0.000000";
const fields=(x:Record<string,unknown>,keys:string[])=>Object.keys(x).length===keys.length&&keys.every(k=>Object.prototype.hasOwnProperty.call(x,k));
export function parseAssistedReview(input:unknown):AssistedReviewInput|null {
  if(!record(input)||!fields(input,["reviewKey","rfqId","snapshotId","supplierId","quoteId","revisionNo","originalCents","proposedCents","targets"]))return null;
  const {reviewKey,rfqId,snapshotId,supplierId,quoteId,revisionNo,originalCents,proposedCents,targets}=input;
  if(!uuid(reviewKey)||!uuid(rfqId)||!uuid(snapshotId)||!uuid(supplierId)||!uuid(quoteId)||
    typeof revisionNo!=="number"||!Number.isInteger(revisionNo)||revisionNo<1||revisionNo>2147483647||
    !cents(originalCents)||!cents(proposedCents)||!Array.isArray(targets)||targets.length<1||targets.length>200)return null;
  const seen=new Set<string>(),parsed:AssistedReviewInput["targets"][number][]=[];
  for(const t of targets){
    if(!record(t)||!fields(t,["lineId","basis","value"])||!uuid(t.lineId)||seen.has(t.lineId)||
      (t.basis!=="eur_t"&&t.basis!=="eur_m")||!rate(t.value))return null;
    seen.add(t.lineId);parsed.push({lineId:t.lineId,basis:t.basis,value:t.value});
  }
  parsed.sort((a,b)=>a.lineId<b.lineId?-1:a.lineId>b.lineId?1:0);
  return {reviewKey,rfqId,snapshotId,supplierId,quoteId,revisionNo,originalCents,proposedCents,targets:parsed};
}
export function readAssistedPreparation(input:AssistedReviewInput,value:unknown,now:number):AssistedPreparation {
  if(!record(value)||!uuid(value.operationId)||typeof value.expiresAt!=="string"||
    !Number.isFinite(Date.parse(value.expiresAt))||Date.parse(value.expiresAt)<=now||Date.parse(value.expiresAt)>now+360000||
    value.notificationAllowed!==false||value.body!=="Ti chiediamo una revisione dell'offerta secondo i target indicati per le righe selezionate."||
    value.reviewKey!==input.reviewKey||value.rfqId!==input.rfqId||value.snapshotId!==input.snapshotId||
    value.supplierId!==input.supplierId||value.quoteId!==input.quoteId||value.revisionNo!==input.revisionNo||
    value.originalCents!==input.originalCents||value.proposedCents!==input.proposedCents||
    !Array.isArray(value.targets)||value.targets.length!==input.targets.length)return {status:"blocked"};
  for(let i=0;i<input.targets.length;i++){
    const actual=value.targets[i],expected=input.targets[i];
    if(!record(actual)||!fields(actual,["lineId","basis","value"])||actual.lineId!==expected.lineId||actual.basis!==expected.basis||actual.value!==expected.value)return {status:"blocked"};
  }
  // No internal projection, contact data, capability, digest or secret leaves the server.
  return {status:"ready",operationId:value.operationId,expiresAt:value.expiresAt};
}
