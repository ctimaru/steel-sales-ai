import Link from "next/link";
import { CompanyDescriptionAssistant } from "@/components/company-description-assistant";
import { CompanyIdentityCorrections } from "@/components/company-identity-corrections";
import { getIdentityCorrectionReview } from "@/lib/network-identity-corrections";
import { identityCorrectionAction } from "./identity-actions";
import { CompanyIndustrialAssistant } from "@/components/company-industrial-assistant";
import { CompanyProfileVisibility } from "@/components/company-profile-visibility";
import { CompanyRoleSummary } from "@/components/company-role-summary";
import { CompanyWorkspaceNavigation } from "@/components/company-workspace-navigation";
import { CompanyProductCatalog } from "@/components/company-product-catalog";
import { CompanyCatalogueWorkspace } from "@/components/company-catalogue-workspace";
import { CompanyIndustrialFootprint, IndustrialRoleMark } from "@/components/company-industrial-footprint";
import { CompanyMarkets, CompanyCertifications, CertificationVerificationBadge, companyRelationSource } from "@/components/company-markets-certifications";
import { NetworkInventoryManager } from "@/components/network-inventory-manager";
import { getManagedNetworkInventory } from "@/lib/network-stock";
import { buildCompanyRoleOverview } from "@/lib/company-role-overview";
import { getCompanyEditorPriorities, prioritizeCompanyEditorItems, getCompanyEditorCopy, getCompanyDeclaredActivities } from "@/lib/company-role-editor-priority";
import { redirect } from "next/navigation";

import {
  archiveManagedFacility,
  archiveManagedPublicContact,
  decideManagedCompanyDescription,
  decideManagedCompanyIndustrialData,
  removeManagedCertification,
  removeManagedCompanyLogo,
  removeManagedProductDimensionScope,
  setInquiryPreferences,
  setManagedCompanyMarket,
  setManagedCompanyProduct,
  setManagedCompanyRole,
  setManagedCompanySubtype,
  setManagedFacilityCapability,
  setManagedProductGradeScope,
  setManagedProductStandardScope,
  updateManagedNetworkProfile,
  uploadManagedCompanyLogo,
  upsertManagedCertification,
  upsertManagedProductDimensionScope,
  upsertManagedFacility,
  upsertManagedPublicContact,
} from "@/app/(workspace)/network/actions";
import {
  getManagedNetworkCompany,
  getManagedNetworkProfileState,
  getNetworkCompanyLogoUrl,
  type ManagedProfileRelationMeta,
} from "@/lib/network";
import { isNetworkFrontendEnabled } from "@/lib/network-flags";
import { networkLabelIt } from "@/lib/network-taxonomy-it";
import { companyDescriptionHash, getCompanyDescriptionReview, unavailableDescriptionReview } from "@/lib/network-description-assistant";
import { getCompanyIndustrialReview, unavailableIndustrialReview } from "@/lib/network-industrial-assistant";
import { NetworkWorkspaceLink } from "@/components/network-directory-return";
import { requireWorkspaceAdmin } from "@/lib/workspace-context";
import { getCompanyProfileAccess } from "@/lib/company-profile-access";
import { companyContactPublication } from "@/lib/company-contact-publication";

const inputClass =
  "mt-2 h-11 w-full rounded-xl border border-[#d7dfdb] bg-white px-3 text-sm text-[#2d3934] outline-none transition focus:border-[#86a99e] focus:ring-2 focus:ring-[#e5efeb]";
const textareaClass =
  "mt-2 w-full rounded-xl border border-[#d7dfdb] bg-white px-3 py-3 text-sm leading-6 text-[#2d3934] outline-none transition focus:border-[#86a99e] focus:ring-2 focus:ring-[#e5efeb]";
const primaryButton =
  "inline-flex h-10 items-center justify-center rounded-xl bg-[#1a5144] px-4 text-sm font-semibold text-white transition hover:bg-[#226657]";
const secondaryButton =
  "inline-flex h-10 items-center justify-center rounded-xl border border-[#d7dfdb] bg-white px-4 text-sm font-semibold text-[#43524c] transition hover:border-[#b8d2c8] hover:bg-[#f3f6f4] hover:text-[#1a5144]";
const dangerButton =
  "inline-flex h-9 items-center justify-center rounded-xl border border-rose-200 bg-white px-3 text-xs font-semibold text-rose-700 transition hover:bg-rose-50";

const relationshipLabels: Record<string, string> = {
  produces: "Produce",
  distributes: "Distribuisce",
  stocks: "Tiene a stock",
  processes: "Lavora / trasforma",
  uses: "Utilizza",
};

const contactTypeLabels: Record<string, string> = {
  general: "Generale",
  sales: "Commerciale",
  purchasing: "Acquisti",
  technical: "Tecnico",
  quality: "Qualità",
  logistics: "Logistica",
};

function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <label className="text-xs font-bold uppercase tracking-[0.12em] text-[#87938e]">
      {children}
    </label>
  );
}

