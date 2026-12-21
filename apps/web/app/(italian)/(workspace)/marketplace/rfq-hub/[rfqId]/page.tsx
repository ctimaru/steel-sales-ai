import Link from "next/link";
import type {ReactNode} from "react";
import {SuperAi1CampaignWorkspace} from "@/components/super-ai1-campaign-workspace";
import {projectSavedCampaignCoverage} from "@/lib/super-ai1-campaign-producer-search";
import {industrialChatAccessAllowed} from "@/lib/super-ai1-industrial-chat-pilot";
import { CommercialDealCycleActions } from "@/components/commercial-deal-cycle-actions";
import { outcomesFromEvents } from "@/lib/commercial-cycle";
import { Rfqc1ChatWorkspace } from "@/components/rfqc1-chat-workspace";
import { buildRfqc1SupplierTimeline } from "@/lib/rfqc1-timeline";
import { rfqc1PostSend, rfqc1RecipientState, rfqc1ResponseSummary } from "@/lib/rfqc1-recipient-status";
import { notFound } from "next/navigation";

import {
  RfqAwardPanel,
  type Rfqh7AwardSnapshot,
} from "@/components/rfq-award-panel";
import {
  RfqBuyerNegotiationPanel,
  type BuyerNegotiationThread,
} from "@/components/rfq-buyer-negotiation-panel";
import { RfqDispatchPanel } from "@/components/rfq-dispatch-panel";
import { isProtectedReviewMode, commercialPreviewMode } from "@/lib/super-ai1-e1b2-staging-mode";
import {
  RfqMarketplaceBridgePanel,
  type Rfqh8BridgeState,
} from "@/components/rfq-marketplace-bridge-panel";
import {
  RfqQuoteComparison,
  type RfqComparisonData,
} from "@/components/rfq-quote-comparison";
import {
  Rfqh9PurchaseOrderPanel,
  type Rfqh9PoState,
} from "@/components/rfqh9-purchase-order-panel";
import { Rfqh13GovernancePanel } from "@/components/rfqh13-governance-panel";
import { RfqSupplierAddForm } from "@/components/rfq-supplier-add-form";
import { RfqSupplierPicker } from "@/components/rfq-supplier-picker";
import { RequestSteps } from "@/components/request-steps";
import { defaultSupplierMessage } from "@/lib/distinta-defaults";
import { normalizeBuyerDocumentRequirements } from "@/lib/buyer-distinta-documents";
import { getCommercialNetworkContext } from "@/lib/commercial-network-context";
import { networkNameIt } from "@/lib/network-taxonomy-it";
import {
  buildRfqh9SupplierUrl,
  createRfqh9PoSecurity,
} from "@/lib/rfqh9-po";
import type { Rfqh13GovernanceState } from "@/lib/rfqh13-governance";
import { appRoutes } from "@/lib/routes";
import { canWriteOffice } from "@/lib/office-profiles";
import { createClient } from "@/lib/supabase/server";
import { getWorkspaceContext } from "@/lib/workspace-context";
import { assistedDeliveryAvailable } from "@/lib/commercial-negotiation-delivery-server";
import { loadCommercialOfferView } from "@/lib/commercial-offer-view-loader";
import { industrialServicePreviewEnabled, readBuyerServiceWorkspace } from "@/lib/industrial-service-server";

export const dynamic = "force-dynamic";

type Params = Promise<{ rfqId: string }>;

