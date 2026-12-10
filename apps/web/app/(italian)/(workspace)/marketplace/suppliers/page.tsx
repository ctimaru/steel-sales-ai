import Link from "next/link";

import { SupplierContactForm } from "@/components/supplier-contact-form";
import { SupplierLinkButton } from "@/components/supplier-link-button";
import { SupplierPreferredToggle } from "@/components/supplier-preferred-toggle";
import { canWriteWorkspace } from "@/lib/access-policy";
import { canWriteOffice } from "@/lib/office-profiles";
import { supplierRelationship, supplierResponseDuration } from "@/lib/supplier-relationship";
import { rfqHubReadComplete } from "@/lib/rfq-hub-operational";
import { formatHubDate } from "@/lib/rfq-hub-overview";
import type { SupplierDirectoryData } from "@/lib/rfqh11-supplier";
import {
  buildSupplierBook,
  supplierBookCanAddContact,
  supplierBookFilter,
  supplierBookHref,
  supplierBookUsageLabel,
  supplierBookView,
  supplierRequestHref,
  type SupplierBookChannel,
  type SupplierBookCompany,
  type SupplierBookMatch,
  type SupplierBookContact,
  type SupplierBookSaved,
  type SupplierBookUsage,
  type SupplierBookView,
} from "@/lib/rfqhub-suppliers";
import { appRoutes } from "@/lib/routes";
import { privateNoIndexRobots } from "@/lib/seo";
import { createClient } from "@/lib/supabase/server";
import { getWorkspaceContext } from "@/lib/workspace-context";

export const dynamic = "force-dynamic";
export const metadata = { title: "Fornitori", robots: privateNoIndexRobots };

const CONTACTS_SHOWN = 3;

type SavedRow = {
  network_company_id: string;
  created_at: string | null;
  network_companies: { legal_name: string | null; trading_name: string | null; country_code: string | null } | null;
};

/**
 * RFQHUB1B (founder decision, 18 Nov 2026): «Fornitori RFQ» = the supplier
 * address book. Active suppliers come from the RFQ history (RFQH11 profiles),
 * saved companies from the Network, contacts from the organization's
 * Commerciale. Read-only for viewers; nothing is sent from here.
 */
