/**
 * COMPANY-ROLE-UX1 — presentation-only priorities for a managed industrial profile.
 * These are NOT entitlements, verification states or completeness requirements.
 * Every editor remains reachable regardless of the role or its presence.
 */
export type CompanyPanelId =
  | "summary" | "overview" | "positioning" | "products" | "facilities"
  | "markets" | "certifications" | "contacts" | "stock" | "inquiries";

export type CompanyRoleKey = "producer" | "trader_distributor" | "processor_service_provider" | "end_user";

export type CompanyRolePriority = {
  id: CompanyPanelId;
  label: string;
  hint: string;
};

type RolePresentation = {
  name: string;
  title: string;
  description: string;
  priorities: readonly CompanyRolePriority[];
};

const presentations: Record<CompanyRoleKey, RolePresentation> = {
  producer: {
    name: "Produttore",
    title: "Produzione e gamma",
    description: "Organizza prodotti, specifiche e stabilimenti. La scheda mostra soltanto dati dichiarati o verificati.",
    priorities: [
      { id: "products", label: "Gamma produttiva", hint: "Prodotti, norme e gradi" },
      { id: "facilities", label: "Stabilimenti e capacità", hint: "Sedi e lavorazioni registrate" },
      { id: "stock", label: "Stock e produzioni", hint: "Disponibilità e programmazione" },
    ],
  },
  trader_distributor: {
    name: "Commerciante",
    title: "Distribuzione e disponibilità",
    description: "Tieni aggiornata la gamma che distribuisci e le disponibilità che decidi di condividere.",
    priorities: [
      { id: "stock", label: "Magazzino e arrivi", hint: "Stock, arrivi e bozze" },
      { id: "products", label: "Gamma commerciale", hint: "Prodotti trattati e dimensioni" },
      { id: "facilities", label: "Magazzini e sedi", hint: "Sedi realmente registrate" },
    ],
  },
  processor_service_provider: {
    name: "Terzista",
    title: "Lavorazioni e capacità",
    description: "Presenta le lavorazioni e le sedi operative, senza attribuire impianti o capacità non dichiarate.",
    priorities: [
      { id: "facilities", label: "Lavorazioni e sedi", hint: "Servizi e capacità per sede" },
      { id: "products", label: "Materiali lavorati", hint: "Prodotti e relazioni reali" },
      { id: "markets", label: "Settori serviti", hint: "Mercati dichiarati" },
    ],
  },
  end_user: {
    name: "Utilizzatore",
    title: "Attività e materiali",
    description: "Descrivi i materiali utilizzati, i mercati e i contatti della tua impresa. Il profilo base resta gratuito.",
    priorities: [
      { id: "products", label: "Materiali utilizzati", hint: "Famiglie e impieghi dichiarati" },
      { id: "markets", label: "Mercati e settori", hint: "Ambiti di attività" },
      { id: "contacts", label: "Contatti aziendali", hint: "Canali pubblicabili su richiesta" },
    ],
  },
};

const noRolePriorities: readonly CompanyRolePriority[] = [
  { id: "positioning", label: "Definisci il tuo ruolo", hint: "Attività principale e secondarie" },
  { id: "overview", label: "Identità aziendale", hint: "Descrizione e logo" },
  { id: "products", label: "Prodotti e materiali", hint: "Catalogo di base gratuito" },
];

function isCompanyRoleKey(value: string): value is CompanyRoleKey {
  return Object.prototype.hasOwnProperty.call(presentations, value);
}

export function getCompanyRoleWorkspace(roles: readonly { key: string; is_primary?: boolean | null }[]) {
  const unique = new Map<CompanyRoleKey, { key: CompanyRoleKey; is_primary: boolean }>();
  for (const role of roles) {
    if (isCompanyRoleKey(role.key)) {
      const current = unique.get(role.key);
      unique.set(role.key, { key: role.key, is_primary: Boolean(role.is_primary || current?.is_primary) });
    }
  }

  const known = [...unique.values()];
  const primary = known.find((role) => role.is_primary) ?? known[0];
  const ordered = primary
    ? [primary, ...known.filter((role) => role.key !== primary.key)]
    : [];
  const priorities: CompanyRolePriority[] = [];
  const seen = new Set<CompanyPanelId>();
  for (const role of ordered) {
    // Primary activity defines the first three shortcuts; secondary roles add
    // relevant shortcuts only when not already shown.
    for (const priority of presentations[role.key].priorities) {
      if (!seen.has(priority.id) && priorities.length < 5) {
        seen.add(priority.id);
        priorities.push(priority);
      }
    }
  }

  const presentation = primary ? presentations[primary.key] : null;
  return {
    primaryRoleKey: primary?.key ?? null,
    roleNames: ordered.map((role) => presentations[role.key].name),
    multiRole: ordered.length > 1,
    title: presentation?.title ?? "Il profilo della tua azienda",
    description: presentation?.description ?? "Definisci il ruolo nella filiera per mettere in primo piano le sezioni utili alla tua attività.",
    priorities: priorities.length ? priorities : [...noRolePriorities],
  };
}
