import Link from "next/link";

import { PilotEvent } from "@/components/pilot-event";
import { RfqHubStartButton } from "@/components/rfq-hub-start-button";
import { RfqNetworkSupplierReceiver } from "@/components/rfq-network-supplier-receiver";
import { SavedDistintaActions } from "@/components/saved-distinta-actions";
import { canWriteWorkspace } from "@/lib/access-policy";
import { appRoutes } from "@/lib/routes";
import { canWriteOffice } from "@/lib/office-profiles";
import { rfqHubOperationalRow, rfqHubOperationalSummary, rfqHubReadComplete } from "@/lib/rfq-hub-operational";
import { parseProcurementCriteria, procurementNeedsIndex, procurementHref, procurementMatchesText, procurementMatchesStage, procurementSortRows, procurementPage, PROCUREMENT_FILTERS, PROCUREMENT_SORTS, RFQ_HUB_SEARCH_LIMIT, RFQ_HUB_SEARCH_BATCH } from "@/lib/rfq-hub-search";
import { loadPurchasingAttention } from "@/lib/rfq-hub-attention";
import { formatHubDate } from "@/lib/rfq-hub-overview";
import {
  rfqHubArticlesLabel,
  rfqHubRecipientsLabel,
  rfqHubRowState,
  rfqHubToneClass,
  rfqHubView,
  type RfqHubRowCampaign,
  type RfqHubView,
} from "@/lib/rfq-hub-rows";
import { privateNoIndexRobots } from "@/lib/seo";
import { createClient } from "@/lib/supabase/server";
import { getWorkspaceContext } from "@/lib/workspace-context";

export const dynamic = "force-dynamic";
export const metadata = { title: "Approvvigionamento", robots: privateNoIndexRobots };

const PAGE_SIZE = 25;

// Bound both the URL length and the amount of related data read in one query.
// Each batch must be complete before a cross-page search can be advertised.
async function readBatches<T>(ids: readonly string[], read: (batch: string[]) => PromiseLike<{ data: T[] | null; count: number | null; error: unknown }>) {
  const data: T[] = [];
  for (let i = 0; i < ids.length; i += RFQ_HUB_SEARCH_BATCH) {
    const result = await read(ids.slice(i, i + RFQ_HUB_SEARCH_BATCH));
    if (!rfqHubReadComplete(result)) return { data: [] as T[], count: null, error: result.error ?? new Error("Incomplete read") };
    data.push(...(result.data ?? []));
  }
  return { data, count: data.length, error: null };
}

