/** A.6.15.A: a minimal, same-tab search hint, NOT a transcript, technical
 * result, contact record, consent, entitlement or durable Company Memory.
 * The current server-admitted campaign supplies the scope and bill revision.
 * A fresh explicit user turn and the existing server reader are still required.
 */
export type CampaignSearchHint={
  country:string;
  mode:"standard"|"broader";
  lastCheckedProducerId?:string;
};
export const CAMPAIGN_SEARCH_HINT_TTL=30*60*1000;
const KEY="smart-steel-sales:campaign-search-hint:v1";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DIGEST=/^[0-9a-f]{64}$/;
type HintStorage=Pick<Storage,"getItem"|"setItem"|"removeItem">;
type Envelope={version:1;fingerprint:string;savedAt:number;hint:CampaignSearchHint};
function object(value:unknown):value is Record<string,unknown>{
  return !!value&&typeof value==="object"&&!Array.isArray(value);
}
function validatedHint(value:unknown):CampaignSearchHint|null{
  if(!object(value)||Object.keys(value).some(k=>!["country","mode","lastCheckedProducerId"].includes(k))||
    typeof value.country!=="string"||!/^[A-Z]{2}$/.test(value.country)||
    (value.mode!=="standard"&&value.mode!=="broader")||(value.mode==="broader"&&value.country!=="IT")||
    (value.lastCheckedProducerId!==undefined&&(typeof value.lastCheckedProducerId!=="string"||!UUID.test(value.lastCheckedProducerId))))return null;
  return {country:value.country,mode:value.mode,...(typeof value.lastCheckedProducerId==="string"?{lastCheckedProducerId:value.lastCheckedProducerId}:{})};
}
/** Reload drops the in-memory transcript and can reset the UI to Italian.
 * Bind live responses to the locale, but hash only the unchanged commercial
 * scope for the tab hint. This never restores results or a pending reply. */
export function campaignSearchKeys(
  binding:{organizationId:string;userId:string;rfqId:string;distintaId:string},
  phase:"suppliers"|"review",locale:"it"|"en",lines:readonly unknown[],enabled:boolean,
){
  const searchHintScope=JSON.stringify([binding,phase,lines,enabled]);
  return {producerContextKey:locale+":"+searchHintScope,searchHintScope};
}
/** The raw tenant/user/RFQ/material snapshot never enters the storage value. */
export async function searchHintFingerprint(revisionScope:string):Promise<string|null>{
  try{
    if(!revisionScope||revisionScope.length>100000||!globalThis.crypto?.subtle)return null;
    const digest=await globalThis.crypto.subtle.digest("SHA-256",new TextEncoder().encode(revisionScope));
    return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
  }catch{return null;}
}
export function encodeCampaignSearchHint(fingerprint:string,hint:CampaignSearchHint,now=Date.now()):string|null{
  const valid=validatedHint(hint);
  if(!DIGEST.test(fingerprint)||!valid||!Number.isFinite(now)||now<0)return null;
  const envelope:Envelope={version:1,fingerprint,savedAt:now,hint:valid};
  return JSON.stringify(envelope);
}
export function decodeCampaignSearchHint(raw:string|null,fingerprint:string,now=Date.now()):CampaignSearchHint|null{
  if(!raw||raw.length>512||!DIGEST.test(fingerprint)||!Number.isFinite(now))return null;
  try{
    const value:unknown=JSON.parse(raw);
    if(!object(value)||Object.keys(value).length!==4||value.version!==1||value.fingerprint!==fingerprint||
      typeof value.savedAt!=="number"||!Number.isFinite(value.savedAt)||value.savedAt<0||value.savedAt>now||
      now-value.savedAt>CAMPAIGN_SEARCH_HINT_TTL)return null;
    return validatedHint(value.hint);
  }catch{return null;}
}
function tabStorage():HintStorage|null{
  try{return typeof window==="undefined"?null:window.sessionStorage;}catch{return null;}
}
/** One bounded record per tab. Invalid, stale or mismatched scope is discarded;
 * unavailable storage does not prevent normal in-memory use or a new search. */
export function readCampaignSearchHint(fingerprint:string,storage:HintStorage|null=tabStorage(),now=Date.now()):CampaignSearchHint|null{
  try{
    if(!storage)return null;
    const raw=storage.getItem(KEY);
    const hint=decodeCampaignSearchHint(raw,fingerprint,now);
    if(raw&&!hint)storage.removeItem(KEY);
    return hint;
  }catch{return null;}
}
export function writeCampaignSearchHint(fingerprint:string,hint:CampaignSearchHint,storage:HintStorage|null=tabStorage(),now=Date.now()):boolean{
  try{
    const raw=encodeCampaignSearchHint(fingerprint,hint,now);
    if(!storage||!raw)return false;
    storage.setItem(KEY,raw);
    return true;
  }catch{return false;}
}
/** A newly chosen country takes precedence. A missing hint is not permission
 * to guess the old country or silently broaden an ordinary search. */
export function resumeSearchHint(selectedCountry:string,remembered:CampaignSearchHint|null):CampaignSearchHint|null{
  const hint=validatedHint(remembered);
  if(!selectedCountry)return hint;
  if(hint?.country===selectedCountry)return hint;
  return validatedHint({country:selectedCountry,mode:"standard"});
}
