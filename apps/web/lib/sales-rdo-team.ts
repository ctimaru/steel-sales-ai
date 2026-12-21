import "server-only";
import { canAdministerCompany } from "@/lib/access-policy";
import { canWriteOffice, officeProfileOf } from "@/lib/office-profiles";
import { salesRdoUuid } from "@/lib/sales-rdo-intake";
import type { createClient } from "@/lib/supabase/server";
import type { WorkspaceContext } from "@/lib/workspace-context";

export type SalesRdoPerson = { id: string; label: string };
export function canManageSalesRdo(ctx: Pick<WorkspaceContext, "role" | "businessRole">) {
  const office = officeProfileOf(ctx.role, ctx.businessRole);
  return (office === "commercial" || office === "direction") && canWriteOffice(ctx.role, ctx.businessRole, "commercial");
}

export async function salesRdoPeople(db: Awaited<ReturnType<typeof createClient>>, ctx: WorkspaceContext): Promise<SalesRdoPerson[]> {
  if (!canManageSalesRdo(ctx)) return [];
  const own = [{ id: ctx.userId, label: "A me" }];
  // The canonical team directory is reserved for organization administrators.
  if (!canAdministerCompany(ctx.role)) return own;
  const { data, error } = await db.rpc("organization_team_members", { p_organization_id: ctx.organizationId });
  if (error || !Array.isArray(data)) return own;
  return [...own, ...data.flatMap(item => {
    if (!salesRdoUuid(item.user_id) || item.user_id === ctx.userId || item.status !== "active" ||
        typeof item.role !== "string" || !canWriteOffice(item.role, item.business_role, "commercial")) return [];
    const office = officeProfileOf(item.role, item.business_role);
    if (office !== "commercial" && office !== "direction") return [];
    const email = typeof item.email === "string" ? item.email.trim() : "";
    return email ? [{ id: item.user_id, label: email }] : [];
  })];
}
