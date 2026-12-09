/** C.5 protected provider candidate; not wired into the live UI.
 * The caller must supply the original trusted renderer's immutable envelope
 * and a durable server-only adapter to the confirmed-attempt ledger.
 * No general-purpose sending, no automatic retry, no secret from the browser.
 */
import {createHash} from "node:crypto";
import type {prepareRfqh3TrustedEnvelope} from "./rfqh3-trusted-envelope";

type Prepared=ReturnType<typeof prepareRfqh3TrustedEnvelope>;
type Attempt=Readonly<{operationId:string;dispatchId:string;recipient:string;idempotencyKey:string;payloadSha256:string}>;
type Store=Readonly<{
  reserve(a:Attempt):Promise<boolean>;
  authorizePost(a:Attempt):Promise<boolean>;
  acknowledge(a:Attempt,providerId:string):Promise<boolean>;
  uncertain(a:Attempt):Promise<void>;
}>;
type Result=Readonly<{status:"blocked"|"already_reserved"|"uncertain"|"accepted";automaticRetryAllowed:false}>;
const result=(status:Result["status"]):Result=>({status,automaticRetryAllowed:false});
const uuid=/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const hex=/^[0-9a-f]{64}$/;
const testMail=/^(delivered|bounced|complained|suppressed)(\+[a-z0-9-]{1,48})?@resend\.dev$/;
const sha=(s:string)=>createHash("sha256").update(s,"utf8").digest("hex");
const staging="https://lwrrrphakpbjhbzljqhn.supabase.co";

/** No arbitrary host, path, headers or credential can originate in user
 * input. Real provider mode accepts ONLY documented Resend test recipients.
 * Admission is still enforced by the caller's durable DB adapter. */
function target(p:Prepared,localUrl?:string){
  if(localUrl!==undefined){
    const u=new URL(localUrl);
    if(process.env.CI!=="true"||process.env.SUPER_AI1_E1B2_LOCAL_TRANSPORT!=="1"||
      process.env.NEXT_PUBLIC_SUPABASE_URL!=="http://127.0.0.1:54321"||
      process.env.NEXT_PUBLIC_SITE_URL!=="http://127.0.0.1:3000"||process.env.VERCEL_ENV||
      process.env.RESEND_API_KEY||process.env.SUPER_AI1_E1B2_RESEND_TEST_KEY||
      u.protocol!=="http:"||u.hostname!=="127.0.0.1"||!u.port||u.pathname!=="/emails"||
      u.username||u.password||u.search||u.hash||!p.evidence.recipient.endsWith(".example.test"))return null;
    return {url:u.href,key:"sss-c5-loopback-only"};
  }
  const key=process.env.SUPER_AI1_E1B2_RESEND_TEST_KEY;
  if(process.env.SUPER_AI1_E1B2_HOSTED_PROVIDER_PILOT!=="1"||
    process.env.VERCEL_ENV!=="preview"||process.env.CI==="true"||
    process.env.NEXT_PUBLIC_SUPABASE_URL!==staging||
    !key||!key.startsWith("re_")||key===process.env.RESEND_API_KEY||
    !testMail.test(p.evidence.recipient)||
    !process.env.SUPER_AI1_E1B2_TEST_FROM||p.evidence.from!==process.env.SUPER_AI1_E1B2_TEST_FROM)return null;
  return {url:"https://api.resend.com/emails",key};
}
function validPrepared(p:Prepared,operationId:string){
  const e=p.evidence,b=p.plan;
  if(!uuid.test(operationId)||!uuid.test(e.rfqId)||!uuid.test(e.supplierId)||!uuid.test(e.dispatchId)||
    !hex.test(e.payloadSha256)||!hex.test(e.correlation)||!hex.test(e.materialSha256)||!hex.test(b.token_hash)||
    e.idempotencyKey!=="rfqh3-"+e.dispatchId+"-invite-v1"||b.idempotency_key!==e.idempotencyKey||
    b.dispatch_id!==e.dispatchId||b.supplier_id!==e.supplierId||b.payload_sha256!==e.payloadSha256||
    b.recipient_sha256!==sha(e.recipient)||typeof p.requestBody!=="string"||
    Buffer.byteLength(p.requestBody)>524288||sha(p.requestBody)!==e.payloadSha256)return false;
  const body=JSON.parse(p.requestBody);
  return body&&typeof body==="object"&&!Array.isArray(body)&&
    JSON.stringify(body.to)===JSON.stringify([e.recipient])&&body.from===e.from&&body.subject===e.subject&&
    JSON.stringify(body.tags)===JSON.stringify([{name:"sss_rfq_invite_v1",value:e.correlation}])&&
    typeof body.text==="string"&&typeof body.html==="string"&&
    Object.keys(body).every(k=>["from","to","subject","html","text","headers","tags"].includes(k))&&
    body.headers?.["List-Unsubscribe-Post"]==="List-Unsubscribe=One-Click";
}
export async function executeProtectedRfqh3Delivery(p:Prepared,operationId:string,store:Store,localUrl?:string):Promise<Result>{
  let endpoint:ReturnType<typeof target>;
  try{if(!validPrepared(p,operationId))return result("blocked");endpoint=target(p,localUrl);}
  catch{return result("blocked");}
  if(!endpoint)return result("blocked");
  const e=p.evidence,requestBody=p.requestBody,idempotencyKey=e.idempotencyKey;
  const a=Object.freeze({operationId,dispatchId:e.dispatchId,recipient:e.recipient,idempotencyKey:e.idempotencyKey,payloadSha256:e.payloadSha256});
  let reserved:boolean;
  try{reserved=await store.reserve(a);}catch{return result("uncertain");}
  if(reserved!==true)return result("already_reserved");
  const uncertain=async()=>{try{await store.uncertain(a);}catch{/* hold is already durable */}return result("uncertain");};
  try{
    if(await store.authorizePost(a)!==true)return result("blocked");
    const response=await fetch(endpoint.url,{method:"POST",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(8000),
      headers:{Authorization:"Bearer "+endpoint.key,"Content-Type":"application/json","Idempotency-Key":idempotencyKey},
      body:requestBody});
    if(!response.ok)return await uncertain();
    const body:unknown=await response.json();
    if(!body||typeof body!=="object"||!("id" in body)||typeof body.id!=="string"||!uuid.test(body.id))
      return await uncertain();
    if(await store.acknowledge(a,body.id)!==true)return await uncertain();
    return result("accepted");
  }catch{return await uncertain();}
}
