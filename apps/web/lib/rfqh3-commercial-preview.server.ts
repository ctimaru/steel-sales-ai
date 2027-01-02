/** TCI.E.2.C.2: authenticated, display-only RFQ preview. No execution envelope. */
import {createClient} from "@/lib/supabase/server";
import {officeWriteDenied} from "@/lib/office-profile-guard";
import {commercialPreviewMode,trustedReviewEnabled} from "@/lib/super-ai1-e1b2-staging-mode";
import {purchasingPilotIdentity,readRfqPreviewPilot} from "@/lib/super-ai1-rfq-preview-pilot";
import {buildRfqh3Email,type Rfqh3EmailLine} from "@/lib/rfqh3-dispatch";

const UUID=/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const record=(x:unknown):x is Record<string,unknown>=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const string=(x:unknown,max:number):x is string=>typeof x==="string"&&x.length>0&&x.length<=max;
// Match the SQL allowlist: optional textual fields may be null or empty strings.
const nullable=(x:unknown,max:number)=>x===null||(typeof x==="string"&&x.length<=max);
const number=(x:unknown)=>typeof x==="number"&&Number.isFinite(x);
const validId=(x:unknown):x is string=>typeof x==="string"&&UUID.test(x);
const safeMail=(x:unknown):x is string=>string(x,254)&&/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x);
export type CommercialPreviewInput={rfqId:string;dueAt:string|null;buyerMessage:string|null;expectedSupplierIds:string[]};
export type TrustedCommercialPreview={
  mode:"read_only_preview";sendAllowed:false;confirmationAllowed:false;
  dueAt:string|null;buyerMessage:string|null;
  recipients:{id:string;name:string|null;email:string;subject:string;text:string}[];
};
export async function prepareStagingCommercialPreview(input:CommercialPreviewInput):Promise<TrustedCommercialPreview>{
  if(!commercialPreviewMode()||!trustedReviewEnabled())throw Error("TCI_PREVIEW_DISABLED");
  if(!record(input)||!validId(input.rfqId)||!Array.isArray(input.expectedSupplierIds)||
    input.expectedSupplierIds.length<1||input.expectedSupplierIds.length>100||
    !input.expectedSupplierIds.every(validId)||new Set(input.expectedSupplierIds).size!==input.expectedSupplierIds.length||
    (input.buyerMessage!==null&&(typeof input.buyerMessage!=="string"||input.buyerMessage.length>4000))||
    (input.dueAt!==null&&(typeof input.dueAt!=="string"||!Number.isFinite(Date.parse(input.dueAt))||Date.parse(input.dueAt)<=Date.now())))
    throw Error("TCI_PREVIEW_INPUT");
  const supabase=await createClient();
  const auth=await supabase.auth.getUser();
  if(auth.error||!auth.data.user||auth.data.user.is_anonymous||await officeWriteDenied("purchasing"))
    throw Error("TCI_PREVIEW_AUTH");
  if(!commercialPreviewMode()||!trustedReviewEnabled())throw Error("TCI_PREVIEW_DISABLED");
  return readCommercialPreview(supabase,process.env.SUPER_AI1_E1B2_REVIEW_SECRET!,input);
}

/** Dedicated read-only route, separate from the workspace and legacy dispatch actions. */
export async function readProductionCommercialPreviewPilot():Promise<TrustedCommercialPreview|null>{
  const pilot=readRfqPreviewPilot(process.env);
  if(!pilot)return null;
  const supabase=await createClient();
  const auth=await supabase.auth.getUser();
  if(auth.error||auth.data.user?.id!==pilot.actor||auth.data.user.is_anonymous!==false)return null;
  const [member,authority]=await Promise.all([
    supabase.from("organization_memberships").select("role,business_role,status")
      .eq("user_id",pilot.actor).eq("organization_id",pilot.org).eq("status","active").maybeSingle(),
    supabase.rpc("platform_access_context"),
  ]);
  if(member.error||authority.error||
    !purchasingPilotIdentity(pilot.actor,auth.data.user,member.data,authority.data)||
    Date.now()>=pilot.expiry)return null;
  // The installed RPC independently checks the expiring admission, tenant,
  // owner, member, licence, exact live qualified contact and suppressions.
  const result=await readCommercialPreview(supabase,pilot.secret,{
    rfqId:pilot.rfq,expectedSupplierIds:[pilot.supplier],dueAt:null,buyerMessage:null,
  });
  return Date.now()<pilot.expiry&&result.recipients.length===1&&
    result.recipients[0].email===pilot.email?result:null;
}

