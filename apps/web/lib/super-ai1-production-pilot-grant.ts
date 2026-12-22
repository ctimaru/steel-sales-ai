// Founder-authorized, one-time deterministic V1 pilot grant. This is not
// V1 admission, a subscription, billing authority or a generic grant tool.
type Env = Readonly<Record<string, string | undefined>>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const DAY_MS = 86400000;
export const PILOT_CONFIRMATION = "ATTIVA 30 GIORNI";
const BATCH = "super-ai1-v1-production-pilot-20261214";

export type PilotScope = {
  organizationId: string;
  userId: string;
  pair: string;
};
export type PilotActionState = {
  status: "idle" | "error" | "success";
  message: string;
  eventId?: string;
  expiresAt?: string;
};

export function productionPilotScope(env: Env = process.env): PilotScope | null {
  if (env.VERCEL_ENV !== "production" ||
      (env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "") !== "https://ecrafjdummcdfycznitx.supabase.co") return null;
  // Grant must precede V1 enablement. Unknown flag values fail closed.
  if (env.SUPER_AI1_V1_ENABLED && env.SUPER_AI1_V1_ENABLED !== "0") return null;
  const pair = env.SUPER_AI1_V1_ACTORS?.trim() ?? "";
  const parts = pair.split(":");
  if (parts.length !== 2 || !parts.every(id => UUID.test(id)) || parts[0] === parts[1]) return null;
  return { organizationId: parts[0], userId: parts[1], pair };
}

type TeamMember = {
  user_id?: unknown;
  role?: unknown;
  status?: unknown;
  business_role?: unknown;
  email?: unknown;
};
export function verifiedPilotMember(team: unknown, scope: PilotScope, operatorId: string): { email: string } | null {
  if (!team || typeof team !== "object" || !UUID.test(operatorId) || operatorId === scope.userId) return null;
  const data = team as { organization_id?: unknown; members?: unknown };
  if (data.organization_id !== scope.organizationId || !Array.isArray(data.members)) return null;
  const members = data.members.filter((value): value is TeamMember => !!value && typeof value === "object");
  const operators = members.filter(m => m.user_id === operatorId);
  const targets = members.filter(m => m.user_id === scope.userId);
  if (operators.length !== 1 || targets.length !== 1) return null;
  const operator = operators[0], target = targets[0];
  if (operator.role !== "admin" || operator.status !== "active" ||
      target.role !== "member" || target.business_role !== "purchasing" || target.status !== "active" ||
      typeof target.email !== "string" || !target.email.trim()) return null;
  return { email: target.email };
}

export function productionPilotGrant(scope: PilotScope, confirmedPair: unknown, confirmation: unknown, now = Date.now()) {
  if (confirmedPair !== scope.pair || confirmation !== PILOT_CONFIRMATION ||
      !UUID.test(scope.organizationId) || !UUID.test(scope.userId) ||
      scope.pair !== scope.organizationId + ":" + scope.userId ||
      !Number.isSafeInteger(now) || now <= 0 || !Number.isFinite(new Date(now + 30 * DAY_MS).getTime())) return null;
  return {
    p_organization_id: scope.organizationId,
    p_module: "producers",
    p_territory: "IT",
    p_event_type: "granted",
    p_source_kind: "pilot",
    p_source_reference: BATCH,
    // Stable per tenant and approval batch. A repeated submission cannot
    // extend expiry or produce a second grant via the canonical RPC.
    p_idempotency_key: BATCH + ":" + scope.organizationId,
    p_expires_at: new Date(now + 30 * DAY_MS).toISOString(),
  } as const;
}

export function validPilotReceipt(value: unknown): value is { event_id: string; product_key: string; event_type: string } {
  if (!value || typeof value !== "object") return false;
  const v = value as { event_id?: unknown; product_key?: unknown; event_type?: unknown };
  return typeof v.event_id === "string" && UUID.test(v.event_id) &&
    v.product_key === "network_pro_producers_it" && v.event_type === "granted";
}
