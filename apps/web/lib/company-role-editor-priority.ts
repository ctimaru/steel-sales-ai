/** COMPANY-ROLE-UX1.C.1
 * Presentation-only priorities for existing, governed company editors.
 * Industrial role is never an authorization check and never creates company claims.
 */
export type CompanyEditorRole = { key: string; is_primary: boolean };

export type CompanyEditorPriorities = {
  primaryRole: string | null;
  productRelationships: readonly string[];
  facilityTypes: readonly string[];
  contactTypes: readonly string[];
  newProductRelationship: string;
  newContactType: string;
  catalogueFirst: boolean;
};

const defaultProductRelationships = ["produces", "distributes", "stocks", "processes", "uses"] as const;
const defaultFacilities = ["plant", "warehouse", "office"] as const;
const defaultContactTypes = ["general", "sales", "purchasing", "technical", "quality", "logistics"] as const;

const rolePreferences: Record<string, Omit<CompanyEditorPriorities, "primaryRole">> = {
  producer: {
    productRelationships: ["produces", "processes", "distributes", "stocks", "uses"],
    facilityTypes: ["plant", "warehouse", "office"],
    contactTypes: ["sales", "technical", "quality", "logistics", "general", "purchasing"],
    newProductRelationship: "produces",
    newContactType: "sales",
    catalogueFirst: true,
  },
  trader_distributor: {
    productRelationships: ["distributes", "stocks", "processes", "produces", "uses"],
    facilityTypes: ["warehouse", "office", "plant"],
    contactTypes: ["sales", "logistics", "purchasing", "general", "technical", "quality"],
    newProductRelationship: "distributes",
    newContactType: "sales",
    catalogueFirst: false,
  },
  processor_service_provider: {
    productRelationships: ["processes", "produces", "distributes", "stocks", "uses"],
    facilityTypes: ["plant", "warehouse", "office"],
    contactTypes: ["technical", "sales", "quality", "general", "logistics", "purchasing"],
    newProductRelationship: "processes",
    newContactType: "technical",
    catalogueFirst: false,
  },
  end_user: {
    productRelationships: ["uses", "processes", "produces", "distributes", "stocks"],
    facilityTypes: ["plant", "office", "warehouse"],
    contactTypes: ["purchasing", "technical", "general", "logistics", "sales", "quality"],
    newProductRelationship: "uses",
    newContactType: "purchasing",
    catalogueFirst: false,
  },
};

/** Primary activity always leads; secondary activities get visible access to the
 * same governed editors. This never changes the stored primary role or permissions.
 */
export function getCompanyEditorPriorities(roles: readonly CompanyEditorRole[]): CompanyEditorPriorities {
  const primary = roles.find((item) => item.is_primary);
  const primaryRole = primary && Object.hasOwn(rolePreferences, primary.key) ? primary.key : null;
  if (!primaryRole) return {
    primaryRole: null,
    productRelationships: defaultProductRelationships,
    facilityTypes: defaultFacilities,
    contactTypes: defaultContactTypes,
    newProductRelationship: "distributes",
    newContactType: "general",
    catalogueFirst: false,
  };

  const preference = rolePreferences[primaryRole];
  const secondaryPreferences = roles
    .filter((role) => !role.is_primary && role.key !== primaryRole && Object.hasOwn(rolePreferences, role.key))
    .map((role) => rolePreferences[role.key]);
  const unique = (...groups: readonly string[][]): string[] => [...new Set(groups.flat())];
  return {
    ...preference,
    primaryRole,
    productRelationships: unique(
      [preference.newProductRelationship],
      secondaryPreferences.map((item) => item.newProductRelationship),
      [...preference.productRelationships],
    ),
    facilityTypes: unique(
      [preference.facilityTypes[0]],
      secondaryPreferences.map((item) => item.facilityTypes[0]),
      [...preference.facilityTypes],
    ),
    contactTypes: unique(
      [preference.newContactType],
      secondaryPreferences.map((item) => item.newContactType),
      [...preference.contactTypes],
    ),
  };
}