function SectionHeader({
  id,
  eyebrow,
  title,
  description,
}: {
  id: string;
  eyebrow: string;
  title: string;
  description: string;
}) {
  return (
    <div id={id} className="uxf2-section-header scroll-mt-28">
      <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#1a5144]">{eyebrow}</p>
      <h2 className="mt-1 text-base font-semibold leading-6 text-[#1d2824] sm:text-lg">{title}</h2>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-[#66736e]">{description}</p>
    </div>
  );
}

function ProvenanceBadge({
  item,
}: {
  item: Pick<ManagedProfileRelationMeta, "ownership_type" | "source_type" | "review_state">;
}) {
  const managed = item.ownership_type === "company_managed";
  return (
    <span
      className={
        "rounded-full px-2.5 py-1 text-[11px] font-semibold " +
        (managed
          ? "bg-[#edf5f2] text-[#1a5144]"
          : item.ownership_type === "platform_verified"
            ? "bg-emerald-50 text-emerald-700"
            : "bg-[#ecefed] text-[#66736e]")
      }
    >
      {item.ownership_type === "platform_verified"
        ? "Platform verified"
        : managed
          ? "Dichiarato dall'azienda"
          : item.source_type === "public_web"
            ? "Da fonte pubblica"
            : "Curato dalla piattaforma"}
    </span>
  );
}

function VerificationBadge({ status }: { status: string }) {
  const verified = status === "verified";
  return (
    <span
      className={
        "rounded-full px-2.5 py-1 text-[11px] font-semibold " +
        (verified
          ? "bg-emerald-50 text-emerald-700"
          : status === "pending"
            ? "bg-amber-50 text-amber-800"
            : "bg-[#ecefed] text-[#66736e]")
      }
    >
      {verified ? "Verificato" : status === "pending" ? "Verifica in corso" : "Non verificato"}
    </span>
  );
}

const technicalDimensionLabels: Record<string, string> = {
  outer_diameter: "Diametro esterno",
  width: "Larghezza",
  height: "Altezza",
  wall_thickness: "Spessore parete",
  length: "Lunghezza",
};

function ScopeProvenanceBadge({
  kind,
}: {
  kind: "platform_verified" | "company_declared" | "public_web" | "platform_curated";
}) {
  return (
    <span
      className={
        "rounded-full px-2.5 py-1 text-[11px] font-semibold " +
        (kind === "platform_verified"
          ? "bg-emerald-50 text-emerald-700"
          : kind === "company_declared"
            ? "bg-[#edf5f2] text-[#1a5144]"
            : kind === "public_web"
              ? "bg-[#ecefed] text-[#66736e]"
              : "bg-violet-50 text-violet-700")
      }
    >
      {kind === "platform_verified"
        ? "Platform verified"
        : kind === "company_declared"
          ? "Dichiarato dall'azienda"
          : kind === "public_web"
            ? "Da fonte pubblica"
            : "Curato dalla piattaforma"}
    </span>
  );
}

export default async function ManagedNetworkProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; message?: string; identityBefore?: string }>;
}) {
  if (!isNetworkFrontendEnabled()) redirect("/dashboard");

  const { error, message, identityBefore } = await searchParams;
  const context = await requireWorkspaceAdmin();
  const managed = await getManagedNetworkCompany();

  if (!managed || managed.organization_id !== context.organizationId) {
    return (
      <div className="mx-auto max-w-5xl space-y-6">
        <NetworkWorkspaceLink href="/network" className="text-sm font-semibold text-[#66736e] hover:text-[#1d2824]">
          ← Torna alla ricerca
        </NetworkWorkspaceLink>
        <section className="rounded-3xl border border-[#dce2df] bg-white p-8 text-center shadow-sm">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#1a5144]">Il mio profilo Network</p>
          <h1 className="mt-2 text-2xl font-semibold text-[#1d2824]">Nessun profilo azienda gestibile</h1>
          <p className="mx-auto mt-3 max-w-2xl text-sm leading-6 text-[#66736e]">
            La gestione è disponibile per gli amministratori dopo l’approvazione della richiesta di
            rivendicazione. Cerca la tua azienda per richiederla o controllare il profilo già presente.
          </p>
          <Link href="/network" className={"mt-5 " + primaryButton}>
            Cerca la tua azienda
          </Link>
        </section>
      </div>
    );
  }

  const [state, profileAccess, inventory, descriptionReview, industrialReview, identityReview] = await Promise.all([
    getManagedNetworkProfileState(managed.network_company_id),
    getCompanyProfileAccess(managed.organization_id),
    getManagedNetworkInventory(managed.organization_id, managed.network_company_id),
    getCompanyDescriptionReview(context.organizationId, managed.network_company_id),
    getCompanyIndustrialReview(context.organizationId, managed.network_company_id),
    getIdentityCorrectionReview(context.organizationId, managed.network_company_id, identityBefore),
  ]);

  if (!state) redirect("/network?error=Profilo%20gestito%20non%20disponibile");

  const companyId = managed.network_company_id;
  const inquiryPreferences = profileAccess.preferences;
  const enrichmentReview = industrialReview ?? unavailableIndustrialReview(companyId);
  const descriptionHash = companyDescriptionHash(state.company.description);
  const roleKeys = new Set(state.roles.map((item) => item.key));
  const availableSubtypes = state.taxonomy.subtypes.filter((item) => roleKeys.has(item.role_key));
  const completeness = state.completeness.sections;
  const logoUrl = getNetworkCompanyLogoUrl(
    state.company.logo_path,
    state.company.logo_updated_at,
  );

  const companyName = state.company.trading_name || state.company.legal_name;
  const primaryRole = state.roles.find((role) => role.is_primary)?.name;
  const initials = companyName.trim().split(/\s+/).slice(0, 2).map((word) => word[0]?.toUpperCase()).join("") || "SS";
  const publicationStatus = state.company.publication_status;
  const publicationLabel = publicationStatus === "published" ? "Pubblicato nel Network" : publicationStatus === "pending_review" ? "In attesa di revisione" : publicationStatus === "draft" ? "Bozza" : "Non pubblicato";
  const checklist = [
    { label: "Identità aziendale", id: "overview", done: completeness.identity },
    { label: "Prodotti", id: "products", done: completeness.products },
    { label: "Sedi operative", id: "facilities", done: completeness.facilities },
    { label: "Capacità industriali", id: "facilities", done: completeness.capabilities },
    { label: "Mercati e settori", id: "markets", done: completeness.markets },
    { label: "Certificazioni", id: "certifications", done: completeness.certifications },
    { label: "Disponibilità alle richieste", id: "inquiries", done: completeness.inquiry_readiness },
  ];

  const editorPriorities = getCompanyEditorPriorities(state.roles);
  const editorCopy = getCompanyEditorCopy(state.roles);
  const declaredActivities = getCompanyDeclaredActivities(state.roles);
  const editorProducts = editorPriorities.primaryRole
    ? prioritizeCompanyEditorItems(state.products, editorPriorities.productRelationships, (item) => item.relationship_type)
    : state.products;
  const editorFacilities = editorPriorities.primaryRole
    ? prioritizeCompanyEditorItems(state.facilities, editorPriorities.facilityTypes, (item) => item.facility_type)
    : state.facilities;
  const editorContacts = editorPriorities.primaryRole
    ? prioritizeCompanyEditorItems(state.contacts, editorPriorities.contactTypes, (item) => item.contact_type)
    : state.contacts;
  const catalogueEditor = (
    <CompanyCatalogueWorkspace
      key={"catalogues:" + context.organizationId + ":" + companyId}
      companyId={companyId} companyName={companyName}
    />
  );

  const roleOverview = buildCompanyRoleOverview({
    roles: state.roles,
    products: state.products,
    facilities: state.facilities,
    markets: state.markets,
    certifications: state.certifications,
    contacts: state.contacts,
    inventory,
  });
  const actionSections = roleOverview.actions.map((action) => action.href.slice(1));
  const prioritizedChecklist = [...checklist].sort((a, b) => {
    const priority = (id: string) => {
      const index = actionSections.indexOf(id);
      return index < 0 ? 99 : index;
    };
    return priority(a.id) - priority(b.id);
  });

  const summary = (
    <section id="summary" className="min-w-0 space-y-3" aria-label="Riepilogo azienda">
      <CompanyRoleSummary overview={roleOverview} />

      <div className="grid min-w-0 gap-3 md:grid-cols-2">
        <div className="min-w-0 rounded-xl border border-[#dce2df] bg-white p-3 sm:p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold text-[#1d2824]">Completezza profilo</h2>
            <p className="text-lg font-semibold tabular-nums text-[#1a5144]">{state.completeness.percentage}%</p>
          </div>
          <progress aria-label="Completezza profilo" value={state.completeness.percentage} max={100} className="mt-2 h-1.5 w-full overflow-hidden rounded-full accent-[#1a5144]" />
          <p className="mt-2 text-xs leading-5 text-[#66736e]">
            {state.completeness.passed_sections}/{state.completeness.total_sections} sezioni generali complete. Non è un punteggio di affidabilità.
          </p>
        </div>
        <div className="min-w-0 rounded-xl border border-[#dce2df] bg-white p-3 sm:p-4">
          <h2 className="text-sm font-semibold text-[#1d2824]">Richieste dal Network</h2>
          <p className="mt-1 text-sm font-medium text-[#1a5144]">
            {inquiryPreferences
              ? (inquiryPreferences.inquiries_enabled ? "Inquiry abilitate" : "Inquiry disabilitate")
              : profileAccess.inquiries === "pro_required" ? "Funzione Network PRO" : "Stato non disponibile"}
          </p>
          <p className="mt-1 text-xs leading-5 text-[#66736e]">
            {inquiryPreferences
              ? "Preferenza di contatto, distinta dalla pubblicazione del profilo."
              : "La gestione del profilo resta disponibile."}
          </p>
          <a href="#inquiries" className="mt-1 inline-block text-xs font-semibold text-[#1a5144] underline underline-offset-2">Gestisci preferenze</a>
        </div>
      </div>

      <div className="min-w-0 rounded-xl border border-[#dce2df] bg-white p-3 sm:p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold text-[#1d2824]">Completa il tuo profilo</h2>
          <p className="text-xs text-[#66736e]">Sezioni prioritarie in base all'attività · tutte accessibili</p>
        </div>
        <div className="mt-2 grid min-w-0 gap-1 sm:grid-cols-2">
          {prioritizedChecklist.map((item) => (
            <a key={item.label} href={"#" + item.id} className="flex min-h-11 min-w-0 items-center gap-2 rounded-lg px-2 py-2 text-xs sm:min-h-9 hover:bg-[#f3f6f4] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1a5144]">
              <span aria-hidden="true" className={"flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[11px] " + (item.done ? "border-[#bbd9cd] bg-[#e7f3ed] text-[#1a5144]" : "border-[#dce2df] text-[#66736e]")}>{item.done ? "✓" : "○"}</span>
              <span className="min-w-0 flex-1 font-medium text-[#34453e]">{item.label}</span>
              <span className="shrink-0 text-[11px] text-[#66736e]">{item.done ? "Completo" : "Da completare"}</span>
            </a>
          ))}
        </div>
      </div>
    </section>
  );

  return (
    <div className="uxf2-dense-page mx-auto max-w-[1280px] min-w-0 space-y-4 pb-16">
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <NetworkWorkspaceLink href="/network" className="font-semibold text-[#52645b] hover:text-[#1a5144]">← Torna alla ricerca</NetworkWorkspaceLink>
        <Link href="/network/start" className="font-semibold text-[#52645b] hover:text-[#1a5144]">Il mio percorso →</Link>
      </div>

      {error ? <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800">{error}</div> : null}
      {message ? <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">{message}</div> : null}

      <header className="overflow-hidden rounded-2xl border border-[#dce2df] bg-white shadow-sm">
        <div className="flex items-center justify-between gap-3 bg-[#153e35] px-4 py-3 text-white sm:px-6">
          <p className="text-xs font-semibold uppercase tracking-wider">Il mio profilo Network</p>
          <span className="text-right text-xs text-[#d2e5dd]">{publicationLabel}</span>
        </div>
        <div className="flex flex-col gap-4 p-4 sm:p-6 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex min-w-0 items-start gap-4 sm:items-center">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#dce2df] bg-[#edf5f2] sm:h-20 sm:w-20">
              {logoUrl ? <img src={logoUrl} alt={"Logo " + companyName} className="h-full w-full object-contain p-1" /> : <span aria-hidden="true" className="text-2xl font-semibold text-[#1a5144]">{initials}</span>}
            </div>
            <div className="min-w-0">
              <h1 className="break-words text-xl font-semibold tracking-tight text-[#1d2824] sm:text-2xl">{companyName}</h1>
              {state.company.trading_name && state.company.trading_name !== state.company.legal_name ? <p className="mt-1 break-words text-xs text-[#66736e]">{state.company.legal_name}</p> : null}
              <p className="mt-1 text-sm text-[#66736e]">{[state.company.country_code, primaryRole].filter(Boolean).join(" · ")}</p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-[#edf1ee] px-2.5 py-1 text-xs font-semibold text-[#52645b]">{({ claimed: "Profilo rivendicato", unclaimed: "Profilo non rivendicato", revoked: "Rivendicazione revocata" } as Record<string, string>)[state.company.claimed_status] ?? "Stato rivendicazione: " + state.company.claimed_status}</span>
                <VerificationBadge status={state.company.verification_status} />
              </div>
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            {publicationStatus === "published" ? <Link href={"/network/" + companyId} className={primaryButton + " max-w-full text-center"}>Vedi profilo nel Network</Link> : <span className="flex min-h-10 items-center text-sm font-medium text-[#52645b]">Scheda non ancora pubblicata</span>}
            <a href="#products-catalogues" className={secondaryButton + " max-w-full text-center"}>Cataloghi tecnici</a>
          </div>
        </div>
      </header>

      <CompanyProfileVisibility publicationStatus={publicationStatus} audience={profileAccess.audience} />

      <CompanyWorkspaceNavigation panels={{
        summary,
        overview: (
          <section className="space-y-5 rounded-3xl border border-[#dce2df] bg-white p-4 sm:p-8">
        <SectionHeader
          id="overview"
          eyebrow="01 · Identità"
          title="Identità commerciale"
          description="I dati legali restano governati dalla piattaforma. Qui puoi gestire la presentazione commerciale del profilo."
        />

        <div className="grid gap-5 rounded-2xl border border-[#dfe7f1] bg-[#fafbfa] p-5 lg:grid-cols-[180px_1fr] lg:items-center">
          <div className="flex h-36 w-full items-center justify-center overflow-hidden rounded-2xl border border-[#d7dfdb] bg-white">
            {logoUrl ? (
              <img
                src={logoUrl}
                alt={"Logo " + (state.company.trading_name || state.company.legal_name)}
                className="max-h-28 max-w-[140px] object-contain"
              />
            ) : (
              <div className="flex h-20 w-20 items-center justify-center rounded-2xl bg-[#edf5f2] text-2xl font-bold text-[#1a5144]">
                {(state.company.trading_name || state.company.legal_name)
                  .split(/\\s+/)
                  .filter(Boolean)
                  .slice(0, 2)
                  .map((part) => part[0]?.toUpperCase())
                  .join("") || "SS"}
              </div>
            )}
          </div>

          <div>
            <h3 className="font-semibold text-[#34445c]">Logo aziendale</h3>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-[#718197]">
              PNG, JPEG o WebP fino a 2 MB. Il logo compare nella scheda Network PRO dell’azienda pubblicata e non modifica lo stato di verifica.
            </p>
            <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
              <form action={uploadManagedCompanyLogo} className="flex flex-1 flex-col gap-3 sm:flex-row sm:items-end">
                <input type="hidden" name="network_company_id" value={companyId} />
                <div className="min-w-0 flex-1">
                  <FieldLabel>File logo</FieldLabel>
                  <input
                    type="file"
                    name="logo"
                    accept="image/png,image/jpeg,image/webp"
                    required
                    className="mt-2 block w-full rounded-xl border border-[#d7dfdb] bg-white px-3 py-2 text-sm text-[#52637a] file:mr-3 file:rounded-lg file:border-0 file:bg-[#edf5f2] file:px-3 file:py-2 file:text-xs file:font-semibold file:text-[#1a5144]"
                  />
                </div>
                <button className={primaryButton}>Carica logo</button>
              </form>

              {state.company.logo_path ? (
                <form action={removeManagedCompanyLogo}>
                  <input type="hidden" name="network_company_id" value={companyId} />
                  <input type="hidden" name="logo_path" value={state.company.logo_path} />
                  <button className={dangerButton}>Rimuovi logo</button>
                </form>
              ) : null}
            </div>
          </div>
        </div>

        <div className="grid gap-4 rounded-2xl border border-[#e6ebe8] bg-[#fafbfd] p-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wide text-[#96a3b4]">Ragione sociale</p>
            <p className="mt-1 text-sm font-semibold text-[#34445c]">{state.company.legal_name}</p>
          </div>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wide text-[#96a3b4]">Paese</p>
            <p className="mt-1 text-sm font-semibold text-[#34445c]">{state.company.country_code}</p>
          </div>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wide text-[#96a3b4]">P. IVA</p>
            <p className="mt-1 text-sm font-semibold text-[#34445c]">{state.company.vat_id || "—"}</p>
          </div>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wide text-[#96a3b4]">Registration ID</p>
            <p className="mt-1 text-sm font-semibold text-[#34445c]">{state.company.registration_id || "—"}</p>
          </div>
        </div>

        <CompanyIdentityCorrections key={context.organizationId+":"+companyId} company={companyId} review={identityReview} action={identityCorrectionAction} />

        <form key={"overview:" + context.organizationId + ":" + companyId} action={updateManagedNetworkProfile} className="grid gap-5 lg:grid-cols-2" data-testid="company-overview-form">
          <input type="hidden" name="network_company_id" value={companyId} />
          <input type="hidden" name="expected_description_hash" value={descriptionHash} />
          <div>
            <FieldLabel>Nome commerciale</FieldLabel>
            <input name="trading_name" defaultValue={state.company.trading_name ?? ""} maxLength={255} className={inputClass} />
          </div>
          <div>
            <FieldLabel>Sito web</FieldLabel>
            <input name="website_url" defaultValue={state.company.website_url ?? ""} maxLength={500} className={inputClass} />
          </div>
          <div className="lg:col-span-2">
            <label htmlFor="company-description" className="text-xs font-bold uppercase tracking-[0.12em] text-[#87938e]">Descrizione azienda</label>
            <textarea key={descriptionHash} id="company-description" name="description" defaultValue={state.company.description ?? ""} maxLength={4000} rows={6} className={textareaClass} />
          </div>
          <div className="lg:col-span-2">
            <button className={primaryButton}>Salva overview</button>
          </div>
        </form>

        <CompanyDescriptionAssistant
          key={"description-assistant:" + context.organizationId + ":" + companyId}
          companyId={companyId}
          review={descriptionReview ?? unavailableDescriptionReview(companyId, state.company.description)}
          action={decideManagedCompanyDescription}
        />
      </section>
        ),
        positioning: (
          <section className="min-w-0 space-y-6 rounded-3xl border border-[#dce2df] bg-white p-3 sm:p-6 xl:p-8">
        <SectionHeader
          id="positioning"
          eyebrow="02 · Posizionamento"
          title="Tipologia e posizionamento"
          description="Definisci il ruolo dell'azienda nella filiera. Il ruolo principale guida la lettura del profilo, mentre ruoli secondari e sottotipi descrivono attività ibride."
        />

        <div>
          <h3 className="text-sm font-semibold text-[#34445c]">Ruoli aziendali</h3>
          <div className="mt-3 flex flex-wrap gap-2">
            {state.roles.map((role) => (
              <div key={role.id} data-testid="company-industrial-role" className="flex min-w-0 max-w-full flex-wrap items-center gap-3 rounded-2xl border border-[#dce2df] bg-[#fafbfa] p-3">
                <IndustrialRoleMark roleKey={role.key} />
                <div className="min-w-0 flex-1">
                  <p className="break-words text-sm font-semibold text-[#34445c]">
                    {role.name}{role.is_primary ? " · principale" : ""}
                  </p>
                  <div className="mt-1">
                    <ProvenanceBadge item={role} />
                  </div>
                </div>
                {!role.is_primary ? (
                  <div className="flex flex-wrap gap-1.5">
                    <form action={setManagedCompanyRole}>
                      <input type="hidden" name="network_company_id" value={companyId} />
                      <input type="hidden" name="role_key" value={role.key} />
                      <input type="hidden" name="enabled" value="true" />
                      <input type="hidden" name="is_primary" value="true" />
                      <button className="rounded-lg border border-[#d7dfdb] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#53657c]">
                        Rendi principale
                      </button>
                    </form>
                    <form action={setManagedCompanyRole}>
                      <input type="hidden" name="network_company_id" value={companyId} />
                      <input type="hidden" name="role_key" value={role.key} />
                      <input type="hidden" name="enabled" value="false" />
                      <input type="hidden" name="is_primary" value="false" />
                      <button className="rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-rose-700">Rimuovi</button>
                    </form>
                  </div>
                ) : null}
              </div>
            ))}
            {state.roles.length === 0 ? <p className="text-sm text-[#8a98aa]">Nessun ruolo definito.</p> : null}
          </div>

          <form action={setManagedCompanyRole} className="mt-4 flex flex-col gap-3 rounded-2xl border border-dashed border-[#cfdae8] bg-[#fafcff] p-4 sm:flex-row sm:items-end">
            <input type="hidden" name="network_company_id" value={companyId} />
            <input type="hidden" name="enabled" value="true" />
            <div className="min-w-0 flex-1">
              <FieldLabel>Aggiungi ruolo</FieldLabel>
              <select name="role_key" required className={inputClass}>
                <option value="">Seleziona ruolo</option>
                {state.taxonomy.roles.map((role) => (
                  <option key={role.key} value={role.key}>{role.name}</option>
                ))}
              </select>
            </div>
            <label className="flex h-11 items-center gap-2 rounded-xl border border-[#d7dfdb] bg-white px-3 text-sm text-[#53657c]">
              <input type="checkbox" name="is_primary" value="true" />
              Principale
            </label>
            <button className={primaryButton}>Aggiungi</button>
          </form>
        </div>

        <div className="border-t border-[#e6ebe8] pt-5">
          <h3 className="text-sm font-semibold text-[#34445c]">Sottotipi</h3>
          <div className="mt-3 flex flex-wrap gap-2">
            {state.subtypes.map((subtype) => (
              <div key={subtype.id} className="flex items-center gap-2 rounded-xl border border-[#dce2df] bg-white px-3 py-2">
                <div>
                  <p className="text-sm font-semibold text-[#43524c]">{subtype.name}</p>
                  <div className="mt-1"><ProvenanceBadge item={subtype} /></div>
                </div>
                <form action={setManagedCompanySubtype}>
                  <input type="hidden" name="network_company_id" value={companyId} />
                  <input type="hidden" name="subtype_key" value={subtype.key} />
                  <input type="hidden" name="enabled" value="false" />
                  <button className="ml-1 text-xs font-semibold text-rose-700">Rimuovi</button>
                </form>
              </div>
            ))}
            {state.subtypes.length === 0 ? <p className="text-sm text-[#8a98aa]">Nessun sottotipo definito.</p> : null}
          </div>

          <form action={setManagedCompanySubtype} className="mt-4 flex flex-col gap-3 rounded-2xl border border-dashed border-[#cfdae8] bg-[#fafcff] p-4 sm:flex-row sm:items-end">
            <input type="hidden" name="network_company_id" value={companyId} />
            <input type="hidden" name="enabled" value="true" />
            <div className="min-w-0 flex-1">
              <FieldLabel>Aggiungi sottotipo</FieldLabel>
              <select name="subtype_key" required className={inputClass}>
                <option value="">Seleziona sottotipo coerente con i ruoli</option>
                {availableSubtypes.map((subtype) => (
                  <option key={subtype.key} value={subtype.key}>{subtype.name}</option>
                ))}
              </select>
            </div>
            <button className={primaryButton}>Aggiungi</button>
          </form>
        </div>
      </section>
        ),
        products: (
          <section className="min-w-0 space-y-5 rounded-3xl border border-[#dce2df] bg-white p-3 sm:p-6 xl:p-8">
        <SectionHeader
          id="products"
          eyebrow="03 · Prodotti"
          title="Prodotti e cataloghi"
          description={editorCopy.productsIntro}
        />

        {declaredActivities.length > 1 ? (
          <div data-testid="company-hybrid-editor-guide" className="min-w-0 flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-lg border border-[#dce2df] bg-[#f7faf8] px-3 py-2 text-xs leading-5 text-[#52645b]">
            <span className="shrink-0 text-[11px] font-semibold uppercase tracking-wide text-[#1a5144]">Attività dichiarate</span>
            {declaredActivities.map((activity) => (
              <span key={activity.roleKey} className="max-w-full break-words rounded-md border border-[#dae5df] bg-white px-2 py-0.5 text-xs text-[#34453e]">
                {activity.roleName} · {relationshipLabels[activity.relationship]}{activity.isPrimary ? " (principale)" : ""}
              </span>
            ))}
            <span className="text-[11px]">Un solo modulo: scegli la relazione nel <a href="#products-add" className="font-semibold text-[#1a5144] underline underline-offset-2">modulo prodotto</a> per registrare anche le attività secondarie.</span>
          </div>
        ) : null}
        <CompanyIndustrialAssistant
          key={"industrial:" + context.organizationId + ":" + companyId + ":product"}
          companyId={companyId} kind="product" review={enrichmentReview} state={state}
          action={decideManagedCompanyIndustrialData}
        />
        <CompanyProductCatalog state={state} relationshipLabels={relationshipLabels} products={editorProducts} emptyMessage={editorCopy.productsEmpty} />
        {editorPriorities.catalogueFirst ? catalogueEditor : null}

        <div className="space-y-4">
          {editorProducts.map((product) => {
            const facility = state.facilities.find((item) => item.id === product.facility_id);
            const productStandards = state.technical_scope.standard_scopes.filter(
              (scope) => scope.company_product_id === product.id,
            );
            const productGrades = state.technical_scope.grade_scopes.filter(
              (scope) => scope.company_product_id === product.id,
            );
            const productDimensions = state.technical_scope.dimension_scopes.filter(
              (scope) => scope.company_product_id === product.id,
            );
            const selectedStandardIds = new Set(productStandards.map((scope) => scope.standard_id));
            const selectedGradeIds = new Set(productGrades.map((scope) => scope.material_grade_id));
            const availableStandards = state.technical_scope.taxonomy.standards.filter(
              (standard) =>
                standard.network_product_keys.includes(product.key) &&
                !selectedStandardIds.has(standard.id),
            );
            const availableGrades = state.technical_scope.taxonomy.grades.filter(
              (grade) =>
                selectedStandardIds.has(grade.standard_id) &&
                !selectedGradeIds.has(grade.material_grade_id),
            );
            const dimensionTypes =
              product.key === "tubes_pipes"
                ? ["outer_diameter", "wall_thickness", "length"]
                : product.key === "hollow_sections"
                  ? ["outer_diameter", "width", "height", "wall_thickness", "length"]
                  : [];
            const hasTechnicalScope =
              productStandards.length > 0 ||
              productGrades.length > 0 ||
              productDimensions.length > 0;

            return (
              <article key={product.id} id={"products-item-" + product.id} tabIndex={-1} className="min-w-0 scroll-mt-28 rounded-2xl border border-[#dfe7f1] bg-[#fafbfa] p-3 outline-offset-2 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-[#2f4059]">{product.name}</p>
                    <p className="mt-1 text-sm text-[#6f7f93]">
                      {relationshipLabels[product.relationship_type] || product.relationship_type}
                      {facility ? " · " + facility.name : " · intera azienda"}
                    </p>
                    <div className="mt-2"><ProvenanceBadge item={product} /></div>
                  </div>
                  <div className="text-right">
                    <form action={setManagedCompanyProduct}>
                      <input type="hidden" name="network_company_id" value={companyId} />
                      <input type="hidden" name="product_key" value={product.key} />
                      <input type="hidden" name="relationship_type" value={product.relationship_type} />
                      <input type="hidden" name="facility_id" value={product.facility_id ?? ""} />
                      <input type="hidden" name="enabled" value="false" />
                      <button className={dangerButton} disabled={hasTechnicalScope}>
                        Rimuovi prodotto
                      </button>
                    </form>
                    {hasTechnicalScope ? (
                      <p className="mt-1 max-w-48 text-[11px] leading-4 text-[#8a98aa]">
                        Rimuovi prima norme, gradi e range tecnici.
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="mt-5 border-t border-[#e5ecf5] pt-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#1a5144]">
                        Technical / Marketplace scope
                      </p>
                      <p className="mt-1 text-xs leading-5 text-[#718197]">
                        Dati tecnici dichiarati dall&apos;azienda e collegati alla Steel Knowledge canonica.
                      </p>
                    </div>
                    {availableStandards.length === 0 && productStandards.length === 0 ? (
                      <span className="rounded-full bg-[#ecefed] px-2.5 py-1 text-[11px] font-semibold text-[#718197]">
                        Catalogo tecnico non ancora disponibile
                      </span>
                    ) : null}
                  </div>

                  <div className="mt-4 grid gap-4 xl:grid-cols-3">
                    <div className="rounded-2xl border border-[#dce2df] bg-white p-4">
                      <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#87938e]">Norme</p>
                      <div className="mt-3 space-y-2">
                        {productStandards.map((scope) => (
                          <div key={scope.id} className="rounded-xl border border-[#e7edf5] p-3">
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="text-sm font-semibold text-[#43524c]">{scope.standard_code}</p>
                                <p className="mt-1 line-clamp-2 text-xs leading-5 text-[#7a899d]">{scope.standard_title}</p>
                              </div>
                              {scope.verification_status === "unverified" &&
                              !productGrades.some((grade) => grade.standard_id === scope.standard_id) ? (
                                <form action={setManagedProductStandardScope}>
                                  <input type="hidden" name="network_company_id" value={companyId} />
                                  <input type="hidden" name="company_product_id" value={product.id} />
                                  <input type="hidden" name="standard_id" value={scope.standard_id} />
                                  <input type="hidden" name="enabled" value="false" />
                                  <button className="text-xs font-semibold text-rose-700">Rimuovi</button>
                                </form>
                              ) : null}
                            </div>
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              <ScopeProvenanceBadge kind={scope.provenance_kind} />
                              <VerificationBadge status={scope.verification_status} />
                            </div>
                          </div>
                        ))}
                        {productStandards.length === 0 ? (
                          <p className="text-sm text-[#8a98aa]">Nessuna norma dichiarata.</p>
                        ) : null}
                      </div>
                      {availableStandards.length ? (
                        <form action={setManagedProductStandardScope} className="mt-3 space-y-3">
                          <input type="hidden" name="network_company_id" value={companyId} />
                          <input type="hidden" name="company_product_id" value={product.id} />
                          <input type="hidden" name="enabled" value="true" />
                          <select name="standard_id" required className={inputClass}>
                            <option value="">Aggiungi norma</option>
                            {availableStandards.map((standard) => (
                              <option key={standard.id} value={standard.id}>{standard.code}</option>
                            ))}
                          </select>
                          <button className={secondaryButton}>Aggiungi norma</button>
                        </form>
                      ) : null}
                    </div>

                    <div className="rounded-2xl border border-[#dce2df] bg-white p-4">
                      <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#87938e]">Gradi / materiali</p>
                      <div className="mt-3 space-y-2">
                        {productGrades.map((scope) => (
                          <div key={scope.id} className="rounded-xl border border-[#e7edf5] p-3">
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="text-sm font-semibold text-[#43524c]">{scope.designation}</p>
                                <p className="mt-1 text-xs text-[#7a899d]">
                                  {scope.standard_code}
                                  {scope.material_number ? " · " + scope.material_number : ""}
                                </p>
                              </div>
                              {scope.verification_status === "unverified" ? (
                                <form action={setManagedProductGradeScope}>
                                  <input type="hidden" name="network_company_id" value={companyId} />
                                  <input type="hidden" name="company_product_id" value={product.id} />
                                  <input type="hidden" name="standard_id" value={scope.standard_id} />
                                  <input type="hidden" name="material_grade_id" value={scope.material_grade_id} />
                                  <input type="hidden" name="enabled" value="false" />
                                  <button className="text-xs font-semibold text-rose-700">Rimuovi</button>
                                </form>
                              ) : null}
                            </div>
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              <ScopeProvenanceBadge kind={scope.provenance_kind} />
                              <VerificationBadge status={scope.verification_status} />
                            </div>
                          </div>
                        ))}
                        {productGrades.length === 0 ? (
                          <p className="text-sm text-[#8a98aa]">Nessun grado dichiarato.</p>
                        ) : null}
                      </div>
                      {availableGrades.length ? (
                        <form action={setManagedProductGradeScope} className="mt-3 space-y-3">
                          <input type="hidden" name="network_company_id" value={companyId} />
                          <input type="hidden" name="company_product_id" value={product.id} />
                          <input type="hidden" name="enabled" value="true" />
                          <select
                            name="grade_scope"
                            required
                            className={inputClass}
                          >
                            <option value="">Seleziona grado</option>
                            {availableGrades.map((grade) => (
                              <option
                                key={grade.standard_id + ":" + grade.material_grade_id}
                                value={grade.standard_id + ":" + grade.material_grade_id}
                              >
                                {grade.designation} · {grade.standard_code}
                              </option>
                            ))}
                          </select>
                          <p className="text-[11px] leading-4 text-[#8a98aa]">
                            Il salvataggio usa standard e materiale canonici associati.
                          </p>
                        </form>
                      ) : null}
                    </div>

                    <div className="rounded-2xl border border-[#dce2df] bg-white p-4">
                      <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#87938e]">Range dimensionali</p>
                      <div className="mt-3 space-y-2">
                        {productDimensions.map((scope) => (
                          <div key={scope.id} className="rounded-xl border border-[#e7edf5] p-3">
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="text-sm font-semibold text-[#43524c]">
                                  {technicalDimensionLabels[scope.dimension_type] || scope.dimension_type}
                                </p>
                                <p className="mt-1 text-xs text-[#7a899d]">
                                  {scope.min_mm}–{scope.max_mm} mm
                                </p>
                              </div>
                              {scope.verification_status === "unverified" ? (
                                <form action={removeManagedProductDimensionScope}>
                                  <input type="hidden" name="network_company_id" value={companyId} />
                                  <input type="hidden" name="company_product_id" value={product.id} />
                                  <input type="hidden" name="dimension_type" value={scope.dimension_type} />
                                  <button className="text-xs font-semibold text-rose-700">Rimuovi</button>
                                </form>
                              ) : null}
                            </div>
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              <ScopeProvenanceBadge kind={scope.provenance_kind} />
                              <VerificationBadge status={scope.verification_status} />
                            </div>
                          </div>
                        ))}
                        {productDimensions.length === 0 ? (
                          <p className="text-sm text-[#8a98aa]">
                            {dimensionTypes.length ? "Nessun range dichiarato." : "Range non previsto per questa famiglia."}
                          </p>
                        ) : null}
                      </div>
                      {dimensionTypes.length ? (
                        <form action={upsertManagedProductDimensionScope} className="mt-3 grid gap-3">
                          <input type="hidden" name="network_company_id" value={companyId} />
                          <input type="hidden" name="company_product_id" value={product.id} />
                          <select name="dimension_type" required className={inputClass}>
                            <option value="">Tipo dimensione</option>
                            {dimensionTypes.map((type) => (
                              <option key={type} value={type}>{technicalDimensionLabels[type]}</option>
                            ))}
                          </select>
                          <div className="grid grid-cols-2 gap-2">
                            <input type="number" step="0.01" min="0.01" name="min_mm" required placeholder="Min mm" className={inputClass} />
                            <input type="number" step="0.01" min="0.01" name="max_mm" required placeholder="Max mm" className={inputClass} />
                          </div>
                          <button className={secondaryButton}>Salva range</button>
                        </form>
                      ) : null}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>

        <form id="products-add" tabIndex={-1} action={setManagedCompanyProduct} className="grid min-w-0 scroll-mt-28 gap-3 rounded-2xl border border-dashed border-[#cfdae8] bg-[#fafcff] p-4 outline-offset-2 sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
          <input type="hidden" name="network_company_id" value={companyId} />
          <input type="hidden" name="enabled" value="true" />
          <div>
            <FieldLabel>Famiglia prodotto</FieldLabel>
            <select name="product_key" required className={inputClass}>
              <option value="">Seleziona</option>
              {state.taxonomy.products.map((product) => (
                <option key={product.key} value={product.key}>{product.name}</option>
              ))}
            </select>
          </div>
          <div>
            <FieldLabel>Relazione</FieldLabel>
            <select name="relationship_type" required className={inputClass} defaultValue={editorPriorities.newProductRelationship}>
              {prioritizeCompanyEditorItems(Object.entries(relationshipLabels), editorPriorities.productRelationships, ([key]) => key).map(([key, label]) => (
                <option key={key} value={key}>{label}</option>
              ))}
            </select>
          </div>
          <div>
            <FieldLabel>Sede opzionale</FieldLabel>
            <select name="facility_id" className={inputClass}>
              <option value="">Intera azienda</option>
              {editorFacilities.map((facility) => (
                <option key={facility.id} value={facility.id}>{facility.name}</option>
              ))}
            </select>
          </div>
          <button className={primaryButton}>Aggiungi prodotto</button>
        </form>
        {!editorPriorities.catalogueFirst ? catalogueEditor : null}
      </section>
        ),
        facilities: (
          <section className="min-w-0 space-y-6 rounded-3xl border border-[#dce2df] bg-white p-3 sm:p-6 xl:p-8">
        <SectionHeader
          id="facilities"
          eyebrow="04 · Sedi"
          title="Sedi, stabilimenti e capability"
          description={editorCopy.facilitiesIntro}
        />

        <CompanyIndustrialAssistant
          key={"industrial:" + context.organizationId + ":" + companyId + ":capability"}
          companyId={companyId} kind="capability" review={enrichmentReview} state={state}
          action={decideManagedCompanyIndustrialData}
        />
        <CompanyIndustrialFootprint state={state} facilities={editorFacilities} emptyMessage={editorCopy.facilitiesEmpty} />

        <div className="space-y-4">
          {editorFacilities.map((facility) => {
            const locked = facility.verification_status !== "unverified";
            return (
              <article key={facility.id} id={"facilities-item-" + facility.id} tabIndex={-1} className="min-w-0 scroll-mt-28 rounded-2xl border border-[#dfe7f1] bg-[#fafbfa] p-3 outline-offset-2 sm:p-5">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="break-words font-semibold text-[#2d3f58]">{facility.name}</h3>
                    <p className="mt-1 text-xs text-[#8090a4]">
                      {facility.facility_type} · {[facility.city, facility.region, facility.country_code].filter(Boolean).join(", ")}
                    </p>
                  </div>
                  <VerificationBadge status={facility.verification_status} />
                </div>

                {locked ? (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-sm text-emerald-800">
                    Questa sede ha uno stato di verifica Platform e non può essere modificata direttamente.
                  </div>
                ) : (
                  <form action={upsertManagedFacility} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <input type="hidden" name="network_company_id" value={companyId} />
                    <input type="hidden" name="facility_id" value={facility.id} />
                    <div><FieldLabel>Nome sede</FieldLabel><input name="name" required defaultValue={facility.name} className={inputClass} /></div>
                    <div><FieldLabel>Tipo</FieldLabel><input name="facility_type" required defaultValue={facility.facility_type} className={inputClass} /></div>
                    <div><FieldLabel>Indirizzo</FieldLabel><input name="address_line_1" defaultValue={facility.address_line_1 ?? ""} className={inputClass} /></div>
                    <div><FieldLabel>Indirizzo 2</FieldLabel><input name="address_line_2" defaultValue={facility.address_line_2 ?? ""} className={inputClass} /></div>
                    <div><FieldLabel>CAP</FieldLabel><input name="postal_code" defaultValue={facility.postal_code ?? ""} className={inputClass} /></div>
                    <div><FieldLabel>Città</FieldLabel><input name="city" defaultValue={facility.city ?? ""} className={inputClass} /></div>
                    <div><FieldLabel>Regione</FieldLabel><input name="region" defaultValue={facility.region ?? ""} className={inputClass} /></div>
                    <div><FieldLabel>Paese</FieldLabel><input name="country_code" required maxLength={2} defaultValue={facility.country_code} className={inputClass} /></div>
                    <div className="sm:col-span-2"><FieldLabel>Sito sede</FieldLabel><input name="website_url" defaultValue={facility.website_url ?? ""} className={inputClass} /></div>
                    <div><FieldLabel>Visibilità</FieldLabel><select name="publication_status" defaultValue={facility.publication_status} className={inputClass}><option value="published">Pubblicata</option><option value="draft">Bozza</option></select></div>
                    <div className="flex items-end"><button className={primaryButton}>Salva sede</button></div>
                  </form>
                )}

                <div className="mt-5 border-t border-[#e7edf5] pt-4">
                  <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#87938e]">Capability</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {facility.capabilities.map((capability) => (
                      <div key={capability.id} className="flex min-w-0 max-w-full flex-wrap items-center gap-2 rounded-xl border border-[#dfe7f1] bg-white px-3 py-2">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#43524c]">{capability.name}</p>
                          <div className="mt-1 flex flex-wrap gap-1.5">
                            <ProvenanceBadge item={capability} />
                            <VerificationBadge status={capability.verification_status} />
                          </div>
                        </div>
                        {capability.verification_status === "unverified" ? (
                          <form action={setManagedFacilityCapability}>
                            <input type="hidden" name="network_company_id" value={companyId} />
                            <input type="hidden" name="facility_id" value={facility.id} />
                            <input type="hidden" name="capability_key" value={capability.key} />
                            <input type="hidden" name="enabled" value="false" />
                            <button className="ml-1 text-xs font-semibold text-rose-700">Rimuovi</button>
                          </form>
                        ) : null}
                      </div>
                    ))}
                    {facility.capabilities.length === 0 ? <p className="text-sm text-[#8a98aa]">Nessuna capability.</p> : null}
                  </div>
                  <form action={setManagedFacilityCapability} className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end">
                    <input type="hidden" name="network_company_id" value={companyId} />
                    <input type="hidden" name="facility_id" value={facility.id} />
                    <input type="hidden" name="enabled" value="true" />
                    <div className="min-w-0 flex-1">
                      <FieldLabel>Aggiungi capability</FieldLabel>
                      <select name="capability_key" required className={inputClass}>
                        <option value="">Seleziona capability</option>
                        {state.taxonomy.capabilities.map((capability) => (
                          <option key={capability.key} value={capability.key}>{capability.name}</option>
                        ))}
                      </select>
                    </div>
                    <button className={secondaryButton}>Aggiungi</button>
                  </form>
                </div>

                {!locked ? (
                  <div className="mt-4 flex justify-end">
                    <form action={archiveManagedFacility}>
                      <input type="hidden" name="network_company_id" value={companyId} />
                      <input type="hidden" name="facility_id" value={facility.id} />
                      <button className={dangerButton}>Archivia sede</button>
                    </form>
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>

        <div id="facilities-add" tabIndex={-1} className="min-w-0 scroll-mt-28 rounded-2xl border border-dashed border-[#c7d5e7] bg-[#fafcff] p-3 outline-offset-2 sm:p-5">
          <h3 className="font-semibold text-[#34445c]">Aggiungi una sede</h3>
          <form action={upsertManagedFacility} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <input type="hidden" name="network_company_id" value={companyId} />
            <div><FieldLabel>Nome sede</FieldLabel><input name="name" required placeholder="Es. Stabilimento Torino" className={inputClass} /></div>
            <div><FieldLabel>Tipo</FieldLabel><input name="facility_type" required list="company-facility-types" placeholder={editorPriorities.facilityTypes.join(" / ")} className={inputClass} /><datalist id="company-facility-types">{editorPriorities.facilityTypes.map((type) => <option key={type} value={type} />)}</datalist></div>
            <div><FieldLabel>Indirizzo</FieldLabel><input name="address_line_1" className={inputClass} /></div>
            <div><FieldLabel>Indirizzo 2</FieldLabel><input name="address_line_2" className={inputClass} /></div>
            <div><FieldLabel>CAP</FieldLabel><input name="postal_code" className={inputClass} /></div>
            <div><FieldLabel>Città</FieldLabel><input name="city" className={inputClass} /></div>
            <div><FieldLabel>Regione</FieldLabel><input name="region" className={inputClass} /></div>
            <div><FieldLabel>Paese</FieldLabel><input name="country_code" required maxLength={2} defaultValue={state.company.country_code} className={inputClass} /></div>
            <div className="sm:col-span-2"><FieldLabel>Sito sede</FieldLabel><input name="website_url" className={inputClass} /></div>
            <div><FieldLabel>Visibilità</FieldLabel><select name="publication_status" defaultValue="published" className={inputClass}><option value="published">Pubblicata</option><option value="draft">Bozza</option></select></div>
            <div className="flex items-end"><button className={primaryButton}>Crea sede</button></div>
          </form>
        </div>
      </section>
        ),
        markets: (
          <section className="min-w-0 space-y-5 rounded-3xl border border-[#dce2df] bg-white p-4 sm:p-8">
        <SectionHeader
          id="markets"
          eyebrow="05 · Mercati"
          title="Mercati e settori serviti"
          description={editorCopy.marketsIntro}
        />
        <CompanyIndustrialAssistant
          key={"industrial:" + context.organizationId + ":" + companyId + ":market"}
          companyId={companyId} kind="market" review={enrichmentReview} state={state}
          action={decideManagedCompanyIndustrialData}
        />
        <CompanyMarkets state={state} emptyMessage={editorCopy.marketsEmpty} />
        <div className="space-y-2">
          {state.markets.map((market) => (
            <div key={market.id} id={"markets-item-" + market.id} tabIndex={-1} className="flex min-w-0 scroll-mt-24 flex-wrap items-center justify-between gap-3 rounded-xl border border-[#dce2df] bg-[#fafbfa] p-3 focus:outline focus:outline-2 focus:outline-[#1a5144]">
              <div className="min-w-0">
                <p className="break-words text-sm font-semibold text-[#43524c]">{networkLabelIt(market.key, market.name)}</p>
                <div className="mt-1"><ProvenanceBadge item={market} /></div>
                {market.ownership_type === "platform_verified" ? <p className="mt-2 text-xs leading-5 text-[#52645b]">Le modifiche a questo settore richiedono una revisione della piattaforma.</p> : null}
              </div>
              <form action={setManagedCompanyMarket}>
                <input type="hidden" name="network_company_id" value={companyId} />
                <input type="hidden" name="market_key" value={market.key} />
                <input type="hidden" name="enabled" value="false" />
                <button disabled={market.ownership_type === "platform_verified"} className="min-h-11 rounded-lg px-2 text-xs font-semibold text-rose-700 disabled:cursor-not-allowed disabled:opacity-50">Rimuovi</button>
              </form>
            </div>
          ))}
        </div>
        <form action={setManagedCompanyMarket} id="markets-add" tabIndex={-1} className="flex min-w-0 scroll-mt-24 flex-col gap-3 rounded-2xl border border-dashed border-[#cfdae8] bg-[#fafcff] p-4 focus:outline focus:outline-2 focus:outline-[#1a5144] sm:flex-row sm:items-end">
          <input type="hidden" name="network_company_id" value={companyId} />
          <input type="hidden" name="enabled" value="true" />
          <div className="min-w-0 flex-1">
            <FieldLabel>Aggiungi settore</FieldLabel>
            <select name="market_key" aria-label="Settore da aggiungere" required className={inputClass}>
              <option value="">Seleziona settore</option>
              {state.taxonomy.markets.map((market) => (
                <option key={market.key} value={market.key}>{networkLabelIt(market.key, market.name)}</option>
              ))}
            </select>
          </div>
          <button className={primaryButton}>Aggiungi settore</button>
        </form>
      </section>
        ),
        certifications: (
          <section className="min-w-0 space-y-5 rounded-3xl border border-[#dce2df] bg-white p-4 sm:p-8">
        <SectionHeader
          id="certifications"
          eyebrow="06 · Certificazioni"
          title="Certificazioni"
          description="Registra certificazioni e relativo ambito di applicazione. Le certificazioni dichiarate dall'azienda partono come non verificate; la verifica è gestita dalla piattaforma."
        />
        <CompanyIndustrialAssistant
          key={"industrial:" + context.organizationId + ":" + companyId + ":certification"}
          companyId={companyId} kind="certification" review={enrichmentReview} state={state}
          action={decideManagedCompanyIndustrialData}
        />
        <CompanyCertifications state={state} />

        <div className="space-y-4">
          {state.certifications.map((certification) => {
            const locked = certification.verification_status !== "unverified";
            return (
              <article key={certification.id} id={"certifications-item-" + certification.id} tabIndex={-1} className="min-w-0 scroll-mt-24 rounded-2xl border border-[#dce2df] bg-[#fafbfa] p-4 focus:outline focus:outline-2 focus:outline-[#1a5144] sm:p-5">
                <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="font-semibold text-[#2d3f58]">{certification.name}</h3>
                    <p className="mt-1 break-words text-sm text-[#52645b] [overflow-wrap:anywhere]">
                      {certification.certificate_identifier || "Identificativo non indicato"}
                      {certification.issuer ? " · " + certification.issuer : ""}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <span className="rounded-full bg-[#ecefed] px-2.5 py-1 text-[11px] font-semibold text-[#52645b]">{companyRelationSource(certification)}</span>
                      <CertificationVerificationBadge status={certification.verification_status} />
                    </div>
                  </div>
                  {!locked ? (
                    <form action={removeManagedCertification}>
                      <input type="hidden" name="network_company_id" value={companyId} />
                      <input type="hidden" name="certification_id" value={certification.id} />
                      <button className={dangerButton}>Rimuovi</button>
                    </form>
                  ) : null}
                </div>

                {locked ? (
                  <div className="rounded-xl border border-[#dce2df] bg-white px-4 py-3 text-sm leading-6 text-[#52645b]">
                    Questa certificazione è gestita dal processo di verifica della piattaforma e non può essere modificata direttamente.
                  </div>
                ) : (
                  <form action={upsertManagedCertification} className="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-4 [&>div]:min-w-0">
                    <input type="hidden" name="network_company_id" value={companyId} />
                    <input type="hidden" name="certification_id" value={certification.id} />
                    <div>
                      <FieldLabel>Tipo</FieldLabel>
                      <select name="certification_type_key" defaultValue={certification.key} required className={inputClass}>
                        {state.taxonomy.certifications.map((item) => (
                          <option key={item.key} value={item.key}>{item.name}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <FieldLabel>Sede</FieldLabel>
                      <select name="facility_id" defaultValue={certification.facility_id ?? ""} className={inputClass}>
                        <option value="">Intera azienda</option>
                        {state.facilities.map((facility) => (
                          <option key={facility.id} value={facility.id}>{facility.name}</option>
                        ))}
                      </select>
                    </div>
                    <div><FieldLabel>Ente</FieldLabel><input name="issuer" defaultValue={certification.issuer ?? ""} className={inputClass} /></div>
                    <div><FieldLabel>ID certificato</FieldLabel><input name="certificate_identifier" defaultValue={certification.certificate_identifier ?? ""} className={inputClass} /></div>
                    <div><FieldLabel>Valido dal</FieldLabel><input type="date" name="valid_from" defaultValue={certification.valid_from ?? ""} className={inputClass} /></div>
                    <div><FieldLabel>Valido fino al</FieldLabel><input type="date" name="valid_to" defaultValue={certification.valid_to ?? ""} className={inputClass} /></div>
                    <div className="sm:col-span-2"><FieldLabel>Riferimento documentale</FieldLabel><input name="evidence_reference" defaultValue={certification.evidence_reference ?? ""} className={inputClass} /></div>
                    <div className="sm:col-span-2 lg:col-span-4"><FieldLabel>Ambito della certificazione</FieldLabel><textarea name="scope_text" defaultValue={certification.scope_text ?? ""} rows={3} className={textareaClass} /></div>
                    <div className="sm:col-span-2 lg:col-span-4"><button className={primaryButton}>Salva certificazione</button></div>
                  </form>
                )}
              </article>
            );
          })}
        </div>

        <div id="certifications-add" tabIndex={-1} className="min-w-0 scroll-mt-24 rounded-2xl border border-dashed border-[#c7d5e7] bg-[#fafcff] p-4 focus:outline focus:outline-2 focus:outline-[#1a5144] sm:p-5">
          <h3 className="font-semibold text-[#34445c]">Aggiungi certificazione</h3>
          <form action={upsertManagedCertification} className="mt-4 grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-4 [&>div]:min-w-0">
            <input type="hidden" name="network_company_id" value={companyId} />
            <div>
              <FieldLabel>Tipo</FieldLabel>
              <select name="certification_type_key" required className={inputClass}>
                <option value="">Seleziona</option>
                {state.taxonomy.certifications.map((item) => (
                  <option key={item.key} value={item.key}>{item.name}</option>
                ))}
              </select>
            </div>
            <div>
              <FieldLabel>Sede</FieldLabel>
              <select name="facility_id" className={inputClass}>
                <option value="">Intera azienda</option>
                {state.facilities.map((facility) => (
                  <option key={facility.id} value={facility.id}>{facility.name}</option>
                ))}
              </select>
            </div>
            <div><FieldLabel>Ente</FieldLabel><input name="issuer" className={inputClass} /></div>
            <div><FieldLabel>ID certificato</FieldLabel><input name="certificate_identifier" className={inputClass} /></div>
            <div><FieldLabel>Valido dal</FieldLabel><input type="date" name="valid_from" className={inputClass} /></div>
            <div><FieldLabel>Valido fino al</FieldLabel><input type="date" name="valid_to" className={inputClass} /></div>
            <div className="sm:col-span-2"><FieldLabel>Riferimento documentale</FieldLabel><input name="evidence_reference" placeholder="URL o riferimento documento" className={inputClass} /></div>
            <div className="sm:col-span-2 lg:col-span-4"><FieldLabel>Ambito della certificazione</FieldLabel><textarea name="scope_text" rows={3} className={textareaClass} /></div>
            <div className="sm:col-span-2 lg:col-span-4"><button className={primaryButton}>Aggiungi certificazione</button></div>
          </form>
        </div>
      </section>
        ),
        contacts: (
          <section className="space-y-5 rounded-3xl border border-[#dce2df] bg-white p-6 sm:p-8">
        <SectionHeader
          id="contacts"
          eyebrow="07 · Contatti"
          title="Contatti pubblici"
          description={editorCopy.contactsIntro}
        />
        <p data-testid="company-public-private-boundary" className="text-xs leading-5 text-[#66736e]">
          I contatti della Commercial Memory restano completamente separati.
        </p>

        <div className="space-y-4">
          {editorContacts.map((contact) => {
            const visibility = companyContactPublication(contact.publication_status);
            const editable =
              contact.ownership_type === "company_managed" &&
              contact.verification_status !== "verified";

            return (
              <article key={contact.id} data-testid="company-contact-card" data-publication-status={contact.publication_status} className="min-w-0 rounded-2xl border border-[#dce2df] bg-[#fafbfa] p-5">
                <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-[#34445c]">
                      {contact.display_name || contact.contact_type}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <ProvenanceBadge
                        item={{
                          ownership_type: contact.ownership_type || "platform_curated",
                          source_type: contact.source_type || "platform_curated",
                          review_state: contact.review_state || "accepted",
                        }}
                      />
                      <VerificationBadge status={contact.verification_status} />
                      <span className="rounded-full bg-[#ecefed] px-2.5 py-1 text-[11px] font-semibold text-[#66736e]">
                        {visibility.label}
                      </span>
                    </div>
                  </div>
                  {editable ? (
                    <form action={archiveManagedPublicContact}>
                      <input type="hidden" name="network_company_id" value={companyId} />
                      <input type="hidden" name="contact_id" value={contact.id} />
                      <button className={dangerButton}>Archivia</button>
                    </form>
                  ) : null}
                </div>

                {contact.publication_status === "pending_review" ? <p className="mb-4 text-sm leading-6 text-[#66736e]">Il contatto è in revisione e non è ancora visibile nella scheda Network.</p> : null}

                {editable ? (
                  <form action={upsertManagedPublicContact} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <input type="hidden" name="network_company_id" value={companyId} />
                    <input type="hidden" name="contact_id" value={contact.id} />
                    <div>
                      <FieldLabel>Tipo</FieldLabel>
                      <select name="contact_type" defaultValue={contact.contact_type} required className={inputClass}>
                        {prioritizeCompanyEditorItems(Object.entries(contactTypeLabels), editorPriorities.contactTypes, ([key]) => key).map(([key, label]) => (
                          <option key={key} value={key}>{label}</option>
                        ))}
                      </select>
                    </div>
                    <div><FieldLabel>Nome / reparto</FieldLabel><input name="display_name" defaultValue={contact.display_name ?? ""} maxLength={200} className={inputClass} /></div>
                    <div><FieldLabel>Email</FieldLabel><input type="email" name="email" defaultValue={contact.email ?? ""} maxLength={320} className={inputClass} /></div>
                    <div><FieldLabel>Telefono</FieldLabel><input name="phone" defaultValue={contact.phone ?? ""} maxLength={100} className={inputClass} /></div>
                    <div className="sm:col-span-2"><FieldLabel>URL pubblico</FieldLabel><input type="url" name="website_url" defaultValue={contact.website_url ?? ""} maxLength={500} className={inputClass} /></div>
                    <div>
                      <FieldLabel>Sede</FieldLabel>
                      <select name="facility_id" defaultValue={contact.facility_id ?? ""} className={inputClass}>
                        <option value="">Intera azienda</option>
                        {state.facilities.map((facility) => (
                          <option key={facility.id} value={facility.id}>{facility.name}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <FieldLabel>Visibilità richiesta</FieldLabel>
                      <select aria-label="Visibilità richiesta del contatto" name="publication_status" defaultValue={visibility.requested} className={inputClass}>
                        <option value="published">Richiedi pubblicazione</option>
                        <option value="draft">Mantieni privato</option>
                      </select>
                    </div>
                    <div className="sm:col-span-2 lg:col-span-4">
                      <p className="mb-3 text-xs leading-5 text-[#66736e]">Se richiedi la pubblicazione, il salvataggio invia i dati in revisione, anche per un contatto già pubblicato.</p>
                      <button className={primaryButton}>Salva contatto</button>
                    </div>
                  </form>
                ) : (
                  <div className="grid gap-2 text-sm text-[#66778c] sm:grid-cols-2">
                    {contact.email ? <p><span className="font-semibold text-[#45566e]">Email:</span> {contact.email}</p> : null}
                    {contact.phone ? <p><span className="font-semibold text-[#45566e]">Telefono:</span> {contact.phone}</p> : null}
                    {contact.website_url ? <p className="sm:col-span-2"><span className="font-semibold text-[#45566e]">URL:</span> {contact.website_url}</p> : null}
                    <p className="sm:col-span-2 text-xs text-[#8594a7]">
                      Questo contatto proviene da Platform/crawler o ha una verifica attiva e non può essere sovrascritto direttamente dall&apos;azienda.
                    </p>
                  </div>
                )}
              </article>
            );
          })}
          {state.contacts.length === 0 ? (
            <p data-testid="company-role-contacts-empty" className="text-xs leading-5 text-[#66736e]">{editorCopy.contactsEmpty}</p>
          ) : null}
        </div>

        <div className="rounded-2xl border border-dashed border-[#c7d5e7] bg-[#fafcff] p-5">
          <h3 className="font-semibold text-[#34445c]">Aggiungi contatto pubblico</h3>
          <p className="mt-1 text-sm text-[#718197]">
            Inserisci almeno uno tra email, telefono o URL. Puoi mantenerlo privato o richiederne la pubblicazione dopo la revisione.
          </p>
          <form action={upsertManagedPublicContact} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <input type="hidden" name="network_company_id" value={companyId} />
            <div>
              <FieldLabel>Tipo</FieldLabel>
              <select name="contact_type" defaultValue={editorPriorities.newContactType} required className={inputClass}>
                {prioritizeCompanyEditorItems(Object.entries(contactTypeLabels), editorPriorities.contactTypes, ([key]) => key).map(([key, label]) => (
                  <option key={key} value={key}>{label}</option>
                ))}
              </select>
            </div>
            <div><FieldLabel>Nome / reparto</FieldLabel><input name="display_name" maxLength={200} placeholder="Es. Ufficio commerciale" className={inputClass} /></div>
            <div><FieldLabel>Email</FieldLabel><input type="email" name="email" maxLength={320} className={inputClass} /></div>
            <div><FieldLabel>Telefono</FieldLabel><input name="phone" maxLength={100} className={inputClass} /></div>
            <div className="sm:col-span-2"><FieldLabel>URL pubblico</FieldLabel><input type="url" name="website_url" maxLength={500} className={inputClass} /></div>
            <div>
              <FieldLabel>Sede</FieldLabel>
              <select name="facility_id" className={inputClass}>
                <option value="">Intera azienda</option>
                {state.facilities.map((facility) => (
                  <option key={facility.id} value={facility.id}>{facility.name}</option>
                ))}
              </select>
            </div>
            <div>
              <FieldLabel>Visibilità richiesta</FieldLabel>
              <select aria-label="Visibilità richiesta del nuovo contatto" name="publication_status" defaultValue="published" className={inputClass}>
                <option value="published">Richiedi pubblicazione</option>
                <option value="draft">Mantieni privato</option>
              </select>
            </div>
            <div className="sm:col-span-2 lg:col-span-4">
              <button className={primaryButton}>Aggiungi contatto</button>
            </div>
          </form>
        </div>
      </section>
        ),
        inquiries: (
          <section className="space-y-5 rounded-3xl border border-[#dce2df] bg-white p-6 sm:p-8">
        <SectionHeader
          id="inquiries"
          eyebrow="08 · Disponibilità nel Network"
          title="Richieste di connessione"
          description="Decidi se le altre aziende del Network possono chiederti di connettervi dal tuo profilo. La modifica non cancella lo storico."
        />
        {inquiryPreferences ? <div className="flex flex-col gap-4 rounded-2xl border border-[#e6ebe8] bg-[#fafbfa] p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-semibold text-[#34445c]">
              {inquiryPreferences.inquiries_enabled ? "Inquiry abilitate" : "Inquiry disabilitate"}
            </p>
            <p className="mt-1 text-sm text-[#718197]">
              {inquiryPreferences.inquiries_enabled
                ? "Il profilo può ricevere nuove richieste commerciali governate."
                : "Il profilo resta visibile, ma non accetta nuove inquiry."}
            </p>
          </div>
          <form action={setInquiryPreferences}>
            <input type="hidden" name="organization_id" value={managed.organization_id} />
            <input type="hidden" name="inquiries_enabled" value={inquiryPreferences.inquiries_enabled ? "false" : "true"} />
            <button className={inquiryPreferences.inquiries_enabled ? secondaryButton : primaryButton}>
              {inquiryPreferences.inquiries_enabled ? "Disabilita inquiry" : "Abilita inquiry"}
            </button>
          </form>
        </div> : <div data-testid="company-inquiries-unavailable" className="rounded-2xl border border-[#e6ebe8] bg-[#fafbfa] p-4">
          <h3 className="font-semibold text-[#34445c]">{profileAccess.inquiries === "pro_required" ? "Richieste commerciali con Network PRO" : "Preferenze temporaneamente non disponibili"}</h3>
          <p className="mt-2 text-sm leading-6 text-[#66736e]">{profileAccess.inquiries === "pro_required" ? "La gestione delle richieste commerciali è disponibile con Network PRO. Puoi continuare ad aggiornare gratuitamente il profilo aziendale." : "Non è stato possibile leggere le preferenze delle richieste. Ricarica la pagina per riprovare; gli altri dati del profilo restano modificabili."}</p>
        </div>}
      </section>
        ),
        stock: (<NetworkInventoryManager key={managed.organization_id + ":" + companyId} organizationId={managed.organization_id} companyId={companyId} inventory={inventory} canPublish={state.company.publication_status === "published"} />),
      }} primaryIndustrialRole={state.roles.find((role) => role.is_primary)?.key} />

      <section className="rounded-xl border border-[#dce2df] bg-white p-4">
        <p className="text-sm font-semibold text-[#33445e]">Governance del profilo</p>
        <p className="mt-1 text-xs leading-5 text-[#66736e]">Le modifiche sono dichiarazioni aziendali con provenienza registrata. Rivendicazione, identità legale e verifica restano indipendenti e sotto il controllo della piattaforma. Le bozze e i dati commerciali privati non sono pubblicati automaticamente.</p>
      </section>
    </div>
  );
}
