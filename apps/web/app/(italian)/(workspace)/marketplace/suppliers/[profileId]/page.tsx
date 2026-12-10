import Link from "next/link";

import { Rfqh11SupplierProfileEditor } from "@/components/rfqh11-supplier-profile-editor";
import { SupplierContactForm } from "@/components/supplier-contact-form";
import { canWriteWorkspace } from "@/lib/access-policy";
import { canWriteOffice } from "@/lib/office-profiles";
import { supplierRelationship, supplierResponseDuration, supplierHistoryCoverage } from "@/lib/supplier-relationship";
import { rfqHubReadComplete } from "@/lib/rfq-hub-operational";
import { formatHubDate, rfqOrderStatusLabel } from "@/lib/rfq-hub-overview";
import type { SupplierDetailData } from "@/lib/rfqh11-supplier";
import {
  supplierRequestHref,
  supplierRequestStatusLabel,
  type SupplierBookContact,
} from "@/lib/rfqhub-suppliers";
import { appRoutes } from "@/lib/routes";
import { privateNoIndexRobots } from "@/lib/seo";
import { createClient } from "@/lib/supabase/server";
import { getWorkspaceContext } from "@/lib/workspace-context";

export const dynamic = "force-dynamic";
export const metadata = { title: "Fornitore · Fornitori", robots: privateNoIndexRobots };

const PRICES_SHOWN = 8;

function euro(value: unknown, digits = 0): string {
  if (value === null || value === undefined || value === "") return "—";
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed.toLocaleString("it-IT", { minimumFractionDigits: digits, maximumFractionDigits: digits }) : "—";
}

/**
 * RFQHUB1D (founder decision, 18 Nov 2026): the supplier card in the same
 * style as Centro RFQ and Fornitori. Contacts first, then the requests that
 * were sent (plain Italian states), the prices received and private notes.
 * Read model: rfqh11_supplier_detail (owner-scoped); contacts from the
 * organization's Commerciale. Nothing is sent from here.
 */