/** A recognized industrial role can suggest a product relationship, not claim it. */
const industrialProductRelationships: Record<string, string> = {
  producer: "produces",
  trader_distributor: "distributes",
  processor_service_provider: "processes",
  end_user: "uses",
};

export type CompanyDeclaredActivity = {
  roleKey: string;
  roleName: string;
  relationship: string;
  isPrimary: boolean;
};

export function getCompanyDeclaredActivities(
  roles: readonly (CompanyEditorRole & { name?: string })[],
): CompanyDeclaredActivity[] {
  const seen = new Set<string>();
  return [...roles]
    .sort((a, b) => Number(b.is_primary) - Number(a.is_primary))
    .filter((role) => {
      if (!Object.hasOwn(industrialProductRelationships, role.key) || seen.has(role.key)) return false;
      seen.add(role.key);
      return true;
    })
    .map((role) => ({
      roleKey: role.key,
      roleName: role.name?.trim() || role.key,
      relationship: industrialProductRelationships[role.key],
      isPrimary: role.is_primary,
    }));
}

export type CompanyEditorCopy = {
  productsIntro: string;
  productsEmpty: string;
  facilitiesIntro: string;
  facilitiesEmpty: string;
  marketsIntro: string;
  marketsEmpty: string;
  contactsIntro: string;
  contactsEmpty: string;
};

