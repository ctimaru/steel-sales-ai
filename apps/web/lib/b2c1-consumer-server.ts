import "server-only";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { consumerAccountState, consumerEmailAllowed, consumerPreviewOrigin } from "@/lib/b2c1-consumer-policy";

export function requireConsumerPreview(): string {
  const origin = consumerPreviewOrigin(process.env);
  if (!origin) notFound();
  return origin;
}

/** Never use user_metadata, a browser-provided owner, a default company, or admin credentials. */
export async function consumerContext() {
  requireConsumerPreview();
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  const user = data.user;
  if (!user) return { state: "anonymous" as const, supabase };
  if (error || !user.email_confirmed_at || user.is_anonymous === true
      || !consumerEmailAllowed(user.email, process.env)) {
    return { state: "denied" as const, supabase };
  }
  const [life, legal] = await Promise.all([
    supabase.rpc("lr5_account_lifecycle_state"),
    supabase.rpc("lr5_current_legal_acceptance_state"),
  ]);
  if (life.error || legal.error) return { state: "unavailable" as const, supabase };
  const state = consumerAccountState(life.data, legal.data);
  if (state !== "ready") return { state, supabase };
  const admission = await supabase.from("b2c1_preview_admissions")
    .select("user_id").eq("user_id", user.id).maybeSingle();
  if (admission.error) return { state: "storage_unavailable" as const, supabase };
  if (!admission.data) return { state: "admission" as const, supabase };
  return { state: "ready" as const, supabase, userId: user.id };
}