function pageNumber(raw: unknown): number {
  if (typeof raw !== "string" || !/^[1-9]\d{0,3}$/.test(raw)) return 1;
  return Math.min(Number(raw), 1000);
}
function tonnes(value: number | string | null): string {
  const number = Number(value);
  return value === null || !Number.isFinite(number) ? "—"
    : number.toLocaleString("it-IT", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
}

type DistintaRow = {
  id: string;
  title: string;
  owner_user_id: string;
  created_at: string;
  line_count: number;
  total_tonnes: number | string | null;
  archived_at: string | null;
};

/**
 * RFQHUB1 (founder decision, 18 Nov 2026): Centro RFQ is the Distinta and its
 * history in ONE list. One row per Distinta with the state its request reached
 * (draft, suppliers to choose, to send, waiting, offers, awarded/order).
 * «Inbox e risposte» and the separate «Distinte» page are folded in here:
 * «Da gestire» is a filter of the same list.
 */
export default async function BuyerRfqHubPage({
  searchParams,
}: {
  searchParams?: Promise<{ vista?: string; q?: string; page?: string; stato?: string; ordine?: string; campo?: string }>;
}) {
  const params = (await searchParams) ?? {};
  const view: RfqHubView = rfqHubView(params.vista);
  const criteria = parseProcurementCriteria(params, view);
  const query = criteria.query;
  const indexed = procurementNeedsIndex(criteria);
  const requestedPage = pageNumber(params.page);
  let page = requestedPage;

  const context = await getWorkspaceContext();
  const canWrite = canWriteWorkspace(context.role);
  const canOperate = canWriteOffice(context.role, context.businessRole, "purchasing");
  const supabase = await createClient();
  const organizationId = context.organizationId;

  // Open actions per RFQ: drives «Da gestire», its counter and the row badges.
  // Same loader as the menu counter, so the numbers always match.
  const loadedAttention = canWrite ? await loadPurchasingAttention(supabase, organizationId) : null;
  const attentionUnavailable = canWrite && !loadedAttention;
  const attention = loadedAttention?.byRfq ?? null;
  const attentionViewUnavailable = view === "da-gestire" && !loadedAttention;
  const todoDistintaIds: string[] | null = view === "da-gestire" ? loadedAttention?.distintaIds ?? [] : null;

  let request = supabase.from("buyer_distintas")
    .select("id,title,owner_user_id,created_at,line_count,total_tonnes,archived_at", { count: "exact" })
    .eq("organization_id", organizationId);
  if (view === "archiviate") request = request.not("archived_at", "is", null);
  else request = request.is("archived_at", null);
  if (todoDistintaIds) request = request.in("id", todoDistintaIds.length ? todoDistintaIds : ["00000000-0000-0000-0000-000000000000"]);
  if (query && criteria.field === "nome") {
    const literal = query.replace(/[%_*\\]/g, "").trim();
    request = literal ? request.ilike("title", "%" + literal + "%")
      : request.eq("id", "00000000-0000-0000-0000-000000000000");
  }
  request = request.order("created_at", { ascending: false }).order("id", { ascending: false });
  const result = indexed ? await request.range(0, RFQ_HUB_SEARCH_LIMIT - 1)
    : await request.range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  const { data: distinteData, error } = result;
  let count = result.count;
  let pages = count === null ? 1 : Math.max(1, Math.ceil(count / PAGE_SIZE));
  const indexTooLarge = indexed && count !== null && count > RFQ_HUB_SEARCH_LIMIT;
  const indexBaseComplete = !indexed || (!indexTooLarge && rfqHubReadComplete(result));
  const distinte = (indexBaseComplete ? distinteData ?? [] : []) as DistintaRow[];
  const fullText = indexed && Boolean(query) && criteria.field === "all";

  // Requests of the visible rows, their recipients, answers and orders.
  const distintaIds = distinte.map((row) => row.id);
  const campaignResult = await readBatches<RfqHubRowCampaign & { source_distinta_id: string; title: string | null }>(distintaIds, ids =>
    supabase.from("buyer_rfq_campaigns")
      .select("id,title,status,due_at,created_at,source_distinta_id", { count: "exact" })
      .eq("organization_id", organizationId)
      .in("source_distinta_id", ids)
      .order("created_at", { ascending: false }).order("id", { ascending: false }));
  const campaignData = campaignResult.data;
  const campaignsByDistinta = new Map<string, Array<RfqHubRowCampaign & { title: string | null }>>();
  for (const campaign of campaignData ?? []) {
    const list = campaignsByDistinta.get(campaign.source_distinta_id) ?? [];
    list.push(campaign);
    campaignsByDistinta.set(campaign.source_distinta_id, list);
  }
  const latestIds = [...campaignsByDistinta.values()].map((list) => list[0].id);
  const [suppliersResult, quotesResult, ordersResult, linesResult] = await Promise.all([
    readBatches<{ rfq_id: string; supplier_name: string | null; supplier_email_normalized: string | null }>(latestIds, ids =>
      supabase.from("buyer_rfq_suppliers").select("rfq_id,supplier_name,supplier_email_normalized", { count: "exact" })
        .in("rfq_id", ids).order("created_at", { ascending: true })),
    readBatches<{ rfq_id: string; supplier_id: string }>(latestIds, ids =>
      supabase.from("buyer_rfq_quotes").select("rfq_id,supplier_id", { count: "exact" })
        .eq("organization_id", organizationId).in("rfq_id", ids).eq("status", "submitted")),
    readBatches<{ rfq_id: string; status: string; created_at: string }>(latestIds, ids =>
      supabase.from("buyer_purchase_order_drafts").select("rfq_id,status,created_at", { count: "exact" })
        .eq("organization_id", organizationId).in("rfq_id", ids)
        .order("created_at", { ascending: false }).order("id", { ascending: false })),
    readBatches<{ distinta_id: string; description: string | null; line_position: number; standard_code: string | null; grade_code: string | null }>(distintaIds, ids => {
      let lines = supabase.from("buyer_distinta_lines").select("distinta_id,description,line_position,standard_code,grade_code", { count: "exact" })
        .in("distinta_id", ids);
      if (!fullText) lines = lines.lte("line_position", 2);
      return lines.order("line_position", { ascending: true });
    }),
  ]);
  const supplierCount = new Map<string, number>();
  const supplierNames = new Map<string, string[]>();
  for (const row of (suppliersResult.data ?? []) as Array<{ rfq_id: string; supplier_name: string | null; supplier_email_normalized: string | null }>) {
    supplierCount.set(row.rfq_id, (supplierCount.get(row.rfq_id) ?? 0) + 1);
    const names = supplierNames.get(row.rfq_id) ?? [];
    names.push(row.supplier_name || row.supplier_email_normalized || "");
    supplierNames.set(row.rfq_id, names);
  }
  const articlesByDistinta = new Map<string, string[]>();
  const searchLines = new Map<string, string[]>();
  for (const row of linesResult.data) {
    const list = articlesByDistinta.get(row.distinta_id) ?? [];
    if (row.description && row.line_position <= 2) list.push(row.description);
    articlesByDistinta.set(row.distinta_id, list);
    if (fullText) {
      const fields = searchLines.get(row.distinta_id) ?? [];
      fields.push([row.description, row.standard_code, row.grade_code].filter(Boolean).join(" "));
      searchLines.set(row.distinta_id, fields);
    }
  }
  const responded = new Map<string, Set<string>>();
  for (const row of (quotesResult.data ?? []) as Array<{ rfq_id: string; supplier_id: string }>) {
    const set = responded.get(row.rfq_id) ?? new Set<string>();
    set.add(row.supplier_id);
    responded.set(row.rfq_id, set);
  }
  const orderStatus = new Map<string, string>();
  for (const row of (ordersResult.data ?? []) as Array<{ rfq_id: string; status: string }>) if (!orderStatus.has(row.rfq_id)) orderStatus.set(row.rfq_id, row.status);

  let listAvailable = !error && !attentionViewUnavailable && indexBaseComplete && Array.isArray(distinteData) && count !== null;
  const campaignsComplete = rfqHubReadComplete(campaignResult);
  const relatedComplete = campaignsComplete && [suppliersResult, quotesResult, ordersResult].every(rfqHubReadComplete);
  const now = Date.now();
  const candidateRows = distinte.map((distinta) => {
    const campaigns = campaignsByDistinta.get(distinta.id) ?? [];
    const campaign = campaigns[0] ?? null;
    const facts = {
      campaign,
      previousCount: Math.max(0, campaigns.length - 1),
      supplierCount: campaign ? supplierCount.get(campaign.id) ?? 0 : 0,
      respondedCount: campaign ? responded.get(campaign.id)?.size ?? 0 : 0,
      orderStatus: campaign ? orderStatus.get(campaign.id) ?? null : null,
      attention: campaign && !distinta.archived_at ? attention?.get(campaign.id) ?? null : null,
      archived: Boolean(distinta.archived_at),
    };
    const state = rfqHubRowState(facts);
    const complete = listAvailable && relatedComplete && facts.respondedCount <= facts.supplierCount &&
      (!campaign || ["draft", "ready", "launched", "collecting", "awarded", "closed", "cancelled"].includes(campaign.status));
    const operational = rfqHubOperationalRow(facts, state, complete, canOperate, now);
    return { distinta, campaign, facts, state, complete, operational };
  });
  const searchDataComplete = !fullText || (rfqHubReadComplete(linesResult) &&
    distinte.every(row => (searchLines.get(row.id)?.length ?? 0) === row.line_count));
  const indexUnavailable = indexed && (!listAvailable || !relatedComplete || !searchDataComplete ||
    !candidateRows.every(row => row.complete) ||
    ((criteria.sort === "scadenza" || criteria.sort === "priorita" || criteria.filter === "scadenze" || criteria.filter === "scadute") &&
      candidateRows.some(row => row.operational.deadline === "unknown")) ||
    (criteria.sort === "priorita" && !loadedAttention));
  let worklistRows = candidateRows;
  if (indexed) {
    if (indexUnavailable) {
      worklistRows = [];
      listAvailable = false;
      count = null;
      pages = 1;
    } else {
      const matches = candidateRows.filter(row => procurementMatchesStage(row, criteria.filter) &&
        (!fullText || procurementMatchesText([
          row.distinta.title || "",
          row.campaign?.title || "",
          ...(searchLines.get(row.distinta.id) ?? []),
          ...(row.campaign ? supplierNames.get(row.campaign.id) ?? [] : []),
        ], query)));
      const selected = procurementPage(procurementSortRows(matches, criteria.sort), requestedPage, PAGE_SIZE);
      worklistRows = selected.rows;
      count = selected.total;
      pages = selected.pages;
      page = selected.page;
    }
  }
  const operationalAvailable = listAvailable && relatedComplete && worklistRows.every(row => row.complete);
  const summary = rfqHubOperationalSummary(worklistRows.map(row => row.operational), operationalAvailable);
  const metrics = [
    { label: "Fornitori da scegliere", value: summary.needsSuppliers },
    { label: "Da inviare", value: summary.toSend },
    { label: "Con offerte", value: summary.withOffers },
    { label: "Scadenze entro 7 giorni", value: summary.upcoming },
    { label: "Termini superati", value: summary.overdue },
  ];

  const tabs: Array<{ view: RfqHubView; label: string; count?: number }> = [
    { view: "attive", label: "Attive" },
    ...(canWrite ? [{ view: "da-gestire" as const, label: "Da gestire", count: loadedAttention?.distintaIds.length }] : []),
    { view: "archiviate", label: "Archiviate" },
  ];

  // One projection shared by desktop and the mobile disclosure. Only one
  // presentation is visible/accessibility-exposed at each breakpoint.
  const operationalMetrics = (
    <>
      <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-3 lg:grid-cols-5">
              {metrics.map((metric) => (
                <div key={metric.label} className="min-w-0">
                  <dt className="text-[11px] leading-4 text-[var(--text-secondary)]">{metric.label}</dt>
                  <dd className="text-lg font-semibold tabular-nums text-[var(--brand-deep)]">{metric.value ?? "—"}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-2 text-[11px] leading-4 text-[var(--text-secondary)]">
              Indicatori riferiti alle distinte della pagina e alla loro ultima richiesta. Le offerte sono quelle presentate; le scadenze riguardano le richieste in raccolta.
            </p>
    </>
  );

  return (
    <div className="min-w-0 max-w-full space-y-3 pb-8 sm:space-y-4" data-testid="rfq-hub-simple-workspace">
      <PilotEvent eventName="rfq_hub_viewed" metadata={{ surface: "rfq_hub_dashboard" }} />
      <header className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2 border-b border-[var(--border)] pb-2 sm:gap-y-3 sm:pb-4">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--brand-primary)]">Ufficio acquisti</p>
          <h1 className="mt-0.5 text-xl font-bold leading-tight tracking-tight text-[var(--brand-deep)] sm:mt-1 sm:text-3xl">Approvvigionamento</h1>
          <p className="mt-0.5 text-xs leading-4 text-[var(--text-secondary)] sm:mt-1 sm:text-sm sm:leading-5">Richieste ai fornitori, offerte e ordini.</p>
          <p className="sr-only">Distinte, richieste ai fornitori, offerte e ordini.</p>
        </div>
        {canWrite ? (
          <Link href={appRoutes.rfqHub.createDistinta}
            className="platform-primary inline-flex min-h-9 items-center sm:min-h-10 justify-center rounded-lg px-4 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#175640]">
            + Nuova richiesta
          </Link>
        ) : <span className="text-xs font-semibold text-[var(--text-secondary)]">Consultazione</span>}
      </header>

      {/* Keep Network's explicit, org-scoped supplier handoff unchanged. */}
      <RfqNetworkSupplierReceiver userId={context.userId} organizationId={organizationId} />

      <section aria-label="Distinte e richieste" data-testid="rfq-hub-list"
        className="min-w-0 rounded-xl border border-[var(--border)] bg-white p-3 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-2 sm:gap-3 sm:pb-3">
          <nav aria-label="Filtra richieste" className="flex flex-wrap gap-1">
            {tabs.map((tab) => (
              <Link key={tab.view} href={procurementHref(tab.view, criteria)} aria-current={view === tab.view ? "page" : undefined}
                data-testid={"rfq-hub-tab-" + tab.view}
                className={"inline-flex min-h-9 items-center gap-1 rounded-lg border px-2 text-xs font-semibold sm:gap-1.5 sm:px-3 sm:text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#175640] " +
                  (view === tab.view ? "border-[#175640] bg-[#175640] text-white" : "border-[#d6e5db] bg-white text-[#2f5a45] hover:bg-[#f2f8f4]")}>
                {tab.label}
                {typeof tab.count === "number" && tab.count > 0 ? (
                  <span className={"rounded-full px-1.5 text-[10px] font-bold " + (view === tab.view ? "bg-white/20" : "bg-[#fff1d6] text-[#7a4d0e]")}>{tab.count}</span>
                ) : null}
              </Link>
            ))}
          </nav>
          <form method="get" action="/rfq-hub" role="search" data-testid="rfq-hub-search-controls" className="flex w-full min-w-0 flex-col gap-2">
            {view !== "attive" ? <input type="hidden" name="vista" value={view} /> : null}
            <div className="flex min-w-0 flex-nowrap gap-2">
              <label className="sr-only" htmlFor="rfq-hub-search">Cerca riferimento, materiale, dimensione o fornitore</label>
              <input id="rfq-hub-search" name="q" type="search" defaultValue={query} maxLength={80}
                placeholder="Cerca richieste, materiali, fornitori"
                className="h-10 min-w-0 flex-1 basis-0 rounded-lg border border-[#d6e5db] bg-white px-3 text-sm text-[var(--brand-deep)] focus-visible:outline-2 focus-visible:outline-[#175640]" />
              <button type="submit" className="platform-primary inline-flex min-h-10 shrink-0 items-center justify-center rounded-lg px-3 text-xs font-semibold">Cerca</button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {view !== "archiviate" ? <Link data-testid="rfq-hub-offers-shortcut" href={procurementHref(view, { ...criteria, filter: criteria.filter === "offerte" ? "" : "offerte" })}
                aria-current={criteria.filter === "offerte" ? "page" : undefined} className="inline-flex min-h-9 items-center rounded-lg border border-[var(--border)] px-2.5 text-xs font-semibold text-[var(--brand-deep)]">
                {criteria.filter === "offerte" ? "Tutte le richieste" : "Con offerte"}
              </Link> : null}
              {query || criteria.filter || criteria.sort !== "data" ? <Link href={procurementHref(view, { query: "", field: "all", filter: "", sort: "data" })}
                className="inline-flex min-h-9 items-center px-2 text-xs font-semibold text-[var(--brand-deep)] underline">Azzera filtri</Link> : null}
              <details data-testid="rfq-hub-advanced-filters" open={Boolean(criteria.filter || criteria.sort !== "data" || criteria.field === "nome") || undefined}
                className="min-w-0 flex-1 basis-28 open:basis-full">
                <summary className="cursor-pointer rounded-lg px-2 py-2 text-xs font-semibold text-[var(--brand-deep)] focus-visible:outline-2 focus-visible:outline-[#175640]">Filtri e ordinamento</summary>
                <div className="mt-1 flex min-w-0 flex-wrap items-end gap-2 rounded-lg border border-[var(--border)] p-2">
                  <label className="flex min-w-0 flex-1 basis-28 flex-col gap-0.5 text-xs text-[var(--text-secondary)]">
                    Cerca in
                    <select name="campo" defaultValue={criteria.field} className="min-w-0 rounded-lg border border-[#d6e5db] bg-white p-2 text-xs text-[var(--brand-deep)]">
                      <option value="all">Tutti i campi</option><option value="nome">Solo nome distinta</option>
                    </select>
                  </label>
                  {view !== "archiviate" ? <>
                    <label className="flex min-w-0 flex-1 basis-28 flex-col gap-0.5 text-xs text-[var(--text-secondary)]">
                      Stato
                      <select name="stato" defaultValue={criteria.filter} className="min-w-0 rounded-lg border border-[#d6e5db] bg-white p-2 text-xs text-[var(--brand-deep)]">
                        {PROCUREMENT_FILTERS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                      </select>
                    </label>
                    <label className="flex min-w-0 flex-1 basis-28 flex-col gap-0.5 text-xs text-[var(--text-secondary)]">
                      Ordina per
                      <select name="ordine" defaultValue={criteria.sort} className="min-w-0 rounded-lg border border-[#d6e5db] bg-white p-2 text-xs text-[var(--brand-deep)]">
                        {PROCUREMENT_SORTS.filter(([value]) => value !== "priorita" || Boolean(loadedAttention) || criteria.sort === "priorita").map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                      </select>
                    </label>
                  </> : null}
                  <button type="submit" className="app-secondary inline-flex min-h-9 items-center justify-center rounded-lg px-3 text-xs font-semibold">Applica</button>
                </div>
              </details>
            </div>
            {criteria.sort === "priorita" ? <p className="text-[11px] text-[var(--text-secondary)]">Priorità dalla coda operativa disponibile, poi scadenze e prossime attività.</p> : null}
          </form>
        </div>

        {view !== "archiviate" ? (
          <section aria-label="Indicatori di approvvigionamento" data-testid="rfq-hub-operational-summary"
            className="border-b border-[var(--border)] py-2 sm:py-3">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <h2 className="text-sm font-semibold text-[var(--brand-deep)]">
                {listAvailable ? count : "—"} {count === 1 && listAvailable ? "distinta nella vista" : "distinte nella vista"}
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                {listAvailable ? worklistRows.length + " in questa pagina" : "Conteggio non disponibile"}
              </p>
            </div>
            <div className="hidden sm:block">{operationalMetrics}</div>
            <details className="mt-1 sm:hidden" data-testid="rfq-hub-mobile-indicators">
              <summary className="cursor-pointer rounded-md py-2 text-xs font-semibold text-[var(--brand-deep)] focus-visible:outline-2 focus-visible:outline-[#175640]">Indicatori operativi</summary>
              {operationalMetrics}
            </details>
            {!operationalAvailable ? <p role="status" className="mt-1 text-xs text-[var(--text-secondary)]">Stati incompleti: alcuni indicatori non sono disponibili.</p> : null}
          </section>
        ) : null}

        {attentionUnavailable ? (
          <p role="status" className="mt-2 text-[11px] text-[var(--text-secondary)]">Le attività da gestire non sono disponibili in questo momento.</p>
        ) : null}

        {error ? (
          <p role="status" className="py-4 text-sm text-[var(--text-secondary)]">Elenco temporaneamente non disponibile. Riprova più tardi.</p>
        ) : attentionViewUnavailable ? (
          <p role="status" className="py-4 text-sm text-[var(--text-secondary)]">{canWrite ? "Coda delle attività non disponibile." : "Vista disponibile ai profili operativi."}</p>
        ) : indexUnavailable ? (
          <div role="status" data-testid="rfq-hub-search-unavailable" className="space-y-2 py-4 text-sm text-[var(--text-secondary)]">
            <p>{indexTooLarge ? "La ricerca avanzata supera il limite di " + RFQ_HUB_SEARCH_LIMIT + " distinte della vista. Cerca nel nome o seleziona una vista più ristretta."
              : "Ricerca avanzata non disponibile: non tutti i dati necessari sono verificabili."}</p>
            <Link href={procurementHref(view, { query, field: "nome", filter: "", sort: "data" })} className="font-semibold text-[var(--brand-deep)] underline">Cerca solo nel nome / torna all’elenco per data</Link>
          </div>
        ) : !worklistRows.length ? (
          <p className="py-6 text-center text-sm text-[var(--text-secondary)]">
            {query || criteria.filter ? "Nessuna distinta corrisponde ai criteri selezionati."
              : view === "da-gestire" ? "Niente da gestire adesso."
              : view === "archiviate" ? "Nessuna distinta archiviata."
              : canWrite ? "Ancora nessuna richiesta. Inizia con «+ Nuova richiesta»." : "Le richieste condivise compariranno qui."}
          </p>
        ) : (
          <ul className="divide-y divide-[var(--border)]">
            {worklistRows.map(({ distinta, campaign, facts, state, complete, operational }) => {
              const articles = rfqHubArticlesLabel(articlesByDistinta.get(distinta.id) ?? [], distinta.line_count);
              const recipients = complete && campaign && !distinta.archived_at ? rfqHubRecipientsLabel(supplierNames.get(campaign.id) ?? []) : null;
              const owner = canWrite && distinta.owner_user_id === context.userId;
              const href = !campaign || !campaignsComplete ? appRoutes.rfqHub.savedDistinta(distinta.id)
                : complete && state.target === "step3" ? appRoutes.rfqHub.campaign(campaign.id) + "?passo=invia"
                : appRoutes.rfqHub.campaign(campaign.id);
              return (
                <li key={distinta.id} data-testid="rfq-hub-row" className="grid min-w-0 grid-cols-1 items-center gap-x-4 gap-y-2 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:py-3">
                  <Link href={href} className="group min-w-0 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#175640]">
                    <span className="block break-words text-sm font-semibold text-[var(--brand-deep)] group-hover:underline">{distinta.title || "Distinta"}</span>
                    {articles && articles !== distinta.title ? (
                      <span data-testid="rfq-hub-row-articles" className="mt-0.5 block break-words text-xs leading-5 text-[var(--brand-deep)]/80">{articles}</span>
                    ) : null}
                    <span className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-xs leading-5 text-[var(--text-secondary)]">
                      <span className={"rounded-md px-2 py-0.5 font-semibold " + rfqHubToneClass[complete || facts.archived ? state.tone : "draft"]}>{complete || facts.archived ? state.label : "Stato da verificare"}</span>
                      {recipients ? <span data-testid="rfq-hub-row-recipients" className="font-semibold text-[var(--brand-deep)]">{recipients}</span> : null}
                      {operational.priority ? <span data-testid="rfq-hub-row-priority" className="font-semibold text-[#8c431e]">Priorità alta</span> : null}
                      {complete && facts.attention?.label ? (
                        <span className={"font-semibold " + (facts.attention.urgent ? "text-[#8c431e]" : "text-[#7a4d0e]")}>→ {facts.attention.label}</span>
                      ) : null}
                      <span className="tabular-nums">{distinta.line_count} {distinta.line_count === 1 ? "articolo" : "articoli"} · {tonnes(distinta.total_tonnes)} t · {formatHubDate(campaign?.created_at ?? distinta.created_at)}</span>
                      {campaign?.due_at && complete && operational.deadline !== "unknown" ? (
                        <span data-testid="rfq-hub-row-deadline"
                          className={operational.deadline === "overdue" ? "font-semibold text-[#8c431e]" : operational.deadline === "upcoming" ? "font-semibold text-[#7a4d0e]" : undefined}>
                          · {operational.deadline === "overdue" ? "Termine superato" : operational.deadline === "upcoming" ? "In scadenza" : "Scadenza"} {formatHubDate(campaign.due_at)}
                        </span>
                      ) : null}
                      {complete && operational.deadline === "unknown" ? <span>Scadenza non verificabile</span> : null}
                      {campaignsComplete && facts.previousCount ? <span>· +{facts.previousCount} {facts.previousCount === 1 ? "richiesta precedente" : "richieste precedenti"}</span> : null}
                    </span>
                  </Link>
                  <span className="flex min-w-0 max-w-full flex-wrap items-center gap-2 sm:justify-end">
                    {!campaign && complete && owner && canOperate && !distinta.archived_at ? <RfqHubStartButton distintaId={distinta.id} /> : (
                      <Link href={href} className="inline-flex min-h-11 items-center rounded-lg border border-[var(--border)] bg-white px-3 text-sm font-semibold text-[var(--brand-deep)] hover:bg-[var(--brand-primary-soft)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#175640]">{operational.action}</Link>
                    )}
                    {owner ? (
                      // Rename, duplicate and archive stay one click away, so the row shows one action.
                      <details data-testid="rfq-hub-row-more" className="relative">
                        <summary aria-label={"Altre azioni per " + (distinta.title || "la distinta")}
                          className="inline-flex min-h-11 min-w-11 cursor-pointer list-none items-center justify-center rounded-lg border border-[#d6e5db] bg-white px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#175640] text-[#2f5a45] hover:bg-[#f2f8f4] [&::-webkit-details-marker]:hidden">
                          ⋯
                        </summary>
                        <div className="absolute left-0 top-full z-20 sm:left-auto sm:right-0 mt-1 w-max max-w-[calc(100vw-2rem)] rounded-lg border border-[var(--border)] bg-white p-2 shadow-lg">
                          <SavedDistintaActions id={distinta.id} title={distinta.title} archived={Boolean(distinta.archived_at)} compact />
                        </div>
                      </details>
                    ) : null}
                  </span>
                </li>
              );
            })}
          </ul>
        )}

        {!error && pages > 1 ? (
          <nav aria-label="Pagine" className="mt-3 flex items-center justify-between gap-3 border-t border-[var(--border)] pt-3">
            <span className="text-[11px] text-[var(--text-secondary)]">Pagina {page} di {pages} · {count ?? "—"} distinte</span>
            <span className="flex items-center gap-2">
              {page > 1 ? <Link href={procurementHref(view, criteria, page - 1)} className="app-secondary inline-flex min-h-9 items-center rounded-lg px-3 text-xs font-bold">← Precedente</Link> : null}
              {page < pages ? <Link href={procurementHref(view, criteria, page + 1)} className="app-secondary inline-flex min-h-9 items-center rounded-lg px-3 text-xs font-bold">Successiva →</Link> : null}
            </span>
          </nav>
        ) : null}
      </section>
    </div>
  );
}
