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

/** Only a declared primary role changes the editing order. No secondary-role promotion. */
export function getCompanyEditorPriorities(roles: readonly CompanyEditorRole[]): CompanyEditorPriorities {
  const role = roles.find((item) => item.is_primary);
  const primaryRole = role && Object.hasOwn(rolePreferences, role.key) ? role.key : null;
  return {
    primaryRole,
    ...(primaryRole ? rolePreferences[primaryRole] : {
      productRelationships: defaultProductRelationships,
      facilityTypes: defaultFacilities,
      contactTypes: defaultContactTypes,
      newProductRelationship: "distributes",
      newContactType: "general",
      catalogueFirst: false,
    }),
  };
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
