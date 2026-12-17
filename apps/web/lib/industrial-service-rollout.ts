/** Explicit environments only; actual authorization lives in PostgreSQL admissions. */
export function servicePreviewEnabled(env:Readonly<Record<string,string|undefined>>):boolean{
 const local=env.INDUSTRIAL_SERVICE_LOCAL_PREVIEW==="1"&&env.VERCEL!=="1"&&!env.VERCEL_ENV
   &&env.NEXT_PUBLIC_SUPABASE_URL==="http://127.0.0.1:54321"
   &&env.NEXT_PUBLIC_SITE_URL==="http://127.0.0.1:3000";
 const staging=env.INDUSTRIAL_SERVICE_STAGING_PREVIEW==="1"&&env.VERCEL==="1"&&env.VERCEL_ENV==="preview"
   &&env.NEXT_PUBLIC_SUPABASE_URL==="https://lwrrrphakpbjhbzljqhn.supabase.co";
 return local||staging;
}
