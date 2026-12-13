/** A4.5 staged commercial review, not delivery authorization.
 * Read server environment only. The DB checks actual session/tenant/PRO,
 * admitted RFQ, exact revision and synthetic recipient. No browser secret.
 */
type Env=Readonly<Record<string,string|undefined>>;
const HEX=/^[0-9a-f]{64}$/;
export function isProtectedReviewMode(env:Env=process.env):boolean{
  // Fail closed on all preview deployments of this candidate, even if the
  // review flag/credentials are missing or an incorrect database is selected.
  return env.VERCEL_ENV==="preview" ||
    (env.CI==="true"&&env.SUPER_AI1_E1B2_STAGING_REVIEW==="1");
}
export function trustedReviewEnabled(env:Env=process.env):boolean{
  if(env.SUPER_AI1_E1B2_STAGING_REVIEW!=="1" ||
     !HEX.test(env.SUPER_AI1_E1B2_REVIEW_SECRET??"") ||
     !HEX.test(env.RFQ_INVITE_SECRET??"") ||
     env.SUPER_AI1_E1B2_REVIEW_SECRET===env.RFQ_INVITE_SECRET ||
     env.RESEND_API_KEY || env.SUPABASE_SERVICE_ROLE_KEY ||
     env.SUPABASE_SECRET_KEY || env.SUPER_AI1_GENERATIVE_PILOT==="1" ||
     env.SUPER_AI1_PRIVATE_PDF_ENABLED==="1" ||
     env.NEXT_PUBLIC_SUPER_AI1_PRIVATE_PDF_ENABLED==="1")return false;
  const local=env.CI==="true"&&!env.VERCEL_ENV&&!env.VERCEL&&
    env.NEXT_PUBLIC_SUPABASE_URL==="http://127.0.0.1:54321"&&
    env.NEXT_PUBLIC_SITE_URL==="http://127.0.0.1:3000";
  const hosts=[env.VERCEL_URL,env.VERCEL_BRANCH_URL].filter((v):v is string=>
    typeof v==="string"&&/^[a-z0-9-]+\.vercel\.app$/.test(v));
  const preview=env.VERCEL_ENV==="preview"&&env.CI!=="true"&&
    env.NEXT_PUBLIC_SUPABASE_URL==="https://lwrrrphakpbjhbzljqhn.supabase.co"&&
    hosts.some(h=>env.NEXT_PUBLIC_SITE_URL==="https://"+h);
  return local||preview;
}

/** Explicit display-only pilot switch; invalid configuration cannot fall back to send. */
export function commercialPreviewMode(env:Env=process.env):boolean{
  return isProtectedReviewMode(env)&&env.SUPER_AI1_TCI_COMMERCIAL_PREVIEW==="1";
}