async function readCommercialPreview(
  supabase:Awaited<ReturnType<typeof createClient>>, secret:string,input:CommercialPreviewInput,
):Promise<TrustedCommercialPreview>{
  const {data,error}=await supabase.rpc("super_ai1_tci_commercial_preview",{
    p_secret:secret,p_rfq:input.rfqId,
    p_expected_supplier_ids:input.expectedSupplierIds});
  const p:unknown=data;
  if(error)throw Error("TCI_PREVIEW_RPC_DENIED");
  if(!record(p)||p.contract!=="tci-commercial-preview-v1"||p.mode!=="read_only_preview"||
    p.sendAllowed!==false||p.confirmationAllowed!==false||p.rfqId!==input.rfqId||
    !string(p.title,400)||!string(p.buyerOrganizationName,400)||
    !Array.isArray(p.recipients)||p.recipients.length<1||p.recipients.length>100||
    !Array.isArray(p.lines)||p.lines.length<1||p.lines.length>200)
    throw Error("TCI_PREVIEW_REJECTED");
  if(!p.recipients.every(r=>record(r)&&validId(r.id)&&nullable(r.name,400)&&safeMail(r.email))||
    new Set(p.recipients.map(r=>r.id)).size!==p.recipients.length||
    JSON.stringify(p.recipients.map(r=>r.id).sort())!==JSON.stringify(input.expectedSupplierIds.slice().sort())||
    !p.lines.every(l=>record(l)&&number(l.position)&&string(l.description,4000)&&
      nullable(l.standardCode,400)&&nullable(l.gradeCode,400)&&nullable(l.finishCode,400)&&
      typeof l.quantityMode==="string"&&["bars","meters","tonnes"].includes(l.quantityMode)&&number(l.quantity)&&
      (l.barLengthM===null||number(l.barLengthM))&&number(l.weightKgM)&&number(l.lineMeters)&&number(l.lineTonnes)&&nullable(l.note,4000)))
    throw Error("TCI_PREVIEW_PROJECTION");
  const dueAt=input.dueAt===null?null:new Date(input.dueAt).toISOString();
  const buyerMessage=input.buyerMessage?.trim()||null;
  const recipients:TrustedCommercialPreview["recipients"]=[];
  let bytes=0;
  for(const r of p.recipients as {id:string;name:string|null;email:string}[]){
    // The existing renderer, with inert display labels instead of personal links.
    // No dispatch ID, security helper, token, signed envelope, prepare or confirm.
    const email=buildRfqh3Email({buyerOrganizationName:p.buyerOrganizationName,supplierName:r.name,
      title:p.title,buyerMessage,dueAt,inviteUrl:"[link personale non generato]",
      optOutUrl:"[link disiscrizione non generato]",lines:p.lines as Rfqh3EmailLine[]});
    bytes+=Buffer.byteLength(email.subject)+Buffer.byteLength(email.text);
    if(bytes>524288)throw Error("TCI_PREVIEW_SIZE");
    recipients.push({id:r.id,name:r.name,email:r.email,subject:email.subject,text:email.text});
  }
  return {mode:"read_only_preview",sendAllowed:false,confirmationAllowed:false,dueAt,buyerMessage,recipients};
}
