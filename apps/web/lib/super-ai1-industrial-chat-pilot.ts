// Independent, server-evaluated D.4 pilot. No production or general preview enablement.
type Scope = { organizationId: string; userId: string; role?: string };
type Env = Readonly<Record<string, string | undefined>>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const TARGETS = new Set(["http://127.0.0.1:54321","https://lwrrrphakpbjhbzljqhn.supabase.co"]);
export function industrialChatPilotAllowed(scope: Scope, env: Env = process.env): boolean {
  if (env.SUPER_AI1_INDUSTRIAL_CHAT_ENABLED !== "1" || env.VERCEL_ENV === "production") return false;
  if (!TARGETS.has((env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/,""))) return false;
  if (!scope || !UUID.test(scope.organizationId) || !UUID.test(scope.userId)) return false;
  if (scope.role !== undefined && scope.role !== "admin" && scope.role !== "member") return false;
  const raw = env.SUPER_AI1_INDUSTRIAL_CHAT_ACTORS;
  if (!raw || raw.length > 800) return false;
  const pairs = raw.split(",").map(x => x.trim());
  if (pairs.length > 10 || new Set(pairs).size !== pairs.length ||
    pairs.some(p => p.split(":").length !== 2 || !p.split(":").every(id => UUID.test(id)))) return false;
  return pairs.includes(scope.organizationId + ":" + scope.userId);
}
