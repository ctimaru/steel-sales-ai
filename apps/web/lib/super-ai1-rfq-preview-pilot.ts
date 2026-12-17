/** Exact one-actor, one-RFQ, one-synthetic-recipient production preview envelope. */
type Env=Readonly<Record<string,string|undefined>>;
const UUID=/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const HEX=/^[0-9a-f]{64}$/;
// Reuse the qualified disposable fixture; .invalid is rejected by the legacy C1 write guard.
const SYNTHETIC="sales@tci-preview-official.invalid";
const MAX_MS=60*60*1000;

export function readRfqPreviewPilot(env:Env,now=Date.now()){
  const {SUPER_AI1_TCI_PILOT_ACTOR:actor,SUPER_AI1_TCI_PILOT_ORG:org,
    SUPER_AI1_TCI_PILOT_RFQ:rfq,SUPER_AI1_TCI_PILOT_SUPPLIER:supplier,
    SUPER_AI1_TCI_PILOT_RECIPIENT:email,SUPER_AI1_TCI_PILOT_SECRET:secret,
    SUPER_AI1_TCI_PILOT_EXPIRES_AT:ends}=env;
  const expiry=Date.parse(ends??"");
  if(env.VERCEL_ENV!=="production"||env.CI==="true"||env.SUPER_AI1_TCI_PILOT_ENABLED!=="1"||
    env.NEXT_PUBLIC_SUPABASE_URL!=="https://ecrafjdummcdfycznitx.supabase.co"||
    !actor||!UUID.test(actor)||!org||!UUID.test(org)||!rfq||!UUID.test(rfq)||
    !supplier||!UUID.test(supplier)||email!==SYNTHETIC||
    !secret||!HEX.test(secret)||secret===env.RFQ_INVITE_SECRET||secret===env.SUPER_AI1_E1B2_REVIEW_SECRET||
    !ends||!ends.endsWith("Z")||!Number.isFinite(now)||!Number.isFinite(expiry)||
    expiry<=now||expiry-now>MAX_MS)return null;
  return {actor,org,rfq,supplier,email,secret,expiry};
}

export function purchasingPilotIdentity(
  expectedActor:string,
  identity:{id:string;is_anonymous?:boolean}|null,
  membership:{role?:string;business_role?:string|null;status?:string}|null,
  authority:unknown,
):boolean{
  if(!identity||identity.id!==expectedActor||identity.is_anonymous!==false||
    membership?.role!=="member"||membership.business_role!=="purchasing"||membership.status!=="active"||
    !authority||typeof authority!=="object")return false;
  const a=authority as Record<string,unknown>;
  return a.user_id===expectedActor&&a.is_platform_owner===false&&a.is_platform_staff===false&&
    Array.isArray(a.roles)&&a.roles.length===0&&Array.isArray(a.permissions)&&a.permissions.length===0;
}
