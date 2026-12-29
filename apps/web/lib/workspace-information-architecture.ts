import { appRoutes, legacyRoutes } from "@/lib/routes";

export type WorkspacePrimarySpace =
  | "home"
  | "commercial"
  | "rfq"
  | "network"
  | "marketplace"
  | "knowledge";

export type WorkspaceContextKey =
  | "commercial:home"
  | "commercial:search"
  | "commercial:products"
  | "commercial:companies"
  | "commercial:assistant"
  | "commercial:analysis"
  | "commercial:intelligence:explorer"
  | "commercial:intelligence:prices"
  | "commercial:intelligence:market"
  | "commercial:intelligence:reengagement"
  | "commercial:intelligence:demand"
  | "commercial:intelligence:conversion"
  | "commercial:intelligence:relationships"
  | "rfq:home"
  | "rfq:archive"
  | "rfq:distinta"
  | "rfq:inbox"
  | "rfq:suppliers"
  | "rfq:intelligence"
  | "network:directory"
  | "network:connections"
  | "network:saved"
  | "network:following"
  | "network:activity"
  | "network:inquiries"
  | "network:profile"
  | "marketplace:opportunities"
  | "marketplace:inbox"
  | "marketplace:suppliers"
  | "marketplace:intelligence"
  | "marketplace:rfq-hub"
  | "marketplace:notifications"
  | "marketplace:requests"
  | "marketplace:responses"
  | "marketplace:new"
  | "knowledge:home"
  | "knowledge:professor"
  | "knowledge:guides"
  | "knowledge:explorer"
  | "knowledge:catalog"
  | "knowledge:standards"
  | "knowledge:grades"
  | "knowledge:tubes";

export type WorkspaceNavigationContext = {
  primary: WorkspacePrimarySpace;
  context: WorkspaceContextKey | null;
};

// The three persistent Commerciale destinations classify existing deep links
// without changing their routes, authentication or data ownership.
export type CommercialNavigationArea = "commercial:home" | "commercial:companies" | "commercial:analysis";

export function getCommercialNavigationArea(context: WorkspaceContextKey | null): CommercialNavigationArea {
  if (context === "commercial:companies" || context === "commercial:intelligence:relationships") {
    return "commercial:companies";
  }
  if (context === "commercial:analysis" || context === "commercial:products" ||
      context?.startsWith("commercial:intelligence:")) {
    return "commercial:analysis";
  }
  // RFQ Hub, saved distinte, historic offers, search and assistant stay within
  // Attività even when opened via legacy bookmarks.
  return "commercial:home";
}

function isPath(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(href + "/");
}

function isAnyPath(pathname: string, hrefs: string[]) {
  return hrefs.some((href) => isPath(pathname, href));
}

// RFQ Hub owns procurement and private supplier workflows, including old
// Marketplace URLs. This resolution must happen before Marketplace routing.
function rfqContext(pathname: string): WorkspaceContextKey {
  if (isPath(pathname, appRoutes.rfqHub.savedDistinte)) return "rfq:archive";
  if (isPath(pathname, appRoutes.rfqHub.createDistinta)) return "rfq:distinta";
  if (isAnyPath(pathname, [appRoutes.rfqHub.inbox, appRoutes.marketplace.procurementInbox])) {
    return "rfq:inbox";
  }
  if (isAnyPath(pathname, [appRoutes.rfqHub.suppliers, appRoutes.marketplace.suppliers])) {
    return "rfq:suppliers";
  }
  if (isAnyPath(pathname, [appRoutes.rfqHub.intelligence, appRoutes.marketplace.procurementIntelligence])) {
    return "rfq:intelligence";
  }
  if (isPath(pathname, appRoutes.rfqHub.priceRequests)) return "rfq:home";
  return "rfq:home";
}

function marketplaceContext(pathname: string): WorkspaceContextKey {
  if (isPath(pathname, appRoutes.marketplace.procurementInbox)) {
    return "marketplace:inbox";
  }
  if (isPath(pathname, appRoutes.marketplace.suppliers)) {
    return "marketplace:suppliers";
  }
  if (isPath(pathname, appRoutes.marketplace.procurementIntelligence)) {
    return "marketplace:intelligence";
  }
  if (isPath(pathname, appRoutes.marketplace.rfqHub)) {
    return "marketplace:rfq-hub";
  }
  if (isPath(pathname, appRoutes.marketplace.notifications)) {
    return "marketplace:notifications";
  }
  if (isPath(pathname, appRoutes.marketplace.responses)) {
    return "marketplace:responses";
  }
  if (isPath(pathname, appRoutes.marketplace.newRequest)) {
    return "marketplace:new";
  }
  if (isPath(pathname, "/marketplace/opportunities")) {
    return "marketplace:opportunities";
  }
  if (isPath(pathname, appRoutes.marketplace.myRequests)) {
    return "marketplace:requests";
  }

  const segments = pathname.split("/").filter(Boolean);
  if (segments[0] === "marketplace" && segments.length === 2) {
    return "marketplace:requests";
  }

  return "marketplace:opportunities";
}

