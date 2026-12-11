/** B2.C2.A2 review candidate. Server-side final commercial transport gate.
 * Does not grant authority: caller must supply an exact database preflight.
 * No arbitrary provider endpoint, redirects, multiple recipients or test-to-live fallback.
 */
type Envelope=Readonly<{endpoint:string;apiKey:string;recipient:string;idempotencyKey:string;body:string}>;
const LIVE="https://api.resend.com/emails";
const LOCAL=new Set(["http://127.0.0.1:38081/emails","http://127.0.0.1:38779/emails"]);
const localKey="flow1-local-synthetic";
const mailbox=/^[a-z0-9.!#$%&'*+/=?^_\x60{|}~-]+@[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z0-9-]+$/;
const reserved=(domain:string)=>/^(?:.*\.)?(?:test|invalid|localhost|example)$/.test(domain)||
  /^(?:.*\.)?example\.(?:com|net|org)$/.test(domain);
function reject():never{throw Error("COMMERCIAL_EGRESS_BLOCKED");}
export function assertCommercialEgress(input:Envelope):void{
  // Hosted review is intentionally inert for every commercial sender.
  if(process.env.VERCEL_ENV==="preview")reject();
  if(typeof input.recipient!=="string"||input.recipient.length>254||!mailbox.test(input.recipient)||
    input.recipient.includes("..")||typeof input.idempotencyKey!=="string"||
    !/^[a-zA-Z0-9_-]{1,200}$/.test(input.idempotencyKey)||
    typeof input.body!=="string"||input.body.length>2000000||!input.apiKey||input.apiKey!==process.env.RESEND_API_KEY)reject();
  let body:unknown;
  try{body=JSON.parse(input.body);}catch{return reject();}
  if(!body||typeof body!=="object"||Array.isArray(body))reject();
  const b=body as Record<string,unknown>;
  if(!Array.isArray(b.to)||b.to.length!==1||b.to[0]!==input.recipient||"cc" in b||"bcc" in b)reject();
  const domain=input.recipient.split("@")[1];
  if(LOCAL.has(input.endpoint)){
    if(process.env.CI!=="true"||process.env.FLOW1_LOCAL_PROVIDER!=="true"||
      process.env.NEXT_PUBLIC_SUPABASE_URL!=="http://127.0.0.1:54321"||
      process.env.NEXT_PUBLIC_SITE_URL!=="http://127.0.0.1:3000"||
      input.apiKey!==localKey||process.env.VERCEL_ENV||process.env.VERCEL==="1"||
      !domain.endsWith(".test"))reject();
    return;
  }
  if(input.endpoint!==LIVE||reserved(domain)||input.apiKey===localKey||
    process.env.CI==="true"||process.env.FLOW1_LOCAL_PROVIDER==="true"||
    process.env.FLOW1_EMAIL_LOCAL_URL||process.env.RFQ_ASSISTED_DELIVERY_LOCAL_URL||
    !process.env.NEXT_PUBLIC_SUPABASE_URL?.startsWith("https://"))reject();
}
/** The exact same immutable bytes and recipient checked before/after the DB
 * preflight are passed to fetch. Reject even truthy non-boolean authorization.
 * A caller may not supply URL, redirect settings or Authorization headers separately.
 */
export async function postCommercialEmail(input:Envelope,authorize:()=>Promise<boolean>):Promise<Response>{
  const request=Object.freeze({...input});
  assertCommercialEgress(request);
  if(await authorize()!==true)reject();
  assertCommercialEgress(request);
  return fetch(request.endpoint,{method:"POST",redirect:"error",cache:"no-store",
    signal:AbortSignal.timeout(8000),headers:{Authorization:"Bearer "+request.apiKey,
      "Content-Type":"application/json","Idempotency-Key":request.idempotencyKey},body:request.body});
}
