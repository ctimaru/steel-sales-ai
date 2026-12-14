// Independent, server-evaluated D.4 pilot. No production or general preview enablement.
type Scope = { organizationId: string; userId: string; role?: string };
type Env = Readonly<Record<string, string | undefined>>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const TARGETS = new Set(["http://127.0.0.1:54321","https://lwrrrphakpbjhbzljqhn.supabase.co"]);
function configuredPairs(env: Env): string[] | null {
  if (env.SUPER_AI1_INDUSTRIAL_CHAT_ENABLED !== "1" || env.VERCEL_ENV === "production") return null;
  if (!TARGETS.has((env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/,""))) return null;
  const raw = env.SUPER_AI1_INDUSTRIAL_CHAT_ACTORS;
  if (!raw || raw.length > 800) return null;
  const pairs = raw.split(",").map(x => x.trim());
  if (pairs.length > 10 || new Set(pairs).size !== pairs.length ||
    pairs.some(p => p.split(":").length !== 2 || !p.split(":").every(id => UUID.test(id)))) return null;
  return pairs;
}
export function industrialChatPilotConfigured(env: Env = process.env): boolean {
  return configuredPairs(env) !== null;
}
export function industrialChatPilotAllowed(scope: Scope, env: Env = process.env): boolean {
  if (!scope || !UUID.test(scope.organizationId) || !UUID.test(scope.userId)) return false;
  if (scope.role !== undefined && scope.role !== "admin" && scope.role !== "member") return false;
  return configuredPairs(env)?.includes(scope.organizationId + ":" + scope.userId) === true;
}

// V1 deterministic release admission is independent of every staging pilot.
// Only exact hosted target/environment pairs may be admitted. Never pass this
// gate to the generative planner, PDF intake, commercial dispatch or billing.
// Pair membership is an additional kill switch, not proof of Auth or PRO.
function v1Pairs(env: Env): string[] | null {
  if (env.SUPER_AI1_V1_ENABLED !== "1") return null;
  const target = (env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "");
  if (!((env.VERCEL_ENV === "preview" && target === "https://lwrrrphakpbjhbzljqhn.supabase.co") ||
        (env.VERCEL_ENV === "production" && target === "https://ecrafjdummcdfycznitx.supabase.co"))) return null;
  const raw = env.SUPER_AI1_V1_ACTORS;
  if (!raw || raw.length > 800) return null;
  const pairs = raw.split(",").map(x => x.trim());
  if (pairs.length > 10 || new Set(pairs).size !== pairs.length ||
    pairs.some(p => p.split(":").length !== 2 || !p.split(":").every(id => UUID.test(id)))) return null;
  return pairs;
}
export function industrialChatV1Configured(env: Env = process.env): boolean {
  return v1Pairs(env) !== null;
}
export function industrialChatV1Allowed(scope: Scope, env: Env = process.env): boolean {
  if (!scope || typeof scope.organizationId !== "string" || typeof scope.userId !== "string" ||
      !UUID.test(scope.organizationId) || !UUID.test(scope.userId) ||
      (scope.role !== "admin" && scope.role !== "member")) return false;
  return v1Pairs(env)?.includes(scope.organizationId + ":" + scope.userId) === true;
}

// These combined gates belong exclusively to the deterministic conversation.
// The caller must independently verify a genuine session and current write role;
// the B.2 readers revalidate actual tenant, lifecycle, legal state and PRO rights.
export function industrialChatAccessConfigured(env: Env = process.env): boolean {
  return industrialChatPilotConfigured(env) || industrialChatV1Configured(env);
}
export function industrialChatAccessAllowed(scope: Scope, env: Env = process.env): boolean {
  return industrialChatPilotAllowed(scope, env) || industrialChatV1Allowed(scope, env);
}
