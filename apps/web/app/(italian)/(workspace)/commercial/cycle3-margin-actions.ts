"use server";

import { canWriteOffice } from "@/lib/office-profiles";
import { officeWriteDenied } from "@/lib/office-profile-guard";
import { createClient } from "@/lib/supabase/server";
import { getWorkspaceContext } from "@/lib/workspace-context";
import { readLinkedMaterialComparison } from "@/lib/comm-cycle3-comparison-reader";
import { CUSTOMER_RFQ_UUID, customerRfqToDistinta } from "@/lib/comm-cycle3-distinta";
import { guidedTubeMassKgM } from "@/lib/buyer-tube-guidance";
import { isMarginSource, matchMarginRows, sellRateWithMarkup } from "@/lib/comm-cycle3-margin";

type SuggestedRate = { line_id:string; rate:string; unit:"EUR/t"; weight:string };
export type MarginPreview = { message:string; rates?:SuggestedRate[]; offerId?:string; editVersion?:number };
const denied = (message = "Proposta non disponibile: verifica richiesta, offerta e autorizzazioni.") => ({message});

export async function previewCustomerMarkup(_previous: MarginPreview, form: FormData): Promise<MarginPreview> {
  const rfqId = form.get("rfq_id"), campaignId = form.get("campaign_id"), offerId = form.get("offer_id");
  const selection = form.get("source_offer");
  const key = typeof selection === "string" ? /^([a-f0-9-]{36}):([1-9]\d{0,7})$/i.exec(selection) : null;
  if (typeof rfqId !== "string" || typeof campaignId !== "string" || typeof offerId !== "string" ||
      ![rfqId,campaignId,offerId].every(v=>CUSTOMER_RFQ_UUID.test(v)) || !key || !CUSTOMER_RFQ_UUID.test(key[1])) return denied();
  const version = form.get("version");
  if (typeof version !== "string" || !/^\d{1,9}$/.test(version)) return denied();
  const context = await getWorkspaceContext();
  if (!canWriteOffice(context.role,context.businessRole,"commercial") || await officeWriteDenied("commercial")) return denied();
  const org=context.organizationId;
  const db=await createClient();
  const { data: link, error:linkError } = await db.from("comm_cycle3_customer_procurement_links")
    .select("campaign_id,buyer_rfq_campaigns!inner(id,source_distinta_id,status,organization_id,owner_user_id)")
    .eq("organization_id",org).eq("customer_rfq_id",rfqId).eq("campaign_id",campaignId).maybeSingle();
  const campaign = Array.isArray(link?.buyer_rfq_campaigns) ? link.buyer_rfq_campaigns[0] : link?.buyer_rfq_campaigns;
  if (linkError || !campaign || campaign.id !== campaignId || campaign.organization_id !== org ||
      campaign.owner_user_id !== context.userId) return denied();
  const [side, request, purchased, drafts, draftRows] = await Promise.all([
    readLinkedMaterialComparison(db,campaign,context),
    db.from("rfq_lines").select("id,requested_quantity,quantity_unit,requested_standard,requested_grade,canonical_product_key")
      .eq("organization_id",org).eq("rfq_id",rfqId).limit(101),
    db.from("buyer_distinta_lines").select("id,description,standard_code,grade_code,finish_code,quantity_mode,quantity,weight_kg_m")
      .eq("distinta_id",campaign.source_distinta_id).limit(101),
    db.from("offers").select("id,status,revision_managed,draft_edit_version").eq("organization_id",org).eq("rfq_id",rfqId)
      .order("revision_no",{ascending:false}).order("created_at",{ascending:false}).limit(1).maybeSingle(),
    db.from("offer_lines").select("id,rfq_line_id,price_value,quantity,quantity_unit,weight_kg_m").eq("organization_id",org).eq("offer_id",offerId).order("created_at",{ascending:true}).order("id",{ascending:true}).limit(101),
  ]);
  if (request.error || purchased.error || drafts.error || draftRows.error || !request.data || !purchased.data || !draftRows.data ||
      drafts.data?.id !== offerId || drafts.data.status !== "draft" || drafts.data.revision_managed !== true ||
      Number(drafts.data.draft_edit_version) !== Number(version)) return denied();
  const quote=side?.status === "ready" ? side.offers.find(o=>o.quoteId===key[1] && o.revisionNo===Number(key[2]) && isMarginSource(o)) : undefined;
  if (!quote) return denied("La revisione fornitore non è più completa e valida. Selezionala di nuovo.");
  const mapped=customerRfqToDistinta(request.data,guidedTubeMassKgM);
  if (!mapped.ok) return denied("Le righe cliente non hanno una base tecnica univoca.");
  const pairs=matchMarginRows(mapped.lines.map(r=>({id:r.id,description:r.description,standard:r.standard,grade:r.grade,
    finish:r.finish,mode:r.quantityMode,quantity:r.quantity,kgM:r.weightKgM})),purchased.data.map(r=>({
    id:r.id,description:r.description,standard:r.standard_code ?? "",grade:r.grade_code ?? "",finish:r.finish_code ?? "",
    mode:r.quantity_mode,quantity:r.quantity,kgM:r.weight_kg_m,
  })));
  if (!pairs || draftRows.data.length !== pairs.length || quote.lines.length !== pairs.length) return denied("La Distinta fornitore e le righe cliente non coincidono senza ambiguità.");
  const byCustomer=new Map(draftRows.data.map(r=>[r.rfq_line_id,r]));
  const original=new Map(request.data.map(r=>[r.id,r]));
  const quoteLines=new Map(quote.lines.map(r=>[r.id,r]));
  const rates:SuggestedRate[]=[];
  for(const pair of pairs) {
    const line=byCustomer.get(pair.customerId), source=original.get(pair.customerId), offered=quoteLines.get(pair.purchaseId);
    if (!line || !source || !offered || line.price_value !== null || !line.quantity || !line.quantity_unit ||
        Number(line.quantity) !== Number(source.requested_quantity) || line.quantity_unit !== source.quantity_unit ||
        (line.weight_kg_m !== null && Number(line.weight_kg_m) !== Number(pair.weight.replace(",","."))) || offered.coverage !== "full") return denied("Le righe cliente sono cambiate o hanno già prezzi: nessun valore è stato sovrascritto.");
    const rate=sellRateWithMarkup(offered.normalizedEurT,form.get("markup_mode"),form.get("markup_value"));
    if (!rate) return denied("Inserisci un ricarico positivo e verificabile per tutte le righe.");
    rates.push({line_id:line.id,rate,unit:"EUR/t",weight:pair.weight});
  }
  const byLine=new Map(rates.map(rate=>[rate.line_id,rate]));
  return {offerId,editVersion:Number(version),rates:draftRows.data.map(line=>byLine.get(line.id)!),message:"Anteprima pronta. Verifica e applica i soli prezzi di vendita; poi salva la bozza."};
}
