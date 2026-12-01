import "server-only";

/**
 * Temporary invitation-only product pilot, NOT a paid entitlement or Network PRO.
 * Only approved company administrators in these explicitly listed organizations
 * may use the bulk import action. The existing manual editor remains Free.
 */
export function ssp1dStockImportPilotEnabled(organizationId: string): boolean {
  const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
  if (!uuid.test(organizationId)) return false;
  const allowed = process.env.SSP1D_STOCK_IMPORT_PILOT_ORGS;
  if (!allowed) return false;
  return allowed.split(",").some((id) => uuid.test(id.trim()) && id.trim().toLowerCase() === organizationId.toLowerCase());
}
