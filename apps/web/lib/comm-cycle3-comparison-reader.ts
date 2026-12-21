import "server-only";
import { createClient } from "@/lib/supabase/server";
import { loadCommercialOfferView } from "@/lib/commercial-offer-view-loader";
import type { MaterialComparisonInput } from "@/lib/commercial-offer-decision";

type Campaign = {
  id: string;
  source_distinta_id: string;
  status: string;
  owner_user_id: string;
  organization_id: string;
};
type Actor = { userId: string; organizationId: string };

/** Call only after the selected link was read under the current RLS context. */
export async function readLinkedMaterialComparison(db: Awaited<ReturnType<typeof createClient>>, campaign: Campaign, actor: Actor) {
  if (campaign.organization_id !== actor.organizationId || campaign.owner_user_id !== actor.userId) return null;
  const { data: auth } = await db.auth.getUser();
  if (auth.user?.id !== actor.userId) return null;
  const [snapshot, lines, suppliers, comparison] = await Promise.all([
    db.from("buyer_distintas").select("id,line_count").eq("id", campaign.source_distinta_id)
      .eq("organization_id", actor.organizationId).maybeSingle(),
    db.from("buyer_distinta_lines").select("id").eq("distinta_id", campaign.source_distinta_id).limit(501),
    db.from("buyer_rfq_suppliers").select("id,status").eq("rfq_id", campaign.id),
    db.rpc("rfqh5_quote_comparison", { p_rfq_id:campaign.id }),
  ]);
  if (snapshot.error || lines.error || suppliers.error || comparison.error || !snapshot.data || !lines.data || !suppliers.data
      || Number(snapshot.data.line_count) !== lines.data.length
      || !comparison.data || typeof comparison.data !== "object" || Array.isArray(comparison.data)) return null;

  const view = await loadCommercialOfferView({
    scope:{ rfqId:campaign.id, snapshotId:campaign.source_distinta_id, campaignStatus:campaign.status,
      sourceLineIds:lines.data.map(line=>line.id), suppliers:suppliers.data },
    authUserId:auth.user.id, viewerUserId:actor.userId, viewerOrganizationId:actor.organizationId,
    campaignOwnerUserId:campaign.owner_user_id, campaignOrganizationId:campaign.organization_id,
    sourceAvailable:true, comparison:comparison.data as MaterialComparisonInput, materialLines:[],
    requestedService:undefined, servicePreview:false, now:new Date(),
  }, async () => ({ archived:false, requests:[], detail:null }));
  return view.decision?.material ?? null;
}
