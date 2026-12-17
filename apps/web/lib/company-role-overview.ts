/** COMPANY-ROLE-UX1.B — read-only, role-aware company profile overview.
 * Values are counts of existing company declarations only, never inferred capabilities,
 * stock quantities, purchasing requirements or trust scores.
 */
export type CompanyRoleOverviewInput = {
  roles: readonly { key: string; name: string; is_primary: boolean }[];
  products: readonly { key: string; relationship_type: string }[];
  facilities: readonly { facility_type: string; capabilities: readonly unknown[] }[];
  markets: readonly unknown[];
  certifications: readonly unknown[];
  contacts: readonly unknown[];
  inventory: { ready: boolean; items: readonly { kind: string }[] };
};

type SectionHref =
  | "#positioning"
  | "#products"
  | "#facilities"
  | "#markets"
  | "#certifications"
  | "#contacts"
  | "#stock"
  | "#inquiries";

export type CompanyRoleMetric = {
  key: string;
  label: string;
  value: number | null;
  href: SectionHref;
  detail?: string;
};

export type CompanyRoleAction = {
  label: string;
  href: SectionHref;
};

export type CompanyRoleOverview = {
  roleKey: string;
  primaryRoleName: string | null;
  secondaryRoleNames: string[];
  title: string;
  description: string;
  metrics: CompanyRoleMetric[];
  actions: CompanyRoleAction[];
  inventoryLimited: boolean;
};

function metric(key: string, label: string, value: number | null, href: SectionHref, detail?: string): CompanyRoleMetric {
  return { key, label, value, href, detail };
}

function action(label: string, href: SectionHref): CompanyRoleAction {
  return { label, href };
}

export function buildCompanyRoleOverview(input: CompanyRoleOverviewInput): CompanyRoleOverview {
  const primary = input.roles.find((role) => role.is_primary) ?? null;
  const roleKey = primary?.key ?? "";
  const secondaryRoleNames = input.roles.filter((role) => role.key !== primary?.key).map((role) => role.name);
  const productCount = (...relationships: string[]) => new Set(
    input.products.filter((item) => relationships.includes(item.relationship_type)).map((item) => item.key),
  ).size;
  const capabilitiesCount = input.facilities.reduce((count, facility) => count + facility.capabilities.length, 0);
  // netprofile_ux1b_manage currently exposes up to 100 recent records. This is
  // a count of the loaded positions, not a company-wide quantity or stock total.
  const inventoryCount = (kind: string) => input.inventory.ready
    ? input.inventory.items.filter((item) => item.kind === kind).length
    : null;
  const common = { roleKey, primaryRoleName: primary?.name ?? null, secondaryRoleNames };
  const stockDetail = "Tra le ultime 100 posizioni caricate; quantità e unità non vengono sommate.";

  if (roleKey === "producer") return {
    ...common,
    title: "Produzione e gamma industriale",
    description: "Prodotti, stabilimenti e competenze effettivamente dichiarati dalla tua azienda.",
    metrics: [
      metric("produced", "Famiglie prodotte", productCount("produces"), "#products"),
      metric("plants", "Stabilimenti registrati", input.facilities.filter((site) => site.facility_type === "plant").length, "#facilities"),
      metric("capabilities", "Competenze dichiarate", capabilitiesCount, "#facilities"),
      metric("certifications", "Certificazioni registrate", input.certifications.length, "#certifications"),
    ],
    actions: [
      action("Aggiorna gamma produttiva", "#products"),
      action("Sedi e competenze", "#facilities"),
      action("Gestisci certificazioni", "#certifications"),
    ],
    inventoryLimited: false,
  };

  if (roleKey === "trader_distributor") return {
    ...common,
    title: "Distribuzione e disponibilità",
    description: "Gamma commerciale e posizioni di stock o arrivo registrate nel workspace.",
    metrics: [
      metric("distributed", "Famiglie commercializzate", productCount("distributes", "stocks"), "#products"),
      metric("stock", "Giacenze caricate", inventoryCount("stock"), "#stock", stockDetail),
      metric("incoming", "Arrivi caricati", inventoryCount("incoming"), "#stock", stockDetail),
      metric("facilities", "Sedi registrate", input.facilities.length, "#facilities"),
    ],
    actions: [
      action("Aggiorna disponibilità", "#stock"),
      action("Gestisci prodotti", "#products"),
      action("Sedi e magazzini", "#facilities"),
    ],
    inventoryLimited: true,
  };

  if (roleKey === "processor_service_provider") return {
    ...common,
    title: "Lavorazioni e servizi industriali",
    description: "Le competenze e le sedi dichiarate, senza attribuire macchinari o capacità non documentate.",
    metrics: [
      metric("capabilities", "Competenze dichiarate", capabilitiesCount, "#facilities"),
      metric("facilities", "Sedi registrate", input.facilities.length, "#facilities"),
      metric("processed", "Famiglie lavorate", productCount("processes"), "#products"),
      metric("markets", "Settori registrati", input.markets.length, "#markets"),
    ],
    actions: [
      action("Aggiorna lavorazioni", "#facilities"),
      action("Prodotti lavorati", "#products"),
      action("Settori serviti", "#markets"),
    ],
    inventoryLimited: false,
  };

  if (roleKey === "end_user") return {
    ...common,
    title: "Materiali e attività industriali",
    description: "Materiali utilizzati, settori e contatti dichiarati. Le esigenze di acquisto non vengono dedotte automaticamente.",
    metrics: [
      metric("uses", "Famiglie utilizzate", productCount("uses"), "#products"),
      metric("markets", "Settori registrati", input.markets.length, "#markets"),
      metric("facilities", "Sedi registrate", input.facilities.length, "#facilities"),
      metric("contacts", "Contatti registrati", input.contacts.length, "#contacts"),
    ],
    actions: [
      action("Specifica materiali usati", "#products"),
      action("Aggiorna settori", "#markets"),
      action("Preferenze di contatto", "#inquiries"),
    ],
    inventoryLimited: false,
  };

  // No primary role or unknown taxonomy: give a neutral view. Secondary roles
  // cannot silently grant a profile a different industrial identity.
  return {
    ...common,
    title: "Panoramica aziendale",
    description: "Definisci il ruolo principale per vedere in evidenza i dati più utili alla tua attività.",
    metrics: [
      metric("products", "Prodotti registrati", new Set(input.products.map((item) => item.key)).size, "#products"),
      metric("facilities", "Sedi registrate", input.facilities.length, "#facilities"),
      metric("markets", "Settori registrati", input.markets.length, "#markets"),
      metric("certifications", "Certificazioni registrate", input.certifications.length, "#certifications"),
    ],
    actions: [
      action("Scegli il ruolo principale", "#positioning"),
      action("Gestisci prodotti", "#products"),
      action("Gestisci sedi", "#facilities"),
    ],
    inventoryLimited: false,
  };
}
