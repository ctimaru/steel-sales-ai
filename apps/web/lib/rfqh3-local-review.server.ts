/** C.4 local acceptance adapter only. No hosted/production mode or transport.
 * Reuses the real server renderer and authenticated RPC. No test secret may
 * come from a browser. The UI receives only the redacted reviewed text.
 */
import {createHash,randomUUID} from "node:crypto";
import {createClient} from "@/lib/supabase/server";
import {buildRfqh3Email,buildRfqh3RecipientLinks,createRfqh3DispatchSecurity,type Rfqh3EmailLine} from "@/lib/rfqh3-dispatch";
import {prepareRfqh3TrustedEnvelope} from "@/lib/rfqh3-trusted-envelope";

const UUID=/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const HEX=/^[0-9a-f]{64}$/;
const sha=(v:string)=>createHash("sha256").update(v,"utf8").digest("hex");
export type LocalTrustedReview={
  operationId:string; revision:string; expiresAt:string; dueAt:string|null; buyerMessage:string|null;
  recipients:{id:string;name:string|null;email:string;subject:string;text:string}[];
};
type Projection={
  rfqId:string;materialSha256:string;title:string;buyerOrganizationName:string;
  recipients:{id:string;name:string|null;email:string}[];lines:Rfqh3EmailLine[];
};
const record=(x:unknown):x is Record<string,unknown>=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const valid=(x:unknown,max:number):x is string=>typeof x==="string"&&x.length>0&&x.length<=max;
const nullable=(x:unknown,max:number)=>x===null||valid(x,max);
const n=(x:unknown)=>typeof x==="number"&&Number.isFinite(x);
const safeMail=(x:unknown):x is string=>valid(x,254)&&/^[^@\s]+@[^@\s]+\.example\.test$/.test(x);
export function isRfqh3LocalReviewEnabled(){
  return process.env.CI==="true"&&process.env.SUPER_AI1_E1B2_LOCAL_REVIEW==="1"&&
    process.env.NEXT_PUBLIC_SITE_URL==="http://127.0.0.1:3000"&&
    process.env.NEXT_PUBLIC_SUPABASE_URL==="http://127.0.0.1:54321"&&
    !process.env.RESEND_API_KEY&&!process.env.SUPABASE_SERVICE_ROLE_KEY&&
    HEX.test(process.env.SUPER_AI1_E1B2_REVIEW_QA_SECRET??"")&&
    HEX.test(process.env.RFQ_INVITE_SECRET??"");
}
async function rpc(action:string,args:Record<string,unknown>){
  if(!isRfqh3LocalReviewEnabled())throw Error("RFQ_REVIEW_DISABLED");
  const supabase=await createClient();
  const auth=await supabase.auth.getUser();
  if(auth.error||!auth.data.user||auth.data.user.is_anonymous)throw Error("RFQ_REVIEW_AUTH");
  const {data,error}=await supabase.rpc("super_ai1_e1b2_review_qa",{
    p_secret:process.env.SUPER_AI1_E1B2_REVIEW_QA_SECRET!,p_action:action,p_args:args
  });
  if(error)throw Error("RFQ_REVIEW_REJECTED");
  return data as unknown;
}
function projection(x:unknown,rfqId:string):Projection{
  if(!record(x)||x.rfqId!==rfqId||typeof x.materialSha256!=="string"||!HEX.test(x.materialSha256)||
    !valid(x.title,400)||!valid(x.buyerOrganizationName,400)||!Array.isArray(x.recipients)||x.recipients.length<1||x.recipients.length>100||
    !Array.isArray(x.lines)||x.lines.length<1||x.lines.length>200)throw Error("RFQ_REVIEW_PROJECTION");
  if(!x.recipients.every(r=>record(r)&&typeof r.id==="string"&&UUID.test(r.id)&&nullable(r.name,400)&&safeMail(r.email))||
    new Set(x.recipients.map(r=>r.id)).size!==x.recipients.length||
    !x.lines.every(l=>record(l)&&n(l.position)&&valid(l.description,4000)&&nullable(l.standardCode,400)&&nullable(l.gradeCode,400)&&
      nullable(l.finishCode,400)&&valid(l.quantityMode,40)&&n(l.quantity)&&(l.barLengthM===null||n(l.barLengthM))&&
      n(l.weightKgM)&&n(l.lineMeters)&&n(l.lineTonnes)&&nullable(l.note,4000)))throw Error("RFQ_REVIEW_PROJECTION");
  return x as unknown as Projection;
}
export async function prepareLocalTrustedRfqReview(input:{rfqId:string;dueAt:string|null;buyerMessage:string|null;expectedSupplierIds:string[]}):Promise<LocalTrustedReview>{
  if(!record(input)||typeof input.rfqId!=="string"||!UUID.test(input.rfqId)||!Array.isArray(input.expectedSupplierIds)||
    input.expectedSupplierIds.length<1||input.expectedSupplierIds.length>100||!input.expectedSupplierIds.every(v=>typeof v==="string"&&UUID.test(v))||
    (input.buyerMessage!==null&&(typeof input.buyerMessage!=="string"||input.buyerMessage.length>4000))||
    (input.dueAt!==null&&(typeof input.dueAt!=="string"||!Number.isFinite(Date.parse(input.dueAt))||Date.parse(input.dueAt)<=Date.now())))
    throw Error("RFQ_REVIEW_INPUT");
  const p=projection(await rpc("project",{rfq:input.rfqId}),input.rfqId);
  if(JSON.stringify(p.recipients.map(r=>r.id).sort())!==JSON.stringify(input.expectedSupplierIds.slice().sort()))
    throw Error("RFQ_REVIEW_RECIPIENTS");
  const dueAt=input.dueAt===null?null:new Date(input.dueAt).toISOString();
  const buyerMessage=input.buyerMessage?.trim()||null, preparedAt=Date.now();
  const plan=[],intents=[],recipients:LocalTrustedReview["recipients"]=[];
  let previewBytes=0;
  for(const recipient of p.recipients){
    const dispatchId=randomUUID();
    const security=createRfqh3DispatchSecurity({dispatchId,rfqId:p.rfqId,supplierId:recipient.id,attemptVersion:1});
    const links=buildRfqh3RecipientLinks(security.token);
    const email=buildRfqh3Email({buyerOrganizationName:p.buyerOrganizationName,supplierName:recipient.name,
      title:p.title,buyerMessage,dueAt,inviteUrl:links.inviteUrl,optOutUrl:links.optOutUrl,lines:p.lines});
    const envelope=prepareRfqh3TrustedEnvelope({rfqId:p.rfqId,supplierId:recipient.id,dispatchId,
      tokenHash:security.tokenHash,materialSha256:p.materialSha256,idempotencyKey:security.idempotencyKey},
      {from:"Smart Steel Sales CI <rfq@qa.example.test>",recipient:recipient.email,replyTo:null,headers:links.headers,...email},
      preparedAt,process.env.SUPER_AI1_E1B2_REVIEW_QA_SECRET!);
    plan.push(envelope.plan);
    intents.push({dispatch_id:dispatchId,payload_sha256:envelope.plan.payload_sha256,correlation:envelope.evidence.correlation,
      sender_sha256:sha(envelope.evidence.from),subject_sha256:sha(envelope.evidence.subject)});
    // Literal token redaction only in the review display, NEVER in the bound
    // envelope bytes. React renders the preview as text, not untrusted HTML.
    const text=email.text.replaceAll(encodeURIComponent(security.token),"[link personale]").replaceAll(security.token,"[link personale]");
    previewBytes+=Buffer.byteLength(text);
    if(previewBytes>524288)throw Error("RFQ_REVIEW_SIZE");
    recipients.push({...recipient,subject:email.subject,text});
  }
  const v=await rpc("prepare",{rfq:p.rfqId,material:p.materialSha256,due:dueAt,message:buyerMessage,plan,intents});
  if(!record(v)||typeof v.operation_id!=="string"||!UUID.test(v.operation_id)||typeof v.review_sha256!=="string"||
    !HEX.test(v.review_sha256)||typeof v.expires_at!=="string"||!Number.isFinite(Date.parse(v.expires_at)))throw Error("RFQ_REVIEW_RESULT");
  return {operationId:v.operation_id,revision:v.review_sha256,expiresAt:v.expires_at,dueAt,buyerMessage,recipients};
}
export async function confirmLocalTrustedRfqReview(operationId:string,revision:string){
  if(typeof operationId!=="string"||!UUID.test(operationId)||typeof revision!=="string"||!HEX.test(revision))throw Error("RFQ_REVIEW_INPUT");
  const status=await rpc("confirm",{operation:operationId,revision});
  if(status!=="confirmed_queued"&&status!=="already_confirmed")throw Error("RFQ_REVIEW_RESULT");
  return status;
}