export default async function SupplierDetailPage({ params }: { params: Promise<{ profileId: string }> }) {
  const { profileId } = await params;
  const context = await getWorkspaceContext();
  const canWrite = canWriteWorkspace(context.role) && canWriteOffice(context.role, context.businessRole, "purchasing");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("rfqh11_supplier_detail", { p_profile_id: profileId });
  const detail = data && typeof data === "object" && !Array.isArray(data) ? (data as SupplierDetailData) : null;
  const profile = detail?.profile;

  if (error || !profile || profile.organization_id !== context.organizationId) {
    return (
      <div className="mx-auto w-full max-w-[880px] space-y-3 pb-8">
        <Link href={appRoutes.rfqHub.suppliers} className="text-xs font-semibold text-[#2f5a45] hover:underline">← Fornitori</Link>
        <section className="rounded-xl border border-[#ead0cb] bg-[#fff7f5] p-5">
          <h1 className="text-lg font-bold text-[#5a2a24]">Fornitore non disponibile</h1>
          <p className="mt-1 text-sm text-[#66736e]">La scheda non esiste oppure non è nella tua rubrica.</p>
        </section>
      </div>
    );
  }

  const name = profile.display_name || profile.email || "Fornitore";
  const summary = detail?.summary ?? {};
  const historyRows = Array.isArray(detail?.rfq_history) ? detail.rfq_history : [];
  const historyComplete = detail?.contract === "RFQH11-supplier-detail-v1" &&
    Array.isArray(detail.rfq_history) && supplierHistoryCoverage(historyRows, summary.rfq_count);
  const relationship = supplierRelationship(historyRows, historyComplete);
  // Prefer evidence of dispatch when multiple recipient records share a request.
  const historyByRfq = new Map<string, typeof historyRows[number]>();
  for (const item of historyRows) {
    const previous = historyByRfq.get(item.rfq_id);
    if (!previous || (!previous.sent_at && item.sent_at)) historyByRfq.set(item.rfq_id, item);
  }
  const history = [...historyByRfq.values()];
  const submitted = new Set(historyRows.filter(item => item.sent_at && item.quote?.submitted_at &&
    ["submitted", "superseded"].includes(item.quote.status)).map(item => item.rfq_id)).size;
  const drafts = history.filter(item => !item.sent_at && item.supplier_status === "draft").length;
  const priceHistory = Array.isArray(detail?.price_history) ? detail.price_history : [];
  const prices = priceHistory.slice(0, PRICES_SHOWN);

  // Contacts: the organization's Commerciale company for this supplier.
  const companyFilter = [
    profile.supplier_company_id ? "id.eq." + profile.supplier_company_id : null,
    profile.supplier_network_company_id ? "network_company_id.eq." + profile.supplier_network_company_id : null,
  ].filter(Boolean).join(",");
  let companyId: string | null = profile.supplier_company_id;
  let contacts: SupplierBookContact[] = [];
  let contactsComplete = true;
  if (companyFilter) {
    const companyResult = await supabase.from("companies")
      .select("id", { count: "exact" })
      .eq("organization_id", context.organizationId)
      .or(companyFilter)
      .limit(5);
    contactsComplete = rfqHubReadComplete(companyResult);
    const ids = (companyResult.data ?? []).map((row) => row.id as string);
    companyId = companyId ?? ids[0] ?? null;
    if (ids.length) {
      const contactResult = await supabase.from("contacts")
        .select("id,company_id,full_name,email,phone,role", { count: "exact" })
        .eq("organization_id", context.organizationId)
        .in("company_id", ids)
        .order("full_name", { ascending: true })
        .limit(100);
      contactsComplete &&= rfqHubReadComplete(contactResult);
      contacts = (contactResult.data ?? []) as SupplierBookContact[];
    }
  }

  const facts = profile.supplier_network_company_id
    ? "Relazione privata collegata al Network"
    : "Relazione privata nella rubrica acquisti";
  const metrics = [
    { label: "Richieste inviate", value: relationship.sent ?? "—" },
    { label: "Risposte registrate", value: relationship.responded ?? "—" },
    { label: "Tempo medio osservato", value: supplierResponseDuration(relationship.meanHours) },
    { label: "Richieste con offerte nello storico", value: submitted },
  ];

  return (
    <div className="mx-auto w-full min-w-0 max-w-[1180px] space-y-4 pb-8" data-testid="supplier-card">
      <Link href={appRoutes.rfqHub.suppliers} className="text-xs font-semibold text-[#2f5a45] hover:underline">← Fornitori</Link>

      <header className="flex flex-wrap items-start justify-between gap-x-5 gap-y-2 border-b border-[var(--border)] pb-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--brand-primary)]">Fornitore</p>
          <h1 className="mt-0.5 flex flex-wrap items-center gap-2 text-xl font-bold tracking-tight sm:text-3xl text-[var(--brand-deep)]">
            <span className="min-w-0 break-words">{name}</span>
            {profile.preferred ? <span className="rounded-full bg-[#fff6dc] px-2 py-0.5 text-[11px] font-bold text-[#7a4d0e]">★ Preferito</span> : null}
          </h1>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]" data-testid="supplier-card-facts">{facts}</p>
          {drafts > 0 ? (
            <p className="text-[11px] text-[var(--text-secondary)]">Nello storico visualizzato: {drafts} {drafts === 1 ? "bozza non inviata" : "bozze non inviate"}.</p>
          ) : null}
        </div>
        <span className="flex flex-wrap items-center gap-1.5">
          {canWrite && profile.supplier_network_company_id ? (
            <Link href={supplierRequestHref(profile.supplier_network_company_id)}
              className="inline-flex min-h-11 items-center rounded-lg bg-[#175640] px-3 text-sm font-semibold text-white hover:bg-[#104632] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#175640]">
              Chiedi un&apos;offerta
            </Link>
          ) : null}
          {profile.supplier_network_company_id ? (
            <Link href={appRoutes.network.company(profile.supplier_network_company_id)}
              className="app-secondary inline-flex min-h-10 items-center rounded-lg px-3 text-xs font-bold">
              Profilo nel Network
            </Link>
          ) : null}
        </span>
      </header>

      <section aria-labelledby="supplier-relationship" data-testid="supplier-card-reactivity" className="min-w-0 rounded-xl border border-[var(--border)] bg-white p-3 sm:p-5">
        <h2 id="supplier-relationship" className="text-sm font-semibold text-[var(--brand-deep)]">Relazione commerciale</h2>
        <dl className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
          {metrics.map(metric => <div key={metric.label} className="min-w-0">
            <dt className="text-xs leading-4 text-[var(--text-secondary)]">{metric.label}</dt>
            <dd className="mt-1 text-xl font-semibold tabular-nums text-[var(--brand-deep)]">{metric.value}</dd>
          </div>)}
        </dl>
        <p className="mt-2 text-xs leading-5 text-[var(--text-secondary)]">Richieste effettivamente inviate da te per questa azienda. Le risposte e i tempi sono osservazioni storiche, non un giudizio di affidabilità.</p>
        {relationship.sent === null ? <p role="status" className="mt-1 text-xs text-[var(--text-secondary)]">Storico completo non verificabile: indicatori globali non disponibili. Sono mostrate fino a 50 righe di richieste.</p> : null}
        {relationship.lastResponseAt ? <p className="mt-1 text-xs text-[var(--text-secondary)]">Ultima risposta osservata: {formatHubDate(relationship.lastResponseAt)}</p> : null}
      </section>

      <section aria-labelledby="supplier-contacts" className="rounded-xl border border-[var(--border)] bg-white p-3 sm:p-4" data-testid="supplier-card-contacts">
        <h2 id="supplier-contacts" className="text-sm font-bold text-[var(--brand-deep)]">Referenti commerciali</h2>
        {!contactsComplete ? <p role="status" className="mt-1 text-xs text-[var(--text-secondary)]">I contatti potrebbero essere incompleti.</p> : null}
        {contacts.length ? (
          <ul className="mt-1.5 space-y-1">
            {contacts.map((contact) => (
              <li key={contact.id} className="min-w-0 break-words text-xs text-[var(--brand-deep)]">
                <span className="font-semibold">{contact.full_name}</span>
                {contact.role ? <span className="text-[var(--text-secondary)]"> · {contact.role}</span> : null}
                {contact.email ? <> · <a href={"mailto:" + contact.email} className="text-[#175e43] hover:underline">{contact.email}</a></> : null}
                {contact.phone ? <span className="text-[var(--text-secondary)]"> · {contact.phone}</span> : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            {profile.email ? "Email usata nelle richieste: " + profile.email : contactsComplete ? "Nessun contatto salvato." : "Contatti non verificabili."}
          </p>
        )}
        {canWrite && (companyId || profile.supplier_network_company_id) ? (
          <div className="mt-2">
            <SupplierContactForm supplierName={name}
              networkCompanyId={companyId ? null : profile.supplier_network_company_id}
              companyId={companyId} />
          </div>
        ) : null}
      </section>

      <section aria-labelledby="supplier-requests" className="rounded-xl border border-[var(--border)] bg-white p-3 sm:p-4" data-testid="supplier-card-requests">
        <h2 id="supplier-requests" className="text-sm font-bold text-[var(--brand-deep)]">Storico richieste e offerte</h2>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">Ultime richieste disponibili, fino a 50 righe. Le bozze e le risposte negative restano distinte dalle offerte.</p>
        {history.length ? (
          <ul className="mt-1 divide-y divide-[var(--border)]">
            {history.map((item) => (
              <li key={item.rfq_id} className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2">
                <Link href={appRoutes.rfqHub.campaign(item.rfq_id)} className="min-w-0 flex-1">
                  <span className="block break-words text-sm font-semibold text-[var(--brand-deep)] hover:underline">{item.rfq_title || "Richiesta"}</span>
                  <span className="text-[11px] text-[var(--text-secondary)]">
                    {item.sent_at ? "inviata il " + formatHubDate(item.sent_at) : "creata il " + formatHubDate(item.rfq_created_at)}
                    {item.quote?.status === "declined" ? " · offerta declinata" : item.quote?.submitted_at && ["submitted", "superseded"].includes(item.quote.status)
                      ? " · offerta ricevuta" + (item.quote.revision_no > 1 ? " rev. " + item.quote.revision_no : "")
                        + (item.quote.lead_time_days !== null ? " · consegna proposta in " + item.quote.lead_time_days + " gg" : "") : ""}
                    {item.purchase_order ? " · ordine " + item.purchase_order.ref + " (" + rfqOrderStatusLabel(item.purchase_order.status).toLowerCase() + ")"
                      + " · € " + euro(item.purchase_order.total_eur) : ""}
                  </span>
                </Link>
                <span className="rounded-full bg-[#eef2f0] px-2 py-0.5 text-[11px] font-semibold text-[#3f544a]">{supplierRequestStatusLabel(item.supplier_status)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-xs text-[var(--text-secondary)]">{historyComplete ? "Nessuna richiesta finora." : "Storico non verificabile."}</p>
        )}
      </section>

      <section aria-labelledby="supplier-prices" className="rounded-xl border border-[var(--border)] bg-white p-3 sm:p-4" data-testid="supplier-card-prices">
        <h2 id="supplier-prices" className="text-sm font-bold text-[var(--brand-deep)]">Prezzi ricevuti</h2>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">Prezzi storici documentati, non quotazioni attuali. Ultime {PRICES_SHOWN} righe disponibili.</p>
        {prices.length ? (
          <ul className="mt-1 divide-y divide-[var(--border)]">
            {prices.map((price) => (
              <li key={price.quote_id + ":" + price.line_position} className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-1.5 text-xs">
                <span className="min-w-0 flex-1">
                  <span className="font-semibold text-[var(--brand-deep)]">{price.description}</span>
                  <span className="text-[var(--text-secondary)]">
                    {[price.standard_code, price.grade_code].filter(Boolean).length ? " · " + [price.standard_code, price.grade_code].filter(Boolean).join(" ") : ""}
                    {" · " + formatHubDate(price.submitted_at)}
                  </span>
                </span>
                <span className="font-bold text-[#175640]">{price.eur_t !== null ? "€ " + euro(price.eur_t) + "/t" : "—"}{price.eur_m !== null ? <span className="ml-2 font-normal text-[var(--text-secondary)]">€ {euro(price.eur_m, 2)}/m</span> : null}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-xs text-[var(--text-secondary)]">Nessun prezzo ricevuto finora.</p>
        )}
      </section>

      {canWrite ? (
        <Rfqh11SupplierProfileEditor profileId={profile.id} preferred={profile.preferred} tags={profile.tags} notes={profile.notes} />
      ) : null}

      <p className="px-1 text-[11px] text-[var(--text-secondary)]">
        {profile.supplier_network_company_id ? "Collegata al profilo nel Network. La rubrica conserva il link, non duplica il profilo Network." : "Fornitore non collegato al Network. I contatti e lo storico restano nella tua rubrica privata."}
      </p>
    </div>
  );
}