function networkContext(pathname: string): WorkspaceContextKey {
  if (isPath(pathname, appRoutes.network.manage)) return "network:profile";
  if (isPath(pathname, appRoutes.network.connections)) return "network:connections";
  if (isPath(pathname, appRoutes.network.saved)) return "network:saved";
  if (isPath(pathname, appRoutes.network.following)) return "network:following";
  if (isPath(pathname, appRoutes.network.activity)) return "network:activity";
  if (isPath(pathname, appRoutes.network.inquiries)) return "network:inquiries";
  return "network:directory";
}

function knowledgeContext(pathname: string): WorkspaceContextKey {
  if (isPath(pathname, appRoutes.knowledge.professor) || isPath(pathname, appRoutes.knowledge.assistant)) return "knowledge:professor";
  if (isPath(pathname, appRoutes.knowledge.guides)) return "knowledge:guides";
  if (
    isAnyPath(pathname, [
      appRoutes.knowledge.explorer,
      legacyRoutes.knowledgeExplorer,
    ])
  ) {
    return "knowledge:explorer";
  }
  if (isPath(pathname, appRoutes.knowledge.catalog)) return "knowledge:catalog";
  if (isPath(pathname, appRoutes.knowledge.schoolStandards)) return "knowledge:standards";
  if (isPath(pathname, appRoutes.knowledge.schoolGrades)) return "knowledge:grades";
  if (isPath(pathname, appRoutes.knowledge.schoolTubes)) return "knowledge:tubes";
  return "knowledge:home";
}

function commercialContext(pathname: string): WorkspaceContextKey {
  if (isPath(pathname, appRoutes.commercial.analysis)) return "commercial:analysis";
  if (
    isAnyPath(pathname, [
      appRoutes.commercial.search,
      legacyRoutes.search,
      "/commercial/rfqs",
      "/commercial/offers",
      "/commercial/orders",
      "/commercial/conversations",
      "/rfqs",
      "/offers",
      "/orders",
      "/conversations",
    ])
  ) {
    return "commercial:search";
  }
  if (isAnyPath(pathname, [appRoutes.commercial.products, legacyRoutes.products])) {
    return "commercial:products";
  }
  if (isAnyPath(pathname, [appRoutes.commercial.companies, legacyRoutes.customers])) {
    return "commercial:companies";
  }
  if (isAnyPath(pathname, [appRoutes.commercial.assistant, legacyRoutes.assistant])) {
    return "commercial:assistant";
  }
  if (isAnyPath(pathname, [appRoutes.commercial.explorer, appRoutes.commercial.knowledgeExplorer, legacyRoutes.explorer])) {
    return "commercial:intelligence:explorer";
  }
  if (isAnyPath(pathname, [appRoutes.commercial.priceIntelligence, legacyRoutes.priceIntelligence])) {
    return "commercial:intelligence:prices";
  }
  if (isAnyPath(pathname, [appRoutes.commercial.marketIntelligence, legacyRoutes.marketIntelligence])) {
    return "commercial:intelligence:market";
  }
  if (isPath(pathname, appRoutes.commercial.crossThreadRelationships)) {
    return "commercial:intelligence:relationships";
  }
  if (isPath(pathname, appRoutes.commercial.reengagement)) {
    return "commercial:intelligence:reengagement";
  }
  if (isPath(pathname, appRoutes.commercial.demand)) {
    return "commercial:intelligence:demand";
  }
  if (isPath(pathname, appRoutes.commercial.conversion)) {
    return "commercial:intelligence:conversion";
  }
  return "commercial:home";
}

export function getWorkspaceNavigationContext(
  pathname: string,
): WorkspaceNavigationContext {
  if (
    isAnyPath(pathname, [
      appRoutes.rfqHub.home,
      appRoutes.marketplace.rfqHub,
      appRoutes.marketplace.procurementInbox,
      appRoutes.marketplace.suppliers,
      appRoutes.marketplace.procurementIntelligence,
      appRoutes.rfqHub.priceRequests,
    ])
  ) {
    // Procurement is one part of the Commercial workspace, not a primary destination.
    return { primary: "commercial", context: rfqContext(pathname) };
  }

  if (isPath(pathname, appRoutes.network.directory)) {
    return { primary: "network", context: networkContext(pathname) };
  }

  if (isPath(pathname, appRoutes.marketplace.home)) {
    return {
      primary: "marketplace",
      context: marketplaceContext(pathname),
    };
  }

  if (
    isAnyPath(pathname, [
      appRoutes.knowledge.workspace,
      appRoutes.knowledge.explorer,
      legacyRoutes.knowledgeExplorer,
    ])
  ) {
    return { primary: "knowledge", context: knowledgeContext(pathname) };
  }

  if (
    isAnyPath(pathname, [
      appRoutes.commercial.home,
      // TEAM-PROFILES2 (26 Nov 2026): «Team e profili» is a voice of Direzione
      // aziendale, so the Commerciale sidebar stays visible there.
      appRoutes.company.team,
      legacyRoutes.search,
      legacyRoutes.products,
      legacyRoutes.customers,
      legacyRoutes.assistant,
      legacyRoutes.explorer,
      legacyRoutes.priceIntelligence,
      legacyRoutes.marketIntelligence,
      "/rfqs",
      "/offers",
      "/orders",
      "/conversations",
    ])
  ) {
    return { primary: "commercial", context: commercialContext(pathname) };
  }

  return { primary: "home", context: null };
}