const defaultCopy: CompanyEditorCopy = {
  productsIntro: "Presenta le famiglie di prodotto, gestisci le specifiche e segui i cataloghi tecnici della tua azienda.",
  productsEmpty: "Non hai ancora associato prodotti al profilo. Seleziona le famiglie effettivamente prodotte, distribuite, lavorate o utilizzate.",
  facilitiesIntro: "Descrivi le sedi operative e le competenze effettivamente disponibili. I dati verificati dalla piattaforma restano protetti.",
  facilitiesEmpty: "Nessuna sede registrata. Aggiungi soltanto sedi reali, senza attribuire lavorazioni o attrezzature automaticamente.",
  marketsIntro: "Dichiara i settori nei quali opera l'azienda, senza inferire clienti o commesse.",
  marketsEmpty: "Nessun settore dichiarato. Seleziona soltanto i mercati in cui opera la tua azienda.",
  contactsIntro: "Gestisci i contatti pubblici con revisione separata; i contatti privati della Commercial Memory non vengono esposti.",
  contactsEmpty: "Nessun contatto pubblico configurato. Puoi registrare un riferimento reale e decidere se mantenerlo in bozza o richiederne la pubblicazione.",
};
const roleCopy: Record<string, CompanyEditorCopy> = {
  producer: {
    productsIntro: "Indica ciò che produci e collega norme, gradi e dimensioni solo se documentati. I cataloghi tecnici si gestiscono qui.",
    productsEmpty: "Nessuna famiglia prodotta dichiarata. Aggiungi le famiglie effettivamente realizzate, poi le specifiche e i cataloghi disponibili.",
    facilitiesIntro: "Registra stabilimenti e competenze produttive dichiarate per ciascuna sede, senza dedurre capacità o macchinari.",
    facilitiesEmpty: "Nessuno stabilimento o altra sede registrata. Indica una sede reale e, se note, le lavorazioni disponibili.",
    marketsIntro: "Indica i settori effettivamente serviti dalla produzione, senza attribuire clienti non dichiarati.",
    marketsEmpty: "Nessun settore servito dichiarato. Seleziona i mercati nei quali operi realmente.",
    contactsIntro: "Gestisci riferimenti commerciali, tecnici e qualità: la pubblicazione richiede la revisione prevista.",
    contactsEmpty: "Nessun contatto pubblico. Puoi registrare un ufficio commerciale o tecnico reale e scegliere la visibilità.",
  },
  trader_distributor: {
    productsIntro: "Dichiara le famiglie commercializzate e quelle tenute a stock. Le quantità effettive si gestiscono separatamente in Stock e arrivi.",
    productsEmpty: "Nessuna famiglia commercializzata registrata. Indica ciò che distribuisci; le giacenze si aggiornano in Stock e arrivi.",
    facilitiesIntro: "Dichiara magazzini, sedi commerciali e relativi servizi, senza inventare disponibilità o capacità.",
    facilitiesEmpty: "Nessun magazzino o altra sede registrata. Aggiungi le sedi reali dalle quali operi.",
    marketsIntro: "Seleziona i settori e i mercati effettivamente serviti dalla distribuzione.",
    marketsEmpty: "Nessun mercato servito dichiarato. Registra soltanto i settori in cui operi.",
    contactsIntro: "Gestisci riferimenti commerciali e logistici pubblicabili, separati dai contatti privati.",
    contactsEmpty: "Nessun contatto pubblico. Puoi registrare un ufficio vendite o logistica reale, con pubblicazione governata.",
  },
  processor_service_provider: {
    productsIntro: "Dichiara le famiglie che lavori e collega le lavorazioni alle sedi reali. Non vengono attribuiti macchinari automaticamente.",
    productsEmpty: "Nessuna famiglia lavorata dichiarata. Indica i materiali che trasformi e registra le lavorazioni effettive nelle sedi.",
    facilitiesIntro: "Associa lavorazioni e servizi industriali alle sedi in cui sono realmente disponibili.",
    facilitiesEmpty: "Nessuna sede o lavorazione registrata. Crea una sede reale e associa solo le competenze dichiarabili.",
    marketsIntro: "Dichiara i settori per i quali esegui lavorazioni o servizi, senza inferire clienti.",
    marketsEmpty: "Nessun settore servito dichiarato. Indica i mercati nei quali effettui lavorazioni.",
    contactsIntro: "Gestisci riferimenti tecnici e commerciali, mantenendo separati quelli privati.",
    contactsEmpty: "Nessun contatto pubblico. Puoi registrare un riferimento tecnico o commerciale e richiederne la pubblicazione.",
  },
  end_user: {
    productsIntro: "Registra i materiali effettivamente utilizzati. Non vengono dedotti volumi d'acquisto, richieste o fabbisogni.",
    productsEmpty: "Nessun materiale utilizzato dichiarato. Indica le famiglie realmente impiegate, senza stimare consumi o acquisti.",
    facilitiesIntro: "Descrivi le sedi nelle quali opera l'azienda e le eventuali competenze esplicitamente dichiarate.",
    facilitiesEmpty: "Nessuna sede registrata. Aggiungi solo le sedi operative reali, senza dedurre impianti o capacità.",
    marketsIntro: "Dichiara i settori in cui opera l'azienda, indipendentemente da eventuali esigenze d'acquisto.",
    marketsEmpty: "Nessun settore operativo dichiarato. Registra il contesto industriale reale dell'azienda.",
    contactsIntro: "Gestisci riferimenti acquisti e tecnici pubblicabili; i contatti commerciali privati restano separati.",
    contactsEmpty: "Nessun contatto pubblico. Puoi registrare un ufficio acquisti o tecnico e scegliere se mantenerlo in bozza.",
  },
};

export function getCompanyEditorCopy(roles: readonly CompanyEditorRole[]): CompanyEditorCopy {
  const primary = getCompanyEditorPriorities(roles).primaryRole;
  return primary ? roleCopy[primary] : defaultCopy;
}

/** Stable, read-only reordering. Unknown and secondary-role items remain available. */
export function prioritizeCompanyEditorItems<T>(
  items: readonly T[],
  priority: readonly string[],
  getKey: (item: T) => string,
): T[] {
  const ranks = new Map(priority.map((key, index) => [key, index]));
  return items
    .map((item, index) => ({
      item,
      index,
      rank: ranks.get(getKey(item).trim().toLowerCase()) ?? priority.length,
    }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map(({ item }) => item);
}