export default async function SupplierDirectoryPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; vista?: string }>;
}) {
  const params = await searchParams;
  const query = typeof params.q === "string" ? params.q.trim().slice(0, 80) : "";
  const view: SupplierBookView = supplierBookView(params.vista);

  const context = await getWorkspaceContext();
  const organizationId = context.organizationId;
  const canWrite = canWriteWorkspace(context.role) && canWriteOffice(context.role, context.businessRole, "purchasing");
  const supabase = await createClient();

  const [directory, savedResult] = await Promise.all([
    supabase.rpc("rfqh11_supplier_directory", {
      p_query: null, p_preferred_only: false, p_tag: null, p_limit: 200, p_offset: 0,
    }),
    supabase.from("network_saved_companies")
      .select("network_company_id,created_at,network_companies(legal_name,trading_name,country_code)", { count: "exact" })
      .eq("organization_id", organizationId)
      .eq("user_id", context.userId)
      .order("created_at", { ascending: false })
      .limit(200),
  ]);

  const directoryData = directory.data && typeof directory.data === "object" && !Array.isArray(directory.data)
    ? (directory.data as SupplierDirectoryData) : null;
  // The legacy RPC is owner-scoped across organizations. Project only the
  // selected organization before building keys, enrichment queries or UI.
  const directoryItems = Array.isArray(directoryData?.items) ? directoryData.items : [];
  const directoryComplete = !directory.error && directoryData?.contract === "RFQH11-supplier-directory-v1"
    && Array.isArray(directoryData.items) && directoryData.summary?.supplier_count === directoryItems.length;
  const profiles = directoryItems.filter(p => p.organization_id === organizationId);
  const savedComplete = rfqHubReadComplete(savedResult);
  const saved: SupplierBookSaved[] = ((savedResult.data ?? []) as unknown as SavedRow[]).map((row) => ({
    network_company_id: row.network_company_id,
    name: row.network_companies?.trading_name?.trim() || row.network_companies?.legal_name || null,
    country_code: row.network_companies?.country_code ?? null,
    saved_at: row.created_at,
  }));

  const networkIds = [...new Set([
    ...profiles.map((p) => p.supplier_network_company_id).filter((id): id is string => Boolean(id)),
    ...saved.map((s) => s.network_company_id),
  ])];
  const profileCompanyIds = [...new Set(profiles.map((p) => p.supplier_company_id).filter((id): id is string => Boolean(id)))];

  let companies: SupplierBookCompany[] = [];
  let contacts: SupplierBookContact[] = [];
  let contactsError = false;
  if (networkIds.length || profileCompanyIds.length) {
    const filters = [
      networkIds.length ? "network_company_id.in.(" + networkIds.join(",") + ")" : null,
      profileCompanyIds.length ? "id.in.(" + profileCompanyIds.join(",") + ")" : null,
    ].filter(Boolean).join(",");
    const companyResult = await supabase.from("companies")
      .select("id,name,network_company_id", { count: "exact" })
      .eq("organization_id", organizationId)
      .or(filters)
      .limit(500);
    contactsError = !rfqHubReadComplete(companyResult);
    companies = (companyResult.data ?? []) as SupplierBookCompany[];
    const companyIds = companies.map((c) => c.id);
    if (companyIds.length) {
      const contactResult = await supabase.from("contacts")
        .select("id,company_id,full_name,email,phone,role", { count: "exact" })
        .eq("organization_id", organizationId)
        .in("company_id", companyIds)
        .limit(1000);
      contactsError ||= !rfqHubReadComplete(contactResult);
      contacts = (contactResult.data ?? []) as SupplierBookContact[];
    }
  }

  // RFQHUB1D: which requests were really sent to each supplier (drafts apart).
  const identityKeys = [...new Set(profiles.map((p) => p.identity_key).filter((key): key is string => Boolean(key)))];
  const usageResult = identityKeys.length
    ? await supabase.from("buyer_rfq_suppliers")
      .select("identity_key,rfq_id,sent_at,responded_at,buyer_rfq_campaigns!inner(organization_id)", { count: "exact" })
      .eq("owner_user_id", context.userId)
      .eq("buyer_rfq_campaigns.organization_id", organizationId)
      .in("identity_key", identityKeys.slice(0, 300))
      .limit(2000)
    : { data: [], count: 0, error: null };
  const usage = ((usageResult.data ?? []) as unknown as SupplierBookUsage[]);
  const usageComplete = directoryComplete && rfqHubReadComplete(usageResult)
    && profiles.every(p => Boolean(p.identity_key));
  const usageByIdentity = new Map<string, SupplierBookUsage[]>();
  for (const event of usage) {
    if (!event.identity_key) continue;
    const entries = usageByIdentity.get(event.identity_key) ?? [];
    entries.push(event);
    usageByIdentity.set(event.identity_key, entries);
  }
  const profilesByKey = new Map<string, typeof profiles>();
  for (const p of profiles) {
    const key = p.supplier_network_company_id ? "network:" + p.supplier_network_company_id
      : p.supplier_company_id ? "company:" + p.supplier_company_id : "profile:" + p.id;
    const entries = profilesByKey.get(key) ?? [];
    entries.push(p);
    profilesByKey.set(key, entries);
  }

  // RFQHUB1D: the Network company channel (privacy-reviewed) and, for
  // e-mail-only suppliers, the Network company of their e-mail domain.
  const emailOnlyIds = profiles.filter((p) => !p.supplier_network_company_id && !p.supplier_company_id && !p.supplier_organization_id)
    .map((p) => p.id);
  const [channelsResult, matchesResult] = await Promise.all([
    networkIds.length ? supabase.rpc("rfqhub1d_network_channels", { p_organization_id: organizationId, p_network_company_ids: networkIds.slice(0, 200) })
      : Promise.resolve({ data: [] }),
    canWrite && emailOnlyIds.length ? supabase.rpc("rfqhub1d_supplier_domain_matches", { p_profile_ids: emailOnlyIds.slice(0, 200) })
      : Promise.resolve({ data: [] }),
  ]);
  const channels = Array.isArray(channelsResult.data) ? (channelsResult.data as SupplierBookChannel[]) : [];
  const matches = Array.isArray(matchesResult.data) ? (matchesResult.data as SupplierBookMatch[]) : [];

  const book = buildSupplierBook({ profiles, saved, companies, contacts, usage, channels, matches });
  const rows = supplierBookFilter(book, view, query);
  const tabs: { view: SupplierBookView; label: string; count: number }[] = [
    { view: "attivi", label: "Attivi", count: book.filter((r) => r.active).length },
    { view: "salvati", label: "Salvati", count: book.filter((r) => r.saved).length },
    { view: "preferiti", label: "Preferiti", count: book.filter((r) => r.preferred).length },
  ];

  return (
    <div className="mx-auto w-full min-w-0 max-w-[1180px] space-y-3 pb-8" data-testid="supplier-book">
      <header className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2 border-b border-[var(--border)] pb-2 sm:pb-4">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--brand-primary)]">Ufficio acquisti</p>
          <h1 className="mt-0.5 text-xl font-bold tracking-tight text-[var(--brand-deep)] sm:text-3xl">Fornitori</h1>
          <p className="mt-0.5 text-xs leading-4 text-[var(--text-secondary)] sm:text-sm sm:leading-5">La tua rubrica fornitori: relazioni, contatti e storico degli acquisti.</p>
        </div>
        <Link href={appRoutes.network.directory}
          className="app-secondary inline-flex min-h-10 items-center rounded-lg px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#175640]">
          Cerca nel Network →
        </Link>
      </header>

      <section aria-label="Rubrica fornitori" data-testid="supplier-book-list"
        className="min-w-0 rounded-xl border border-[var(--border)] bg-white p-3 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-3">
          <nav aria-label="Filtra fornitori" className="flex flex-wrap gap-1.5">
            {tabs.map((tab) => (
              <Link key={tab.view} href={supplierBookHref(tab.view, query)} aria-current={view === tab.view ? "page" : undefined}
                data-testid={"supplier-book-tab-" + tab.view}
                className={"inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#175640] " +
                  (view === tab.view ? "border-[#175640] bg-[#175640] text-white" : "border-[#d6e5db] bg-white text-[#2f5a45] hover:bg-[#f2f8f4]")}>
                {tab.label}
                {tab.count ? <span className={"rounded-full px-1.5 text-[10px] font-bold " + (view === tab.view ? "bg-white/20" : "bg-[#eef2f0] text-[#3f544a]")}>{tab.count}</span> : null}
              </Link>
            ))}
          </nav>
          <form method="get" action="/rfq-hub/suppliers" role="search" className="flex w-full min-w-0 items-center gap-1.5 sm:w-auto">
            {view !== "attivi" ? <input type="hidden" name="vista" value={view} /> : null}
            <label className="sr-only" htmlFor="supplier-book-search">Cerca fornitore, referente o gruppo</label>
            <input id="supplier-book-search" name="q" type="search" defaultValue={query} maxLength={80} placeholder="Cerca fornitore o referente"
              className="h-10 w-full min-w-0 rounded-lg border border-[#d6e5db] bg-white px-3 text-sm text-[var(--brand-deep)] focus-visible:outline-2 focus-visible:outline-[#175640] sm:w-56" />
            <button type="submit" className="app-secondary inline-flex min-h-10 shrink-0 items-center rounded-lg px-3 text-xs font-semibold">Cerca</button>
          </form>
        </div>

        <p data-testid="supplier-book-result-count" className="mt-2 text-xs text-[var(--text-secondary)]">{rows.length} {rows.length === 1 ? "fornitore" : "fornitori"} nell’elenco{!directoryComplete || !savedComplete ? " · elenco potenzialmente parziale" : ""}</p>
        {!directoryComplete || !savedComplete ? (
          <p role="status" className="mt-2 text-[11px] text-[var(--text-secondary)]">Rubrica non completa: alcune aziende o relazioni potrebbero non essere disponibili.</p>
        ) : null}
        {contactsError ? (
          <p role="status" className="mt-2 text-[11px] text-[var(--text-secondary)]">I contatti potrebbero essere incompleti.</p>
        ) : null}

        {!usageComplete && profiles.length ? <p role="status" className="mt-2 text-xs text-[var(--text-secondary)]">Indicatori storici non disponibili o incompleti.</p> : null}

        {!rows.length ? (
          <p className="py-6 text-center text-sm text-[var(--text-secondary)]">
            {!directoryComplete || !savedComplete || (query && contactsError) ? "Risultati non verificabili con i dati disponibili."
              : query ? "Nessun fornitore corrisponde alla ricerca."
              : view === "salvati" ? "Nessuna azienda salvata. Salvale dal Network con «Salva»."
              : view === "preferiti" ? "Nessun fornitore preferito. Usa la stella nella rubrica Attivi."
              : "I fornitori compaiono qui quando li scegli in una richiesta."}
          </p>
        ) : (
          <ul className="mt-2 divide-y divide-[var(--border)]">
            {rows.map((supplier) => {
              const shown = supplier.contacts.slice(0, CONTACTS_SHOWN);
              const hidden = supplier.contacts.slice(CONTACTS_SHOWN);
              const relatedProfiles = profilesByKey.get(supplier.key) ?? [];
              const events = relatedProfiles.flatMap(p => usageByIdentity.get(p.identity_key) ?? []);
              const historyComplete = usageComplete && relatedProfiles.every(p => Number.isSafeInteger(p.rfq_count) &&
                p.rfq_count === new Set((usageByIdentity.get(p.identity_key) ?? []).map(event => event.rfq_id)).size);
              const relationship = supplierRelationship(events, historyComplete);
              const hasHistory = relationship.sent !== null && relationship.responded !== null;
              const historyLabel = hasHistory ? supplierBookUsageLabel({ ...supplier, sentCount: relationship.sent ?? 0, respondedCount: relationship.responded ?? 0 }, formatHubDate)
                : "Storico non verificabile";
              return (
                <li key={supplier.key} data-testid="supplier-book-row" className="min-w-0 py-4">
                  <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-3 gap-y-1.5">
                    <div className="min-w-0 flex-1">
                      <p className="flex min-w-0 flex-wrap items-center gap-1.5">
                        <span className="min-w-0 break-words text-base font-semibold text-[var(--brand-deep)]">{supplier.name}</span>
                        {supplier.preferred && !(canWrite && supplier.profileId) ? <span className="rounded-full bg-[#175640] px-2 py-0.5 text-[10px] font-bold text-white">Preferito</span> : null}
                        {supplier.saved ? <span className="rounded-md bg-[#e8f0f6] px-2 py-0.5 text-[10px] font-semibold text-[#284f6b]">Salvato nel Network</span> : null}
                        {supplier.countryCode ? <span className="text-xs font-medium text-[var(--text-secondary)]">{supplier.countryCode}</span> : null}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]" data-testid="supplier-book-usage">
                        {historyLabel}
                      </p>
                    </div>
                    <span className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
                      {canWrite && supplier.profileId ? (
                        <SupplierPreferredToggle profileId={supplier.profileId} supplierName={supplier.name}
                          preferred={supplier.preferred} tags={supplier.tags} notes={supplier.notes} />
                      ) : null}
                      {canWrite && supplier.networkCompanyId ? (
                        <Link href={supplierRequestHref(supplier.networkCompanyId)} data-testid="supplier-book-request"
                          className="inline-flex min-h-11 items-center rounded-lg bg-[#175640] px-3 text-xs font-semibold text-white hover:bg-[#104632] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#175640]">
                          Chiedi un&apos;offerta
                        </Link>
                      ) : null}
                      {supplier.profileId ? (
                        <Link href={appRoutes.rfqHub.supplier(supplier.profileId)}
                          className="inline-flex min-h-11 items-center rounded-lg border border-[var(--border)] px-3 text-xs font-semibold text-[var(--brand-deep)]">Scheda</Link>
                      ) : supplier.networkCompanyId ? (
                        <Link href={appRoutes.network.company(supplier.networkCompanyId)}
                          className="inline-flex min-h-9 items-center rounded-lg bg-[var(--brand-primary-soft)] px-2.5 text-xs font-bold text-[var(--brand-deep)]">Profilo</Link>
                      ) : null}
                    </span>
                  </div>

                  {supplier.networkCompanyId && supplier.profileId ? <Link href={appRoutes.network.company(supplier.networkCompanyId)}
                    className="mt-1 inline-block text-xs font-semibold text-[#175640] hover:underline">Profilo nel Network</Link> : null}
                  {supplier.tags.length ? <p className="mt-1 break-words text-xs text-[var(--text-secondary)]">Gruppi: {supplier.tags.join(" · ")}</p> : null}
                  {supplier.active ? <dl data-testid="supplier-book-reactivity" className="mt-2 flex flex-wrap gap-x-5 gap-y-2 text-xs tabular-nums">
                    <div><dt className="text-[var(--text-secondary)]">Risposte / inviate</dt>
                      <dd className="font-semibold text-[var(--brand-deep)]">{hasHistory ? relationship.responded + " / " + relationship.sent : "—"}</dd></div>
                    <div><dt className="text-[var(--text-secondary)]">Tempo medio osservato</dt>
                      <dd className="font-semibold text-[var(--brand-deep)]">{supplierResponseDuration(relationship.meanHours)}</dd></div>
                    {relationship.lastResponseAt ? <div><dt className="text-[var(--text-secondary)]">Ultima risposta osservata</dt>
                      <dd className="font-semibold text-[var(--brand-deep)]">{formatHubDate(relationship.lastResponseAt)}</dd></div> : null}
                  </dl> : null}
                  <div className="mt-3 min-w-0 border-t border-[var(--border)] pt-2" data-testid="supplier-book-contacts">
                    <h2 className="mb-1 text-xs font-semibold text-[var(--brand-deep)]">Referenti commerciali</h2>
                    {shown.length ? (
                      <ul className="space-y-0.5">
                        {shown.map((contact) => (
                          <li key={contact.id} className="min-w-0 break-words text-xs text-[var(--brand-deep)]">
                            <span className="font-semibold">{contact.full_name}</span>
                            {contact.role ? <span className="text-[var(--text-secondary)]"> · {contact.role}</span> : null}
                            {contact.email ? <> · <a href={"mailto:" + contact.email} className="text-[#175e43] underline-offset-2 hover:underline">{contact.email}</a></> : null}
                            {contact.phone ? <span className="text-[var(--text-secondary)]"> · {contact.phone}</span> : null}
                          </li>
                        ))}
                      </ul>
                    ) : supplier.networkChannel && supplier.fallbackEmail?.toLowerCase() === supplier.networkChannel.email.toLowerCase() ? null : (
                      // RFQHUB1E: the same address is shown once, as the Network channel below.
                      <p className="text-[11px] text-[var(--text-secondary)]">
                        {supplier.fallbackEmail ? "Email usata nelle richieste: " + supplier.fallbackEmail : contactsError ? "Contatti non verificabili." : "Nessun contatto salvato."}
                      </p>
                    )}
                    {hidden.length ? (
                      <details className="mt-0.5">
                        <summary className="cursor-pointer text-[11px] font-semibold text-[#2f5a45]">+{hidden.length} {hidden.length === 1 ? "altro contatto" : "altri contatti"}</summary>
                        <ul className="mt-0.5 space-y-0.5">
                          {hidden.map((contact) => (
                            <li key={contact.id} className="min-w-0 break-words text-xs text-[var(--brand-deep)]">
                              <span className="font-semibold">{contact.full_name}</span>
                              {contact.role ? <span className="text-[var(--text-secondary)]"> · {contact.role}</span> : null}
                              {contact.email ? <> · <a href={"mailto:" + contact.email} className="text-[#175e43] hover:underline">{contact.email}</a></> : null}
                            </li>
                          ))}
                        </ul>
                      </details>
                    ) : null}
                    {supplier.networkChannel ? (
                      <p className="mt-0.5 min-w-0 break-words text-[11px] text-[var(--text-secondary)]" data-testid="supplier-book-network-channel">
                        Dal Network: {supplier.networkChannel.displayName ? supplier.networkChannel.displayName + " · " : ""}
                        <a href={"mailto:" + supplier.networkChannel.email} className="text-[#175e43] hover:underline">{supplier.networkChannel.email}</a>
                      </p>
                    ) : null}
                    {canWrite && supplier.linkSuggestion && supplier.profileId ? (
                      <div className="mt-1.5">
                        <SupplierLinkButton profileId={supplier.profileId}
                          networkCompanyId={supplier.linkSuggestion.networkCompanyId}
                          companyName={supplier.linkSuggestion.name} />
                      </div>
                    ) : null}
                    {canWrite && supplierBookCanAddContact(supplier) ? (
                      <div className="mt-1.5">
                        <SupplierContactForm supplierName={supplier.name}
                          networkCompanyId={supplier.companyId ? null : supplier.networkCompanyId}
                          companyId={supplier.companyId} />
                      </div>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <p className="px-1 text-[11px] text-[var(--text-secondary)]">
        I contatti restano nella tua azienda e compaiono nel passo «A chi lo chiedi» di ogni nuova richiesta. Gli indicatori si riferiscono alle richieste inviate da te per l’azienda selezionata e alle prime risposte osservate per richiesta; non sono valutazioni di affidabilità.
      </p>
    </div>
  );
}
