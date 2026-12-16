import "server-only";

import { createClient } from "@/lib/supabase/server";
import { isNetworkFrontendEnabled } from "@/lib/network-flags";
import { isSupportedNetworkCountry } from "@/lib/network-eu-countries";
import { getNetworkProAccess, getNetworkProScopedDirectory } from "@/lib/network-pro-coverage";
import { getProducerFilteredDirectory } from "@/lib/network-producer-directory";
import { getProducerTechnicalClaims } from "@/lib/network-producer-technical";
import { getNetworkProducerCatalogLinks } from "@/lib/network-producer-catalogs";
import { retrieveIndustrialKnowledge, type KnowledgeReaders, type KnowledgeResult, type ScopeRead } from "./super-ai1-knowledge-retrieval";

// Read-only counterpart of the workspace context: no invitation claim, sign-out,
// service credentials, or cached membership. Reject ambiguous tenant selection.
async function readAuthenticatedScope(requireWriteRole = false): Promise<ScopeRead> {
  try {
    const db = await createClient();
    const { data: auth, error: authError } = await db.auth.getUser();
    if (authError) return { status: "unavailable" };
    if (!auth.user) return { status: "locked" };
    const [life, legal, membership] = await Promise.all([
      db.rpc("lr5_account_lifecycle_state"),
      db.rpc("lr5_current_legal_acceptance_state"),
      db.from("organization_memberships").select("organization_id,is_default,status,role").eq("user_id", auth.user.id).eq("status", "active"),
    ]);
    if (life.error || legal.error || membership.error || !Array.isArray(membership.data)) return { status: "unavailable" };
    if (life.data?.authenticated !== true || legal.data?.authenticated !== true || life.data?.access_suspended === true || legal.data?.accepted === false) return { status: "locked" };
    if (life.data?.access_suspended !== false || legal.data?.accepted !== true) return { status: "unavailable" };
    const active = membership.data.filter(row => row.status === "active");
    const defaults = active.filter(row => row.is_default === true);
    const selected = defaults.length === 1 ? defaults[0] : defaults.length === 0 && active.length === 1 ? active[0] : null;
    if (!selected || typeof selected.organization_id !== "string") return { status: "locked" };
    // D.4 uses the same explicit admin/member commercial-write roles as the
    // workspace, but never normalizes unknown roles to member. Re-read on each guard.
    const writeRole = selected.role === "admin" || selected.role === "member" ? selected.role : undefined;
    if (requireWriteRole && !writeRole) return { status: "locked" };
    const organization = await db.from("organizations").select("id,onboarding_status").eq("id", selected.organization_id).maybeSingle();
    if (organization.error) return { status: "unavailable" };
    if (!organization.data || organization.data.id !== selected.organization_id || organization.data.onboarding_status === "suspended") return { status: "locked" };
    return { status: "ready", scope: { organizationId: selected.organization_id, userId: auth.user.id },
      ...(requireWriteRole && writeRole ? { writeRole } : {}) };
  } catch { return { status: "unavailable" }; }
}

/** Server-only entrypoint, not a server action or route. No external API or paid AI.
 * Country and page are the only lookup controls; organization is derived from session.
 * The commercial UI and scheduled mandates are intentionally not connected yet.
 */
export async function readIndustrialKnowledgeForWorkspace(input: unknown, country: unknown, page: unknown = 1): Promise<KnowledgeResult> {
  if (!isNetworkFrontendEnabled()) return { status: "unavailable", matches: [], sources: [], observations: [], catalogs: [] };
  return retrieveIndustrialKnowledge(input, country, page, createWorkspaceKnowledgeReaders());
}

/** The same canonical authenticated B.2 readers, for trusted server composition.
 * No caller-supplied tenant selection or client-facing action. */
export function createWorkspaceKnowledgeReaders(requireWriteRole = false, mode: "exact" | "exploratory" | "broader" = "exact"): KnowledgeReaders {
  return {
    isCountry: isSupportedNetworkCountry,
    readScope: async () => isNetworkFrontendEnabled() ? readAuthenticatedScope(requireWriteRole) : { status: "unavailable" },
    readAccess: getNetworkProAccess,
    readDirectory: async (organizationId, country, page, request) => {
      if (country === "IT") {
        // Canonical filters are candidate filters, not proof of a joint SKU.
        const filtered = await getProducerFilteredDirectory({ organizationId, q: "", page, filters: { products: [], standards: mode === "broader" ? [] : [request.standard], grades: mode === "broader" || (mode === "exploratory" && /^S(?:235|275|355|420|460)$/.test(request.grade)) ? [] : [request.grade], region: null, documentedOnly: true, includeMentions: false, sort: "documented" } });
        return filtered?.result ?? null; // No silent broadening on unavailable RPC.
      }
      return getNetworkProScopedDirectory({ organizationId, module: "producers", country, page });
    },
    readClaims: getProducerTechnicalClaims,
    readCatalogs: getNetworkProducerCatalogLinks,
  };
}