function formatNumber(value: number | string | null, digits: number) {
  if (value === null) return "—";
  const number = Number(value);
  if (!Number.isFinite(number)) return "—";
  return number.toLocaleString("it-IT", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function formatDate(value: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "—";
  return new Intl.DateTimeFormat("it-IT", {
    timeZone: "Europe/Rome",
    dateStyle: "medium",
  }).format(date);
}

export default async function BuyerRfqCampaignPage({ params, searchParams }: {
  params: Params;
  searchParams?: Promise<{ dal?: string | string[]; passo?: string | string[]; lavorazioni?: string | string[] }>;
}) {
  const { rfqId } = await params;
  const query = await searchParams;
  // DISTINTA2B: «?dal=<id>» = the Network company the request started from.
  const fromNetwork = query?.dal;
  // DISTINTA3: «?passo=invia» = step 3 (message and send), its own screen.
  const sendStep = query?.passo === "invia";
  const supabase = await createClient();
  const { data: authData } = await supabase.auth.getUser();

  const { data: campaign } = await supabase
    .from("buyer_rfq_campaigns")
    .select("id,title,status,source_distinta_id,due_at,buyer_message,created_at,owner_user_id,organization_id")
    .eq("id", rfqId)
    .maybeSingle();

  if (!campaign) notFound();

  const { data: origin } = await supabase.from("comm_cycle3_customer_procurement_links")
    .select("customer_rfq_id").eq("organization_id", campaign.organization_id)
    .eq("campaign_id", campaign.id).maybeSingle();
  const customerOrigin = origin ? (
    <Link data-testid="comm-cycle3-customer-origin" href={appRoutes.commercial.rfq(origin.customer_rfq_id)}
      className="inline-flex min-h-11 items-center text-sm font-semibold underline !text-[#175640]">
      Apri la richiesta cliente collegata
    </Link>
  ) : null;

  const [
    { data: distinta, error: distintaError },
    { data: lines, error: linesError },
    { data: suppliers, error: suppliersError },
    { data: dispatches, error: dispatchesError },
    { data: quotes, error: quotesError },
    { data: comparison, error: comparisonError },
    { data: negotiationThreads },
    { data: awardRow },
    { data: marketplaceBridgeState },
    { data: purchaseOrderState },
    { data: governanceState },
    { data: approvalRows },
    { data: rfqEvents },
  ] = await Promise.all([
    supabase
      .from("buyer_distintas")
      .select("id,line_count,total_meters,total_tonnes,target_total_eur,document_requirements")
      .eq("id", campaign.source_distinta_id)
      .maybeSingle(),
    supabase
      .from("buyer_distinta_lines")
      .select("id,line_position,description,standard_code,grade_code,finish_code,quantity_mode,quantity,bar_length_m,weight_kg_m,line_meters,line_tonnes,target_eur_t,target_eur_m,note")
      .eq("distinta_id", campaign.source_distinta_id)
      .order("line_position", { ascending: true }),
    supabase
      .from("buyer_rfq_suppliers")
      .select("id,identity_key,supplier_name,supplier_email_normalized,status,delivery_channel,identity_source,resolution_status,created_at,supplier_network_company_id")
      .eq("rfq_id", campaign.id)
      .order("created_at", { ascending: true }),
    supabase
      .from("buyer_rfq_dispatches")
      .select("id,supplier_id,status,attempt_count,reminder_count,last_reminder_at,sent_at,delivered_at,opened_at,last_error")
      .eq("rfq_id", campaign.id)
      .order("created_at", { ascending: true }),
    supabase
      .from("buyer_rfq_quotes")
      .select("id,supplier_id,revision_no,status,incoterm,payment_terms,validity_until,lead_time_days,delivery_date,moq_tonnes,notes,decline_reason,attachment_bucket,attachment_path,attachment_name,attachment_size_bytes,submitted_at,declined_at")
      .eq("rfq_id", campaign.id)
      .order("revision_no", { ascending: false }),
    supabase.rpc("rfqh5_quote_comparison", {
      p_rfq_id: campaign.id,
    }),
    supabase
      .from("buyer_rfq_negotiation_threads")
      .select("id,supplier_id,status,active_request_type,request_due_at,round_no,reminder_count,last_message_at,updated_at")
      .eq("rfq_id", campaign.id)
      .order("updated_at", { ascending: false }),
    supabase
      .from("buyer_rfq_awards")
      .select("id,award_mode,reason,line_count,supplier_count,total_tonnes,total_eur,target_total_eur,savings_eur,savings_pct,confirmed_at")
      .eq("rfq_id", campaign.id)
      .maybeSingle(),
    supabase.rpc("rfqh8_bridge_state", {
      p_rfq_id: campaign.id,
    }),
    supabase.rpc("rfqh9_po_state", {
      p_rfq_id: campaign.id,
    }),
    supabase.rpc("rfqh13_governance_state", {
      p_rfq_id: campaign.id,
    }),
    supabase
      .from("buyer_procurement_approvals")
      .select("id,action_type,po_draft_id,status,reason,requested_by,requested_at,expires_at,decided_by,decided_at,decision_note,consumed_at,payload_snapshot")
      .eq("rfq_id", campaign.id)
      .order("requested_at", { ascending: false }).limit(50),
    supabase.from("buyer_rfq_events")
      .select("id,supplier_id,event_type,created_at,event_sequence")
      .eq("rfq_id", campaign.id).order("event_sequence", { ascending: true }).limit(300),
  ]);

  const governanceBase =
    governanceState && typeof governanceState === "object" && !Array.isArray(governanceState)
      ? (governanceState as Rfqh13GovernanceState)
      : null;
  const governance = governanceBase
    ? {
        ...governanceBase,
        approvals: (approvalRows ?? governanceBase.approvals) as Rfqh13GovernanceState["approvals"],
      }
    : null;
  // Ufficio acquisti scrive; l'Ufficio commerciale consulta (profili assegnati dalla Direzione).
  // Applicato qui nell'interfaccia: la RLS e le azioni server non cambiano in questa PR.
  const workspace = await getWorkspaceContext();
  const purchasingWrite = canWriteOffice(workspace.role, workspace.businessRole, "purchasing");
  const canExecuteCritical =
    purchasingWrite &&
    (governance?.current_user?.role === "owner" ||
      campaign.owner_user_id === authData.user?.id);

  const assistedDeliveryEnabled=canExecuteCritical&&["launched","collecting"].includes(campaign.status)
    && await assistedDeliveryAvailable(supabase,campaign.id);

  // COMM-CYCLE1: «Chiudi senza aggiudicare» con motivo, e «Riapri» (Ufficio acquisti o Direzione).
  const { data: cycleEvents } = await supabase.from("comm_deal_events")
    .select("deal_kind,deal_id,action,reason,note,created_at")
    .eq("organization_id", campaign.organization_id).eq("deal_kind", "campaign").eq("deal_id", campaign.id)
    .in("action", ["close_lost", "reopen"]).order("created_at", { ascending: false }).limit(5);
  const campaignOutcome = outcomesFromEvents(cycleEvents).get("campaign:" + campaign.id) ?? null;
  const campaignClose = purchasingWrite && (campaign.status === "launched" || campaign.status === "collecting")
    ? { action: "close_lost" as const, recordKind: "campaign" as const, recordId: campaign.id, label: "Chiudi senza aggiudicare" } : null;
  const campaignReopen = purchasingWrite && campaign.status === "closed" && campaignOutcome
    ? { action: "reopen" as const, recordKind: "campaign" as const, recordId: campaign.id, label: "Riapri la RFQ" } : null;

  const supplierRows = suppliers ?? [];
  const isPreparation = campaign.status === "draft" || campaign.status === "ready";
  const lineRows = lines ?? [];
  const quoteRows = quotes ?? [];
  const comparisonData =
    !comparisonError && comparison && typeof comparison === "object" && !Array.isArray(comparison)
      ? (comparison as RfqComparisonData)
      : null;
  const latestQuoteBySupplier = new Map<
    string,
    (typeof quoteRows)[number]
  >();

  for (const quote of quoteRows) {
    if (!latestQuoteBySupplier.has(quote.supplier_id)) {
      latestQuoteBySupplier.set(quote.supplier_id, quote);
    }
  }

  const latestQuotes = Array.from(latestQuoteBySupplier.values());
  const latestQuoteIds = quoteRows.map((quote) => quote.id);
  const quoteLinesResult =
    latestQuoteIds.length > 0
      ? await supabase
          .from("buyer_rfq_quote_lines")
          .select("quote_id,rfq_line_id,line_position,response_status,price_basis,unit_price,normalized_eur_t,normalized_eur_m,offered_quantity,offered_quantity_mode,moq_tonnes,lead_time_days,delivery_date,notes")
          .in("quote_id", latestQuoteIds)
          .order("line_position", { ascending: true })
      : null;
  const quoteLineRows = quoteLinesResult?.data ?? [];

  const attachmentLinks = await Promise.all(
    latestQuotes.map(async (quote) => {
      if (!quote.attachment_path || !quote.attachment_bucket) {
        return [quote.id, null] as const;
      }
      const { data } = await supabase.storage
        .from(quote.attachment_bucket)
        .createSignedUrl(quote.attachment_path, 600, {
          download: quote.attachment_name || "offerta",
        });
      return [quote.id, data?.signedUrl ?? null] as const;
    }),
  );
  const attachmentUrlByQuote = new Map<string, string>();
  for (const [quoteId, signedUrl] of attachmentLinks) {
    if (signedUrl) attachmentUrlByQuote.set(quoteId, signedUrl);
  }

  const negotiationThreadRows = negotiationThreads ?? [];
  const negotiationThreadIds = negotiationThreadRows.map((thread) => thread.id);
  const negotiationMessageResult =
    negotiationThreadIds.length > 0
      ? await supabase
          .from("buyer_rfq_negotiation_messages")
          .select("id,thread_id,supplier_id,sender_role,message_type,round_no,body,request_due_at,notification_status,created_at")
          .in("thread_id", negotiationThreadIds)
          .order("created_at", { ascending: true })
      : null;
  const negotiationMessageRows = negotiationMessageResult?.data ?? [];
  const negotiationMessageIds = negotiationMessageRows.map((message) => message.id);
  const negotiationTargetResult =
    negotiationMessageIds.length > 0
      ? await supabase
          .from("buyer_rfq_negotiation_targets")
          .select("id,message_id,rfq_line_id,target_basis,target_value,normalized_eur_t,normalized_eur_m")
          .in("message_id", negotiationMessageIds)
      : null;
  const negotiationTargetRows = negotiationTargetResult?.data ?? [];

  const buyerNegotiationThreads = negotiationThreadRows.map((thread) => ({
    id: thread.id,
    supplier_id: thread.supplier_id,
    status: thread.status,
    active_request_type: thread.active_request_type,
    request_due_at: thread.request_due_at,
    round_no: Number(thread.round_no),
    reminder_count: Number(thread.reminder_count),
    last_message_at: thread.last_message_at,
    messages: negotiationMessageRows
      .filter((message) => message.thread_id === thread.id)
      .map((message) => ({
        ...message,
        round_no: Number(message.round_no),
        targets: negotiationTargetRows.filter(
          (target) => target.message_id === message.id,
        ),
      })),
  })) as BuyerNegotiationThread[];

  let poState: Rfqh9PoState | null =
    purchaseOrderState &&
    typeof purchaseOrderState === "object" &&
    !Array.isArray(purchaseOrderState)
      ? (purchaseOrderState as Rfqh9PoState)
      : null;

  if (poState?.purchase_orders?.length) {
    poState = {
      ...poState,
      purchase_orders: poState.purchase_orders.map((po) => ({
        ...po,
        versions: (po.versions ?? []).map((version) => {
          let supplierUrl: string | null = null;
          try {
            const security = createRfqh9PoSecurity({
              poDraftId: po.id,
              versionNo: Number(version.version_no),
            });
            supplierUrl = buildRfqh9SupplierUrl(security.token);
          } catch {
            supplierUrl = null;
          }
          return { ...version, supplier_url: supplierUrl };
        }),
      })),
    };
  }

  let awardSnapshot: Rfqh7AwardSnapshot | null = null;
  if (awardRow) {
    const [{ data: awardAllocations }, { data: poDrafts }] = await Promise.all([
      supabase
        .from("buyer_rfq_award_allocations")
        .select("id,rfq_line_id,supplier_id,line_position,description,awarded_tonnes,awarded_meters,unit_eur_t,unit_eur_m,line_total_eur,savings_eur")
        .eq("award_id", awardRow.id)
        .order("line_position", { ascending: true }),
      supabase
        .from("buyer_purchase_order_drafts")
        .select("id,supplier_id,status,po_draft_ref,supplier_name_snapshot,supplier_email_snapshot,quote_revision_no,incoterm,payment_terms,total_tonnes,total_eur,commercial_order_id")
        .eq("award_id", awardRow.id)
        .order("po_draft_ref", { ascending: true }),
    ]);

    const poIds = (poDrafts ?? []).map((po) => po.id);
    const poLineResult =
      poIds.length > 0
        ? await supabase
            .from("buyer_purchase_order_lines")
            .select("id,po_draft_id,line_position,description,awarded_tonnes,awarded_meters,unit_eur_t,unit_eur_m,line_total_eur")
            .in("po_draft_id", poIds)
            .order("line_position", { ascending: true })
        : null;
    const poLineRows = poLineResult?.data ?? [];

    awardSnapshot = {
      ...awardRow,
      award_mode: awardRow.award_mode as "full" | "split",
      allocations: awardAllocations ?? [],
      poDrafts: (poDrafts ?? []).map((po) => ({
        ...po,
        lines: poLineRows.filter((line) => line.po_draft_id === po.id),
      })),
    } as Rfqh7AwardSnapshot;
  }

  // Buyer-only projection; supplier RPCs remain token-scoped.
  const { data: chatCampaignRows } = await supabase.from("buyer_rfq_campaigns")
    .select("id,title,status,created_at").eq("organization_id", campaign.organization_id)
    .order("created_at", { ascending: false }).limit(40);
  const chatCampaignIds = Array.from(new Set([campaign.id, ...(chatCampaignRows ?? []).map(r => r.id)]));
  const [{ data: allChatRecipients }, { data: allChatQuotes }] = await Promise.all([
    supabase.from("buyer_rfq_suppliers").select("id,rfq_id,status").in("rfq_id", chatCampaignIds),
    supabase.from("buyer_rfq_quotes").select("supplier_id,rfq_id,status,revision_no").in("rfq_id", chatCampaignIds),
  ]);
  const currentResponses = rfqc1ResponseSummary({ suppliers: supplierRows, quotes: quoteRows });
  const poTimeline = (poState?.purchase_orders ?? []).flatMap(po => (po.versions ?? []).map(v => ({
    id: v.id, supplier_id: po.supplier_id, version_no: v.version_no,
    status: v.status, issued_at: v.issued_at, supplier_responded_at: v.response?.responded_at ?? null,
  })));
  const chatSuppliers = supplierRows.map(s => ({
    id: s.id, name: s.supplier_name || s.supplier_email_normalized || "Fornitore",
    email: s.supplier_email_normalized,
    state: rfqc1RecipientState({
      supplier: s, dispatch: (dispatches ?? []).find(d => d.supplier_id === s.id),
      quotes: quoteRows, thread: negotiationThreadRows.find(t => t.supplier_id === s.id),
      dueAt: campaign.due_at,
    }),
    timeline: buildRfqc1SupplierTimeline({
      supplierId: s.id, dispatches: dispatches ?? [],
      messages: negotiationMessageRows, quotes: quoteRows, quoteLines: quoteLineRows,
      events: rfqEvents ?? [], purchaseOrders: poTimeline,
    }),
  }));
  const chatCampaigns = (chatCampaignRows ?? []).map(row => ({
    id: row.id, title: row.title, status: row.status,
    responseLabel: rfqc1ResponseSummary({
      suppliers: (allChatRecipients ?? []).filter(s => s.rfq_id === row.id),
      quotes: (allChatQuotes ?? []).filter(q => q.rfq_id === row.id),
    }).label,
  }));
  if (!chatCampaigns.some(row => row.id === campaign.id))
    chatCampaigns.unshift({ id: campaign.id, title: campaign.title, status: campaign.status, responseLabel: currentResponses.label });
  // DISTINTA2 (founder decision, 18 Nov 2026): while the RFQ is a draft, the
  // owner sees ONE focused screen for step 2 «A chi lo chiedi»: recipients
  // picker, then the explicit send confirmation. The chat, the RFQ list and the
  // later phases appear once the request has been sent.
  if (isPreparation && canExecuteCritical) {
    // The UUID in the link is untrusted: re-check Network access and publication.
    const pinnedNetwork = typeof fromNetwork === "string"
      ? await getCommercialNetworkContext(campaign.organization_id, fromNetwork).catch(() => null)
      : null;
    const pickerSelected = supplierRows.map((supplier, index) => ({
      id: supplier.id,
      name: supplier.supplier_name || supplier.supplier_email_normalized || "Fornitore " + String(index + 1),
      email: supplier.supplier_email_normalized,
      channel: (supplier.delivery_channel === "platform" || supplier.delivery_channel === "both"
        ? supplier.delivery_channel : "email") as "email" | "platform" | "both",
      removable: supplier.status === "draft" && !(dispatches ?? []).some((dispatch) => dispatch.supplier_id === supplier.id),
      networkCompanyId: supplier.supplier_network_company_id ?? null,
    }));
    const step2Href = appRoutes.rfqHub.campaign(campaign.id);
    const step3Href = step2Href + "?passo=invia";
    const currentStep = sendStep && supplierRows.length > 0 ? 2 : 1;
    // The local handoff is never authority: only the same authenticated
    // campaign owner with current purchasing and pilot access gets the chat.
    const continuityBinding=industrialChatAccessAllowed(workspace)&&
      authData.user?.id===workspace.userId&&campaign.owner_user_id===workspace.userId&&
      campaign.organization_id===workspace.organizationId&&typeof campaign.source_distinta_id==="string"
      ? {organizationId:workspace.organizationId,userId:workspace.userId,rfqId:campaign.id,distintaId:campaign.source_distinta_id}:null;
    const sourceAvailable=!distintaError&&!linesError&&distinta?.id===campaign.source_distinta_id&&Number(distinta?.line_count)===lineRows.length;
    const finite=(value:number|string|null|undefined)=>value===null||value===undefined||value===""||!Number.isFinite(Number(value))?null:Number(value);
    const preparationTitle=campaign.title;
    const preparationMessage=defaultSupplierMessage({
      title:campaign.title,
      lineCount:lineRows.length,
      totalTonnes:distinta?.total_tonnes==null?null:Number(distinta.total_tonnes),
      documents:normalizeBuyerDocumentRequirements(distinta?.document_requirements),
    });
    const preparationDraftMessage=sourceAvailable&&lineRows.length>0?(campaign.buyer_message?.trim()?campaign.buyer_message:preparationMessage):null;
    function wrapPreparation(content:ReactNode){
      if(!continuityBinding)return content;
      return <SuperAi1CampaignWorkspace key={continuityBinding.rfqId} binding={continuityBinding}
        producerLines={currentStep===1&&sourceAvailable?projectSavedCampaignCoverage(lineRows):null}
        step2Href={step2Href} step3Href={step3Href} document={{
          title:preparationTitle,
          draftMessage:preparationDraftMessage,
          materials:sourceAvailable?lineRows.map(line=>({id:line.id,description:line.line_position+". "+line.description,
            detail:[line.standard_code,line.grade_code,line.finish_code,formatNumber(line.quantity,line.quantity_mode==="bars"?0:3)+" "+(line.quantity_mode==="bars"?"barre":line.quantity_mode==="tonnes"?"t":"m"),line.quantity_mode==="bars"&&line.bar_length_m!=null?formatNumber(line.bar_length_m,3)+" m/barra":null].filter(Boolean).join(" · ")})):null,
          recipients:suppliersError?null:pickerSelected.map(supplier=>({id:supplier.id,name:supplier.name,email:supplier.email}))
        }} summary={{
          phase:currentStep===2?"review":"suppliers",
          lineCount:sourceAvailable?lineRows.length:null,
          totalMeters:sourceAvailable?finite(distinta?.total_meters):null,
          totalTonnes:sourceAvailable?finite(distinta?.total_tonnes):null,
          selectedNames:suppliersError?null:supplierRows.map((supplier,index)=>supplier.supplier_name||"Fornitore "+(index+1))
        }}>{content}</SuperAi1CampaignWorkspace>;
    }
    const stepsHeader = (
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate text-xl font-bold tracking-[-0.02em] text-[#0f2e23]">{campaign.title}</h1>
          {customerOrigin}
          <div data-testid="super-ai1-legacy-request-steps"><RequestSteps current={currentStep} /></div>
        </div>
        <Link href={appRoutes.rfqHub.home}
          className="inline-flex min-h-9 items-center rounded-full border border-[#7a9585] bg-white px-3 text-sm font-semibold !text-[#175640] hover:border-[#175640] hover:bg-[#f2f8f4]">
          Le tue richieste
        </Link>
      </header>
    );
    const distintaLine = (
      <details className="group rounded-xl border border-[#bfd0c5] bg-white shadow-[0_1px_3px_rgba(15,46,35,0.08)]">
        <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-3 py-2 text-[13px]">
          <span><span className="font-bold text-[#143f30]">La tua distinta</span>
            <span className="text-[#3f564a]"> · {lineRows.length} {lineRows.length === 1 ? "articolo" : "articoli"} · {formatNumber(distinta?.total_tonnes ?? null, 3)} t · privata</span></span>
          <span className="font-semibold text-[#175640] group-open:hidden">Vedi articoli</span>
          <span className="hidden font-semibold text-[#175640] group-open:inline">Chiudi</span>
        </summary>
        <ul className="divide-y divide-[#d3e0d7] border-t border-[#d3e0d7]">
          {lineRows.map((line) => (
            <li key={line.id} className="flex flex-wrap items-baseline justify-between gap-2 px-3 py-2 text-xs">
              <span className="min-w-0 font-semibold text-[#173f35]">{line.line_position}. {line.description}</span>
              <span className="text-[#3f564a]">
                {[line.standard_code, line.grade_code, formatNumber(line.quantity, line.quantity_mode === "tonnes" ? 3 : line.quantity_mode === "bars" ? 0 : 2) + " " +
                  (line.quantity_mode === "bars" ? "barre" : line.quantity_mode === "tonnes" ? "t" : "m")].filter(Boolean).join(" · ")}
              </span>
            </li>
          ))}
        </ul>
      </details>
    );
    const approvals = (
      <details className="min-w-0 rounded-xl border border-[#bfd0c5] bg-white">
        <summary className="min-h-10 cursor-pointer px-3 py-2.5 text-xs font-semibold text-[#173f35]">
          Autorizzazioni e approvazioni aziendali
        </summary>
        <div className="border-t border-[#d3e0d7] p-3">
          <Rfqh13GovernancePanel rfqId={campaign.id} currentUserId={authData.user?.id ?? null} state={governance} />
        </div>
      </details>
    );

    // Step 3: same layout as step 2 (DISTINTA3B) — message and deadline on the left,
    // «Fornitori scelti» (with «Modifica» back to step 2) and the send action on the right.
    if (currentStep === 2) {
      return wrapPreparation(
        <div data-testid="rfq-step3" data-distinta-steps className="min-w-0 space-y-4 pb-8">
          {stepsHeader}
          {distintaLine}
          <div id="rfq-review-send" className="scroll-mt-24">
            <RfqDispatchPanel protectedTrustedReview={isProtectedReviewMode()} commercialPreviewOnly={commercialPreviewMode()}
              layout="side"
              editRecipientsHref={step2Href}
              postSendHref={step2Href + "#rfq-post-send"}
              defaultMessage={preparationMessage}
              rfqId={campaign.id}
              campaignStatus={campaign.status}
              dueAt={campaign.due_at}
              buyerMessage={campaign.buyer_message}
              canExecute={canExecuteCritical}
              suppliers={supplierRows.map((supplier) => ({
                id: supplier.id,
                status: supplier.status,
                hasEmail: Boolean(supplier.supplier_email_normalized),
                name: supplier.supplier_name,
                email: supplier.supplier_email_normalized,
                deliveryChannel: supplier.delivery_channel,
              }))}
            />
          </div>
          <div className="border-t border-[#d3e0d7] pt-3">{approvals}</div>
        </div>
      );
    }

    return wrapPreparation(
      <div data-testid="rfq-step2" data-distinta-steps className="min-w-0 space-y-4 pb-8">
        {stepsHeader}
        {distintaLine}

        <RfqSupplierPicker rfqId={campaign.id} selected={pickerSelected} canEdit={canExecuteCritical}
          pinned={pinnedNetwork ? { id: pinnedNetwork.id, name: pinnedNetwork.name, country: pinnedNetwork.country,
            // Network profile names are stored in English: show the Italian taxonomy labels.
            role: pinnedNetwork.role ? networkNameIt(pinnedNetwork.role) : null,
            products: pinnedNetwork.products.map((product) => networkNameIt(product)) } : null}
          continueHref={step3Href} />

        {/* Stacked, full width: a closed <details> beside a chip overflowed small screens. */}
        <div className="space-y-2 border-t border-[#d3e0d7] pt-3">
          {/* DISTINTA2D (founder decision, 18 Nov 2026): Marketplace publishing is shown, locked. */}
          <div data-testid="rfq-step2-marketplace-locked" aria-disabled="true"
            className="inline-flex min-h-10 max-w-full items-center gap-2 rounded-xl border border-dashed border-[#cfd8d3] bg-[#f7f9f8] px-3 py-2 text-xs text-[#3f564a]">
            <span aria-hidden="true">🔒</span>
            <span><span className="font-semibold">Pubblica nel Marketplace</span> · Presto disponibile</span>
          </div>
          {approvals}
        </div>
      </div>
    );
  }

  // C.4.C: one authorized decision view, shared by chat summary and full comparison.
  // Never query service RPCs outside the existing preview guard or select an implicit request.
  const offerDecisionView = await loadCommercialOfferView({
    scope: {
      rfqId: campaign.id,
      snapshotId: campaign.source_distinta_id ?? "",
      campaignStatus: campaign.status,
      sourceLineIds: lineRows.map(line => line.id),
      suppliers: supplierRows.map(supplier => ({ id: supplier.id, status: supplier.status })),
    },
    authUserId: authData.user?.id ?? null,
    viewerUserId: workspace.userId,
    viewerOrganizationId: workspace.organizationId,
    campaignOwnerUserId: campaign.owner_user_id ?? "",
    campaignOrganizationId: campaign.organization_id ?? "",
    sourceAvailable: !distintaError && !linesError && !suppliersError &&
      distinta?.id === campaign.source_distinta_id && Number(distinta?.line_count) === lineRows.length,
    comparison: comparisonData,
    materialLines: lineRows.map(line => ({
      id: line.id,
      title: line.line_position + ". " + line.description,
      detail: [line.standard_code, line.grade_code, line.finish_code,
        formatNumber(line.quantity, 2) + " " + (line.quantity_mode === "bars" ? "barre" : line.quantity_mode === "meters" ? "m" : "t")].filter(Boolean).join(" · "),
    })),
    materialBasisLines: lineRows.map(line=>({id:line.id,lineTonnes:line.line_tonnes,weightKgM:line.weight_kg_m})),
    requestedService: query?.lavorazioni,
    servicePreview: industrialServicePreviewEnabled(),
    now: new Date(),
  }, (snapshotId, requestId) => readBuyerServiceWorkspace(workspace, snapshotId, requestId));

  const receipt = !isPreparation && !suppliersError && !dispatchesError && !quotesError &&
    suppliers && dispatches && quotes
    ? rfqc1PostSend({ suppliers: supplierRows, dispatches, quotes: quoteRows,
      campaignStatus: campaign.status, dueAt: campaign.due_at })
    : null;
  const postSendCopy = {
    compare: "Hai offerte da valutare. Apri il confronto prima di decidere come proseguire.",
    closed: "Questa richiesta è conclusa. Puoi consultare lo storico.",
    review: "Almeno un invio non è riuscito. Controlla gli invii prima di riprovare.",
    queued: "Ci sono invii ancora in coda. Controlla di nuovo prima di riprovare.",
    expired: "Il termine per ricevere le offerte è passato. Consulta le risposte nella richiesta.",
    waiting: "In attesa di risposte. Le offerte compariranno qui quando i fornitori risponderanno.",
    declined: "I fornitori hanno declinato. Non ci sono offerte da confrontare.",
    unverified: "Nessun invio confermato. Controlla lo stato prima di riprovare.",
  } as const;

  return (
    <div className="min-w-0 space-y-4 pb-8">
      {customerOrigin}
      {!isPreparation ? (
        <section id="rfq-post-send" aria-labelledby="rfq-post-send-title"
          className="scroll-mt-24 rounded-2xl border border-[#bfd0c5] bg-[#f5faf7] p-4">
          <h2 id="rfq-post-send-title" className="text-sm font-bold text-[#173f35]">Stato della richiesta</h2>
          {receipt ? (
            <>
              <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-[#29483d]">
                <div className="flex items-baseline gap-1"><dt>Invii confermati</dt><dd className="font-bold">{receipt.sent}</dd></div>
                {receipt.queued > 0 && <div className="flex items-baseline gap-1"><dt>In coda</dt><dd className="font-bold">{receipt.queued}</dd></div>}
                {receipt.failed > 0 && <div className="flex items-baseline gap-1"><dt>Problemi di invio</dt><dd className="font-bold">{receipt.failed}</dd></div>}
                {receipt.unverified > 0 && <div className="flex items-baseline gap-1"><dt>Invii non verificati</dt><dd className="font-bold">{receipt.unverified}</dd></div>}
                <div className="flex items-baseline gap-1"><dt>Offerte ricevute</dt><dd className="font-bold">{receipt.offered}</dd></div>
                {receipt.declined > 0 && <div className="flex items-baseline gap-1"><dt>Rifiuti</dt><dd className="font-bold">{receipt.declined}</dd></div>}
              </dl>
              <p className="mt-2 text-sm text-[#29483d]">{postSendCopy[receipt.primary]}</p>
              <div className="flex flex-wrap gap-x-4">
                {receipt.offered > 0 && <a href="#confronto-offerte" className="inline-flex min-h-11 items-center text-sm font-semibold text-[#175640] underline">Confronta le offerte</a>}
                {receipt.failed > 0 && <a href="#rfqc1-advanced" className="inline-flex min-h-11 items-center text-sm font-semibold text-[#175640] underline">Controlla gli invii</a>}
              </div>
            </>
          ) : <p className="mt-2 text-sm text-[#29483d]">Stato non disponibile. Ricarica la pagina prima di riprovare l’invio.</p>}
        </section>
      ) : null}
      <Rfqc1ChatWorkspace
        rfqId={campaign.id} title={campaign.title} status={campaign.status}
        dueAt={campaign.due_at} buyerMessage={campaign.buyer_message}
        campaigns={chatCampaigns} suppliers={chatSuppliers}
        lines={lineRows.map(line => ({
          id: line.id, position: line.line_position, description: line.description,
          standard: line.standard_code, grade: line.grade_code,
          quantity: line.quantity, quantityMode: line.quantity_mode,
          weightKgM: line.weight_kg_m,
        }))}
        responseLabel={currentResponses.label} offerDecisionView={offerDecisionView}
        canExecute={canExecuteCritical}
        canStartRequest={purchasingWrite}
        readOnlyByProfile={!purchasingWrite}
        assistedDeliveryEnabled={assistedDeliveryEnabled}
      />
      <div id="confronto-offerte" className="scroll-mt-24"><RfqQuoteComparison decisionView={offerDecisionView} /></div>
      <details id="rfqc1-advanced" open={isPreparation || Boolean(receipt?.failed) || Boolean(awardSnapshot) || Boolean(poState?.purchase_orders?.length)} className="rounded-2xl border border-[#cddbd6] bg-white">
        <summary className="cursor-pointer px-4 py-4 text-sm font-bold text-[#214f3d]">
          Gestione RFQ · Invio, governance, offerte complete, aggiudicazione e ordini
        </summary>
        <div className="space-y-5 border-t border-[#e2eae5] p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={appRoutes.rfqHub.home}
          className="text-sm font-semibold text-[#52615b] hover:text-[#173f35]"
        >
          ← RFQ Hub
        </Link>
        <span className="rounded-full bg-[#edf5f2] px-3 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-[#173f35]">
          {campaign.status}
        </span>
      </div>

      {campaignClose || campaignReopen || (campaign.status === "closed" && campaignOutcome) ? (
        <section aria-label="Esito della RFQ" data-testid="campaign-cycle" className="rounded-2xl border border-[#e7d9c7] bg-white p-3 sm:p-4">
          <CommercialDealCycleActions primary={null} secondary={[]} canClose={campaignClose} reopen={campaignReopen}
            outcome={campaign.status === "closed" ? campaignOutcome : null} subject="La RFQ" />
        </section>
      ) : null}

      <header className="rounded-3xl border border-[#dce2df] bg-white p-6 sm:p-7">
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#1a5144]">
          {isPreparation ? "RFQ privata · preparazione" : "RFQ multi-fornitore"}
        </p>
        <h2 className="mt-2 text-xl font-semibold tracking-[-0.03em] text-[#1d2824]">
          Dettagli operativi · {campaign.title}
        </h2>
        <div className="mt-5 grid gap-2 sm:grid-cols-3">
          <div className="rounded-xl bg-[#f7f9f8] p-3">
            <p className="text-xs text-[#718078]">Righe</p>
            <p className="mt-1 text-xl font-semibold text-[#1d2824]">{distinta?.line_count ?? lineRows.length}</p>
          </div>
          <div className="rounded-xl bg-[#f7f9f8] p-3">
            <p className="text-xs text-[#718078]">Tonnellate</p>
            <p className="mt-1 text-xl font-semibold text-[#1d2824]">{formatNumber(distinta?.total_tonnes ?? null, 3)}</p>
          </div>
          <div className="rounded-xl bg-[#edf5f2] p-3">
            <p className="text-xs text-[#527268]">Fornitori</p>
            <p className="mt-1 text-xl font-semibold text-[#173f35]">{supplierRows.length}</p>
          </div>
        </div>
      </header>

      {isPreparation ? (
        <nav aria-label="Percorso rapido RFQ" className="rounded-2xl border border-[#c6dcd0] bg-[#f3faf6] px-4 py-3">
          <p className="text-sm font-bold text-[#123d34]">La distinta è pronta. Ora scegli come richiedere le offerte.</p>
          <p className="mt-1 text-xs leading-5 text-[#47675c]">La RFQ è ancora privata: non è stata inviata a nessuno e non è pubblicata nel Marketplace.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <a href="#rfq-select-suppliers" className="inline-flex min-h-11 items-center rounded-xl bg-[#174b3d] px-3 text-xs font-bold text-white hover:bg-[#12382f]">
              1 · Scegli i fornitori
            </a>
            <a href="#rfq-review-send" className="inline-flex min-h-11 items-center rounded-xl border border-[#a6c7b7] bg-white px-3 text-xs font-bold text-[#174b3d] hover:bg-[#e7f4eb]">
              2 · Verifica e invia
            </a>
            <a href="#rfq-marketplace-choice" className="inline-flex min-h-11 items-center px-2 text-xs font-semibold text-[#174b3d] underline underline-offset-2">
              Oppure usa il Marketplace
            </a>
          </div>
        </nav>
      ) : null}

      {isPreparation && canExecuteCritical ? (
        <div id="rfq-select-suppliers" className="scroll-mt-24">
          <RfqSupplierAddForm rfqId={campaign.id}
            existingIdentityKeys={supplierRows.map(supplier => supplier.identity_key).filter((key): key is string => Boolean(key))}
            existingEmails={supplierRows.map(supplier => supplier.supplier_email_normalized).filter((email): email is string => Boolean(email))}
            currentCount={supplierRows.length} />
        </div>
      ) : null}

      {(supplierRows.length > 0 || !isPreparation) ? (
        <section aria-label="Destinatari selezionati" className="rounded-2xl border border-[#dce2df] bg-white">
        <div className="border-b border-[#e7ece9] px-5 py-4">
          <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#1a5144]">
            Fornitori target
          </p>
        </div>
        {supplierRows.length === 0 ? (
          <p className="px-5 py-6 text-sm text-[#66736e]">
            Aggiungi almeno un fornitore per preparare l&apos;invio.
          </p>
        ) : (
          <div className="divide-y divide-[#edf0ee]">
            {supplierRows.map((supplier, index) => (
              <div key={supplier.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                <div>
                  <p className="text-sm font-semibold text-[#1d2824]">
                    {supplier.supplier_name || "Fornitore " + String(index + 1)}
                  </p>
                  <p className="mt-0.5 text-xs text-[#66736e]">
                    {supplier.supplier_email_normalized || "Canale piattaforma"}
                  </p>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    <span className="rounded-full bg-[#edf5f2] px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.08em] text-[#1a5144]">
                      {supplier.identity_source.replaceAll("_", " ")}
                    </span>
                    <span className="rounded-full bg-[#f7f9f8] px-2 py-0.5 text-[9px] font-semibold text-[#66736e]">
                      {supplier.delivery_channel === "both"
                        ? "Email + piattaforma"
                        : supplier.delivery_channel === "platform"
                          ? "Piattaforma"
                          : "Email"}
                    </span>
                  </div>
                </div>
                <div className="text-right">
                  <span className="rounded-full bg-[#f2f4f3] px-2.5 py-1 text-[10px] font-bold uppercase text-[#52615b]">
                    {supplier.status}
                  </span>
                  {Number(dispatches?.find((dispatch) => dispatch.supplier_id === supplier.id)?.reminder_count ?? 0) > 0 ? (
                    <p className="mt-2 text-[10px] font-semibold text-[#66736e]">
                      Promemoria inviati: {dispatches?.find((dispatch) => dispatch.supplier_id === supplier.id)?.reminder_count}/2
                    </p>
                  ) : null}
                  {dispatches?.find((dispatch) => dispatch.supplier_id === supplier.id)?.last_error ? (
                    <p className="mt-2 max-w-72 text-[10px] leading-4 text-[#9a4f45]">
                      {dispatches.find((dispatch) => dispatch.supplier_id === supplier.id)?.last_error}
                    </p>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
      ) : null}

      <div id="rfq-review-send" className="scroll-mt-24">
      <RfqDispatchPanel protectedTrustedReview={isProtectedReviewMode()} commercialPreviewOnly={commercialPreviewMode()}
        rfqId={campaign.id}
        campaignStatus={campaign.status}
        dueAt={campaign.due_at}
        buyerMessage={campaign.buyer_message}
        canExecute={canExecuteCritical}
        suppliers={supplierRows.map((supplier) => ({
          id: supplier.id,
          status: supplier.status,
          hasEmail: Boolean(supplier.supplier_email_normalized),
          name: supplier.supplier_name,
          email: supplier.supplier_email_normalized,
          deliveryChannel: supplier.delivery_channel,
        }))}
      />
      </div>

      {isPreparation ? (
        <details id="rfq-marketplace-choice" className="rounded-2xl border border-[#cddbd6] bg-white" >
          <summary className="min-h-14 cursor-pointer px-4 py-4 text-sm font-bold text-[#173f35] sm:px-5">
            Alternativa · Pubblica la RFQ nel Marketplace (facoltativo)
          </summary>
          <p className="border-t border-[#e1eae5] px-4 pt-3 text-xs leading-5 text-[#52615b] sm:px-5">
            Modalità diversa dall&apos;invio privato: configura la richiesta e conferma esplicitamente la pubblicazione.
            Non viene pubblicata aprendo questa sezione.
          </p>
          <div className="p-3 sm:p-4">
      <RfqMarketplaceBridgePanel
        rfqId={campaign.id}
        campaignStatus={campaign.status}
        canExecute={canExecuteCritical}
        sourceLines={lineRows.map((line) => ({
          id: line.id,
          line_position: line.line_position,
          description: line.description,
          standard_code: line.standard_code,
          grade_code: line.grade_code,
          finish_code: line.finish_code,
          line_tonnes: line.line_tonnes,
        }))}
        state={
          marketplaceBridgeState &&
          typeof marketplaceBridgeState === "object" &&
          !Array.isArray(marketplaceBridgeState)
            ? (marketplaceBridgeState as Rfqh8BridgeState)
            : null
        }
      />
          </div>
        </details>
      ) : (
      <RfqMarketplaceBridgePanel
        rfqId={campaign.id}
        campaignStatus={campaign.status}
        canExecute={canExecuteCritical}
        sourceLines={lineRows.map((line) => ({
          id: line.id,
          line_position: line.line_position,
          description: line.description,
          standard_code: line.standard_code,
          grade_code: line.grade_code,
          finish_code: line.finish_code,
          line_tonnes: line.line_tonnes,
        }))}
        state={
          marketplaceBridgeState &&
          typeof marketplaceBridgeState === "object" &&
          !Array.isArray(marketplaceBridgeState)
            ? (marketplaceBridgeState as Rfqh8BridgeState)
            : null
        }
      />
      )}

      {isPreparation ? (
        <details className="rounded-2xl border border-[#dce2df] bg-white">
          <summary className="min-h-12 cursor-pointer px-4 py-3 text-sm font-bold text-[#173f35]">
            Autorizzazioni e approvazioni aziendali · apri se necessario
          </summary>
          <div className="border-t border-[#e1eae5] p-3 sm:p-4">
      <Rfqh13GovernancePanel
        rfqId={campaign.id}
        currentUserId={authData.user?.id ?? null}
        state={governance}
      />
          </div>
        </details>
      ) : (
      <Rfqh13GovernancePanel
        rfqId={campaign.id}
        currentUserId={authData.user?.id ?? null}
        state={governance}
      />
      )}

      <details open={!isPreparation} className="rounded-2xl border border-[#dce2df] bg-white">
        <summary className="min-h-12 cursor-pointer px-4 py-3 text-sm font-bold text-[#173f35] sm:px-5">
          {isPreparation ? "Fasi successive · offerte, negoziazione e ordini" : "Offerte, negoziazione e ordini"}
        </summary>
        <div className="space-y-5 border-t border-[#e1eae5] p-3 sm:p-4">
      <RfqBuyerNegotiationPanel
        rfqId={campaign.id}
        suppliers={supplierRows.map((supplier) => ({
          id: supplier.id,
          name: supplier.supplier_name,
          email: supplier.supplier_email_normalized,
          status: supplier.status,
        }))}
        lines={lineRows.map((line) => ({
          id: line.id,
          position: Number(line.line_position),
          description: line.description,
          targetEurT: line.target_eur_t,
          targetEurM: line.target_eur_m,
        }))}
        threads={buyerNegotiationThreads}
        readOnly={campaign.status === "awarded" || !canExecuteCritical}
      />

      <RfqAwardPanel
        rfqId={campaign.id}
        campaignStatus={campaign.status}
        comparison={comparisonData}
        award={awardSnapshot}
        canExecute={canExecuteCritical}
      />

      <div id="ordine-fornitore" className="scroll-mt-24">
        <Rfqh9PurchaseOrderPanel rfqId={campaign.id} state={poState} canExecute={canExecuteCritical} />
      </div>

      <section className="rounded-2xl border border-[#dce2df] bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e7ece9] px-5 py-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#1a5144]">
              Risposte fornitori
            </p>
            <h2 className="mt-1 text-lg font-semibold text-[#1d2824]">
              Offerte ricevute
            </h2>
          </div>
          <span className="text-xs text-[#718078]">
            {latestQuotes.filter((quote) => quote.status === "submitted").length} inviate ·{" "}
            {latestQuotes.filter((quote) => quote.status === "declined").length} rifiutate
          </span>
        </div>

        {latestQuotes.length === 0 ? (
          <p className="px-5 py-6 text-sm text-[#66736e]">
            Nessuna risposta ricevuta per ora.
          </p>
        ) : (
          <div className="divide-y divide-[#edf0ee]">
            {supplierRows.map((supplier) => {
              const quote = latestQuoteBySupplier.get(supplier.id);
              if (!quote) return null;
              const responseLines = quoteLineRows.filter(
                (line) => line.quote_id === quote.id,
              );
              const attachmentUrl = attachmentUrlByQuote.get(quote.id);

              return (
                <article key={quote.id} className="px-5 py-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-base font-semibold text-[#1d2824]">
                        {supplier.supplier_name || supplier.supplier_email_normalized || "Fornitore"}
                      </p>
                      <p className="mt-1 text-xs text-[#718078]">
                        Revisione {quote.revision_no}
                        {quote.submitted_at ? " · inviata " + formatDate(quote.submitted_at) : ""}
                      </p>
                    </div>
                    <span className={
                      "rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-[0.08em] " +
                      (quote.status === "submitted"
                        ? "bg-[#edf5f2] text-[#173f35]"
                        : quote.status === "declined"
                          ? "bg-[#fff1ef] text-[#8b5148]"
                          : "bg-[#f2f4f3] text-[#52615b]")
                    }>
                      {quote.status}
                    </span>
                  </div>

                  {quote.status === "declined" ? (
                    <p className="mt-3 rounded-xl bg-[#fff8f6] px-4 py-3 text-sm text-[#76544e]">
                      {quote.decline_reason || "Il fornitore ha indicato che non può quotare questa RFQ."}
                    </p>
                  ) : (
                    <>
                      <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
                        <div className="rounded-xl bg-[#f7f9f8] p-3">
                          <p className="text-[10px] uppercase text-[#718078]">Incoterm</p>
                          <p className="mt-1 text-sm font-semibold">{quote.incoterm || "—"}</p>
                        </div>
                        <div className="rounded-xl bg-[#f7f9f8] p-3">
                          <p className="text-[10px] uppercase text-[#718078]">Pagamento</p>
                          <p className="mt-1 text-sm font-semibold">{quote.payment_terms || "—"}</p>
                        </div>
                        <div className="rounded-xl bg-[#f7f9f8] p-3">
                          <p className="text-[10px] uppercase text-[#718078]">Validità</p>
                          <p className="mt-1 text-sm font-semibold">{formatDate(quote.validity_until)}</p>
                        </div>
                        <div className="rounded-xl bg-[#f7f9f8] p-3">
                          <p className="text-[10px] uppercase text-[#718078]">Lead time</p>
                          <p className="mt-1 text-sm font-semibold">
                            {quote.lead_time_days === null ? "—" : quote.lead_time_days + " gg"}
                          </p>
                        </div>
                        <div className="rounded-xl bg-[#f7f9f8] p-3">
                          <p className="text-[10px] uppercase text-[#718078]">Consegna</p>
                          <p className="mt-1 text-sm font-semibold">{formatDate(quote.delivery_date)}</p>
                        </div>
                      </div>

                      <div className="mt-4 overflow-x-auto">
                        <table className="min-w-[920px] w-full border-collapse text-left text-xs">
                          <thead>
                            <tr className="border-b border-[#dce2df] text-[#66736e]">
                              <th className="px-2 py-2">Riga</th>
                              <th className="px-2 py-2">Esito</th>
                              <th className="px-2 py-2 text-right">€/t</th>
                              <th className="px-2 py-2 text-right">€/m</th>
                              <th className="px-2 py-2 text-right">Q.tà offerta</th>
                              <th className="px-2 py-2 text-right">MOQ t</th>
                              <th className="px-2 py-2 text-right">Lead gg</th>
                              <th className="px-2 py-2">Consegna</th>
                            </tr>
                          </thead>
                          <tbody>
                            {responseLines.map((line) => (
                              <tr key={line.rfq_line_id} className="border-b border-[#edf0ee]">
                                <td className="px-2 py-3 font-semibold">{line.line_position}</td>
                                <td className="px-2 py-3">
                                  {line.response_status === "quoted" ? "Quotata" : "Non disponibile"}
                                </td>
                                <td className="px-2 py-3 text-right font-semibold tabular-nums text-[#173f35]">
                                  {line.response_status === "quoted"
                                    ? formatNumber(line.normalized_eur_t, 2)
                                    : "—"}
                                </td>
                                <td className="px-2 py-3 text-right font-semibold tabular-nums text-[#173f35]">
                                  {line.response_status === "quoted"
                                    ? formatNumber(line.normalized_eur_m, 4)
                                    : "—"}
                                </td>
                                <td className="px-2 py-3 text-right tabular-nums">
                                  {line.offered_quantity === null
                                    ? "—"
                                    : formatNumber(line.offered_quantity, 3) +
                                      " " +
                                      (line.offered_quantity_mode || "")}
                                </td>
                                <td className="px-2 py-3 text-right tabular-nums">
                                  {formatNumber(line.moq_tonnes, 3)}
                                </td>
                                <td className="px-2 py-3 text-right tabular-nums">
                                  {line.lead_time_days ?? "—"}
                                </td>
                                <td className="px-2 py-3">{formatDate(line.delivery_date)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      <div className="mt-4 flex flex-wrap items-center gap-3">
                        {quote.attachment_name ? (
                          attachmentUrl ? (
                            <a
                              href={attachmentUrl}
                              className="inline-flex min-h-10 items-center rounded-xl border border-[#b8d2c8] bg-white px-4 text-xs font-bold text-[#173f35]"
                            >
                              Scarica {quote.attachment_name}
                            </a>
                          ) : (
                            <span className="text-xs text-[#718078]">
                              Allegato: {quote.attachment_name}
                            </span>
                          )
                        ) : null}
                        {quote.notes ? (
                          <p className="text-xs text-[#66736e]">{quote.notes}</p>
                        ) : null}
                      </div>
                    </>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-[#dce2df] bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#1a5144]">
              Distinta
            </p>
            <h2 className="mt-1 text-lg font-semibold text-[#1d2824]">Snapshot inviabile</h2>
          </div>
          <span className="text-xs text-[#718078]">
            I Target €/t e €/m, quando indicati, restano congelati nello snapshot.
          </span>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="min-w-[860px] w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#dce2df] text-[#66736e]">
                <th className="px-2 py-2">Articolo</th>
                <th className="px-2 py-2">Norma</th>
                <th className="px-2 py-2">Grado</th>
                <th className="px-2 py-2 text-right">Quantità</th>
                <th className="px-2 py-2 text-right">kg/m</th>
                <th className="px-2 py-2 text-right">Target €/t</th>
                <th className="px-2 py-2 text-right">Target €/m</th>
              </tr>
            </thead>
            <tbody>
              {lineRows.map((line) => (
                <tr key={line.id} className="border-b border-[#edf0ee]">
                  <td className="px-2 py-3 font-semibold text-[#1d2824]">{line.description}</td>
                  <td className="px-2 py-3 text-[#52615b]">{line.standard_code || "—"}</td>
                  <td className="px-2 py-3 text-[#52615b]">{line.grade_code || "—"}</td>
                  <td className="px-2 py-3 text-right tabular-nums text-[#52615b]">
                    {formatNumber(line.quantity, line.quantity_mode === "tonnes" ? 3 : 2)}
                  </td>
                  <td className="px-2 py-3 text-right tabular-nums text-[#52615b]">{formatNumber(line.weight_kg_m, 3)}</td>
                  <td className="px-2 py-3 text-right font-semibold tabular-nums text-[#173f35]">{formatNumber(line.target_eur_t, 2)}</td>
                  <td className="px-2 py-3 text-right font-semibold tabular-nums text-[#173f35]">{formatNumber(line.target_eur_m, 4)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-2xl border border-[#cddbd6] bg-[#f7faf8] p-5">
        <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#1a5144]">Ordine di acquisto</p>
        <h2 className="mt-1 text-lg font-semibold text-[#1d2824]">Emissione PO e conferma fornitore</h2>
        <p className="mt-2 text-sm leading-6 text-[#66736e]">
          I PO generati dall&apos;assegnazione possono essere versionati, emessi e confermati dal fornitore tramite link personale, mantenendo prezzi e quantità della decisione commerciale.
        </p>
      </section>
        </div>
      </details>
        </div>
      </details>
    </div>
  );
}
