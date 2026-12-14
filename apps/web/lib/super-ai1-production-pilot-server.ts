import { requirePlatformConsoleContext, isPlatformSuperadmin } from "@/lib/platform-admin";
import { createClient } from "@/lib/supabase/server";
import { productionPilotScope, verifiedPilotMember } from "@/lib/super-ai1-production-pilot-grant";

// Called independently by the page and the server action. The env pair
// selects the target, never the granting actor. A real authenticated owner
// must also be an active admin of this exact workspace.
export async function readProductionPilotTarget() {
  const access = await requirePlatformConsoleContext();
  if (!access.is_platform_owner || !(await isPlatformSuperadmin())) return null;
  const scope = productionPilotScope();
  if (!scope) return null;
  const supabase = await createClient();
  const { data: organization, error: organizationError } = await supabase
    .from("organizations")
    .select("id,name,onboarding_status")
    .eq("id", scope.organizationId)
    .maybeSingle();
  if (organizationError || !organization || organization.id !== scope.organizationId ||
      organization.onboarding_status !== "completed" ||
      typeof organization.name !== "string" || !organization.name.trim()) return null;
  const { data: team, error: teamError } = await supabase.rpc("hp8_team_state", {
    p_organization_id: scope.organizationId,
  });
  const member = teamError ? null : verifiedPilotMember(team, scope, access.user_id);
  if (!member) return null;
  return { supabase, scope, organizationName: organization.name, email: member.email };
}
