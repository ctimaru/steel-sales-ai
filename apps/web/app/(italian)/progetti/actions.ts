"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { registrationAllowedFor } from "@/lib/registration-access";
import {
  PENDING_SIGNUP_EMAIL_COOKIE, PENDING_SIGNUP_NEXT_COOKIE, pendingSignupEmailCookieOptions,
} from "@/lib/auth-email-verification";
import { consumerEmailAllowed, consumerLocale, consumerPath, personalProjectTitle } from "@/lib/b2c1-consumer-policy";
import { consumerContext, requireConsumerPreview } from "@/lib/b2c1-consumer-server";
import { normalizePersonalTube, personalUuid } from "@/lib/b2c1-personal-material";

async function pendingVerification(email: string, path: string) {
  const jar = await cookies();
  jar.set(PENDING_SIGNUP_EMAIL_COOKIE, email, pendingSignupEmailCookieOptions);
  jar.set(PENDING_SIGNUP_NEXT_COOKIE, path, pendingSignupEmailCookieOptions);
}
function credentials(form: FormData) {
  return { email: String(form.get("email") ?? "").trim().toLowerCase(),
    password: String(form.get("password") ?? ""),
    path: consumerPath(consumerLocale(form.get("locale"))) };
}

export async function loginConsumer(form: FormData) {
  requireConsumerPreview();
  const { email, password, path } = credentials(form);
  if (!consumerEmailAllowed(email, process.env) || password.length < 8 || password.length > 256)
    redirect(path + "?error=access");
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error?.code === "email_not_confirmed") {
    await pendingVerification(email, path);
    redirect(path + "?verify=1");
  }
  if (error) redirect(path + "?error=access");
  const jar = await cookies();
  jar.delete(PENDING_SIGNUP_EMAIL_COOKIE);
  jar.delete(PENDING_SIGNUP_NEXT_COOKIE);
  // No invitation claim or default organization selection in personal context.
  redirect(path);
}

export async function signupConsumer(form: FormData) {
  const origin = requireConsumerPreview();
  const { email, password, path } = credentials(form);
  if (!consumerEmailAllowed(email, process.env) || !registrationAllowedFor(email)
      || password.length < 8 || password.length > 256) redirect(path + "?error=access");
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({ email, password,
    options: { emailRedirectTo: origin + "/auth/finish?signup=1&next=" + encodeURIComponent(path) } });
  if (error) redirect(path + "?error=signup");
  await pendingVerification(email, path);
  // Keep the existing verified-email contract even if the provider is misconfigured.
  if (data.session) {
    await supabase.auth.signOut({ scope: "local" });
    redirect(path + "?error=verification");
  }
  redirect(path + "?verify=1");
}

export async function resendConsumerVerification(form: FormData) {
  const origin = requireConsumerPreview();
  const path = consumerPath(consumerLocale(form.get("locale")));
  const jar = await cookies();
  const email = jar.get(PENDING_SIGNUP_EMAIL_COOKIE)?.value ?? "";
  if (jar.get(PENDING_SIGNUP_NEXT_COOKIE)?.value !== path
      || !consumerEmailAllowed(email, process.env) || !registrationAllowedFor(email))
    redirect(path + "?error=access");
  const supabase = await createClient();
  const { error } = await supabase.auth.resend({ type: "signup", email,
    options: { emailRedirectTo: origin + "/auth/finish?signup=1&next=" + encodeURIComponent(path) } });
  if (error) redirect(path + "?verify=1&error=verification");
  await pendingVerification(email, path);
  redirect(path + "?verify=1");
}

export async function createPersonalProject(form: FormData) {
  const path = consumerPath(consumerLocale(form.get("locale")));
  const title = personalProjectTitle(form.get("title"));
  if (!title) redirect(path + "?error=title");
  const context = await consumerContext();
  if (context.state !== "ready" || !("userId" in context)) redirect(path + "?error=access");
  const { error } = await context.supabase.from("b2c1_personal_projects")
    .insert({ owner_user_id: context.userId, title });
  if (error) redirect(path + "?error=storage");
  redirect(path + "?saved=1");
}

export async function logoutConsumer(form:FormData){
 requireConsumerPreview();
 const path=consumerPath(consumerLocale(form.get("locale")));
 const supabase=await createClient();
 const {error}=await supabase.auth.signOut({scope:"local"});
 redirect(path+(error?"?error=access":""));
}
export async function addPersonalTube(form:FormData){
 const path=consumerPath(consumerLocale(form.get("locale")));
 const project=personalUuid(form.get("project")),id=personalUuid(form.get("request"));
 if(!project||!id)redirect(path+"?error=project");
 const destination=path+"?project="+project;
 const tube=normalizePersonalTube({shape:form.get("shape"),method:form.get("method"),side_a_mm:form.get("side_a_mm"),side_b_mm:form.get("side_b_mm"),thickness_mm:form.get("thickness_mm"),length_m:form.get("length_m"),pieces:form.get("pieces")});
 if(!tube)redirect(destination+"&error=material");
 const context=await consumerContext();
 if(context.state!=="ready"||!("userId" in context))redirect(path+"?error=access");
 const owner=await context.supabase.from("b2c1_personal_projects").select("id").eq("id",project).eq("owner_user_id",context.userId).maybeSingle();
 if(owner.error||!owner.data)redirect(path+"?error=project");
 const row={id,project_id:project,owner_user_id:context.userId,...tube};
 const {error}=await context.supabase.from("b2c1_personal_materials").insert(row);
 if(error){
   if(error.code!=="23505")redirect(destination+"&error=storage");
   // Exact same-owner, same-payload replay only; never overwrite existing rows.
   const old=await context.supabase.from("b2c1_personal_materials").select("id,project_id,owner_user_id,shape,method,side_a_mm,side_b_mm,thickness_mm,length_m,pieces").eq("id",id).eq("project_id",project).eq("owner_user_id",context.userId).maybeSingle();
   if(old.error||!old.data||!Object.entries(row).every(([key,value])=>(old.data as Record<string,unknown>)[key]===value))redirect(destination+"&error=storage");
 }
 redirect(destination+"&materialSaved=1");
}
export async function removePersonalTube(form:FormData){
 const path=consumerPath(consumerLocale(form.get("locale")));
 const project=personalUuid(form.get("project")),id=personalUuid(form.get("material"));
 if(!project||!id)redirect(path+"?error=project");
 const destination=path+"?project="+project;
 const context=await consumerContext();
 if(context.state!=="ready"||!("userId" in context))redirect(path+"?error=access");
 const {data,error}=await context.supabase.from("b2c1_personal_materials").delete().eq("id",id).eq("project_id",project).eq("owner_user_id",context.userId).select("id").maybeSingle();
 if(error||!data)redirect(destination+"&error=storage");
 redirect(destination);
}
