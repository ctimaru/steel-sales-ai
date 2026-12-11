import { routeCommercialAiIntent, type CommercialAiIntentResult } from "./commercial-ai-native-intent";

/** SUPER-AI1.A.1: offline, bounded orchestration. No DB, provider, dispatch or persistence.
 * Authority and adapters must be supplied by trusted server code, never by a model or client.
 * This is not a replacement for RLS, entitlement checks or the canonical commercial writers.
 */
const REGISTRY = Object.freeze({
  find_industrial_evidence: Object.freeze({ scope: "shared", kind: "company_evidence" }),
  find_technical_evidence: Object.freeze({ scope: "shared", kind: "technical_evidence" }),
  propose_distinta: Object.freeze({ scope: "private", kind: "distinta_preview" }),
  suggest_suppliers: Object.freeze({ scope: "shared", kind: "supplier_evidence" }),
  prepare_rfq_preview: Object.freeze({ scope: "private", kind: "rfq_preview" }),
} as const);
export type AgentTool = keyof typeof REGISTRY;
export const AGENT_REGISTRY_VERSION = 1;
const MAX_STEPS = 5;
const MAX_REFS = 50;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REF = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/;
const own = (value: object, key: PropertyKey) => Object.prototype.hasOwnProperty.call(value, key);

export type AgentScope = { organizationId: string; userId: string };
export type AgentAuthority = AgentScope & {
  active: boolean; allowedTools: readonly string[]; remainingSteps: number; nowMs: number;
};
export type AgentMandate = AgentScope & {
  id: string; revoked: boolean; expiresAtMs: number; allowedTools: readonly string[]; maxSteps: number;
};
export type AgentReference =
  | { scope: "shared"; kind: "company_evidence" | "technical_evidence" | "supplier_evidence"; id: string }
  | (AgentScope & { scope: "private"; kind: "distinta_preview" | "rfq_preview"; id: string });
export type AgentPlan = { intent: CommercialAiIntentResult["intent"]; missing: string[]; tools: AgentTool[] };
export type AgentResult = {
  status: "completed" | "waiting_review" | "needs_clarification" | "blocked" | "no_evidence";
  plan: AgentPlan; completed: AgentTool[]; references: AgentReference[]; reason?: string;
};
export type AgentAdapter = (request: {
  input: string; intent: CommercialAiIntentResult; previous: readonly AgentReference[]; scope: AgentScope;
}) => unknown;
export type AgentRuntime = {
  readAuthority: () => { authority: AgentAuthority; mandate: AgentMandate };
  adapters: Partial<Record<AgentTool, AgentAdapter>>;
};

export function isAgentTool(value: unknown): value is AgentTool {
  return typeof value === "string" && own(REGISTRY, value);
}
function validScope(value: AgentScope): boolean {
  return !!value && typeof value.organizationId === "string" && UUID.test(value.organizationId) &&
    typeof value.userId === "string" && UUID.test(value.userId);
}
function sameScope(a: AgentScope, b: AgentScope): boolean {
  return validScope(a) && validScope(b) && a.organizationId === b.organizationId && a.userId === b.userId;
}
function authorityValid(a: AgentAuthority, m: AgentMandate): boolean {
  return sameScope(a, m) && a.active === true && m.revoked === false &&
    typeof m.id === "string" && UUID.test(m.id) && Number.isSafeInteger(a.nowMs) && a.nowMs >= 0 &&
    Number.isSafeInteger(m.expiresAtMs) && m.expiresAtMs > a.nowMs &&
    Array.isArray(a.allowedTools) && Array.isArray(m.allowedTools) &&
    Number.isSafeInteger(a.remainingSteps) && a.remainingSteps >= 0 &&
    Number.isSafeInteger(m.maxSteps) && m.maxSteps >= 1 && m.maxSteps <= MAX_STEPS;
}
export function authorizeAgentTool(tool: unknown, a: AgentAuthority, m: AgentMandate, used: number): boolean {
  return isAgentTool(tool) && authorityValid(a, m) && Number.isSafeInteger(used) && used >= 0 &&
    used < m.maxSteps && used < a.remainingSteps && a.allowedTools.includes(tool) && m.allowedTools.includes(tool);
}

function parseInput(input: unknown): CommercialAiIntentResult | null {
  return typeof input === "string" && input.trim().length > 0 && input.length <= 12000 && !input.includes("\u0000")
    ? routeCommercialAiIntent(input.trim()) : null;
}
function toPlan(intent: CommercialAiIntentResult | null): AgentPlan {
  if (!intent || intent.intent === "unknown" || intent.missing.length) {
    return { intent: intent?.intent ?? "unknown", missing: intent?.missing.length ? [...intent.missing] : ["obiettivo"], tools: [] };
  }
  const tools: AgentTool[] = intent.intent === "industry_search" ? ["find_industrial_evidence"]
    : intent.intent === "technical_question" ? ["find_technical_evidence"]
    : intent.intent === "distinta_edit" ? ["propose_distinta"]
    : ["propose_distinta", "suggest_suppliers", "prepare_rfq_preview"];
  return { intent: intent.intent, missing: [], tools };
}
export function planAgentMission(input: unknown): AgentPlan {
  return toPlan(parseInput(input));
}

// Only opaque references cross this boundary, never model text, email, prices or documents.
// A reference does not certify a capability, stock, price or entitlement; readers must verify those.
function decodeRefs(tool: AgentTool, raw: unknown, scope: AgentScope): AgentReference[] | null {
  if (!Array.isArray(raw) || raw.length > MAX_REFS) return null;
  const spec = REGISTRY[tool];
  const seen = new Set<string>();
  const refs: AgentReference[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return null;
    const row = item as Record<string, unknown>;
    if (row.scope !== spec.scope || row.kind !== spec.kind || typeof row.id !== "string" || !REF.test(row.id) || seen.has(row.id)) return null;
    const keys = spec.scope === "shared" ? ["scope", "kind", "id"] : ["scope", "kind", "id", "organizationId", "userId"];
    if (Object.keys(row).some(k => !keys.includes(k))) return null;
    seen.add(row.id);
    if (spec.scope === "shared") refs.push({ scope: spec.scope, kind: spec.kind, id: row.id });
    else {
      if (row.organizationId !== scope.organizationId || row.userId !== scope.userId) return null;
      refs.push({ scope: spec.scope, kind: spec.kind, id: row.id, organizationId: scope.organizationId, userId: scope.userId });
    }
  }
  return refs;
}

/** Synchronous fixture runner only. It never saves a draft or performs an external action.
 * A future asynchronous server adapter must independently revalidate actual membership,
 * office permissions, entitlements and every canonical object before each read.
 */
export function runAgentMission(input: unknown, runtime: AgentRuntime): AgentResult {
  const intent = parseInput(input);
  const plan = toPlan(intent);
  const completed: AgentTool[] = [];
  const references: AgentReference[] = [];
  const blocked = (reason: string): AgentResult => ({ status: "blocked", plan, completed: [], references: [], reason });
  if (!intent || plan.missing.length) return { status: "needs_clarification", plan, completed, references };
  try {
    const initial = runtime.readAuthority();
    if (!authorityValid(initial.authority, initial.mandate)) return blocked("authority_denied");
    const scope = { organizationId: initial.authority.organizationId, userId: initial.authority.userId };
    const mandateId = initial.mandate.id;
    for (const tool of plan.tools) {
      const current = runtime.readAuthority();
      if (!sameScope(scope, current.authority) || current.mandate.id !== mandateId ||
          !authorizeAgentTool(tool, current.authority, current.mandate, completed.length) ||
          !completed.every((prior, index) => authorizeAgentTool(prior, current.authority, current.mandate, index))) return blocked("tool_denied");
      const adapter = own(runtime.adapters, tool) ? runtime.adapters[tool] : undefined;
      if (typeof adapter !== "function") return blocked("adapter_unavailable");
      const raw = adapter({ input: input as string, intent: { ...intent, entities: { ...intent.entities }, missing: [...intent.missing] }, previous: references.map(ref => ({ ...ref })), scope: { ...scope } });
      const decoded = decodeRefs(tool, raw, scope);
      if (!decoded) return blocked("invalid_reference");
      const after = runtime.readAuthority();
      if (!sameScope(scope, after.authority) || after.mandate.id !== mandateId ||
          !authorizeAgentTool(tool, after.authority, after.mandate, completed.length) ||
          !completed.every((prior, index) => authorizeAgentTool(prior, after.authority, after.mandate, index))) return blocked("authority_changed");
      if (!decoded.length) return { status: "no_evidence", plan, completed, references, reason: tool };
      completed.push(tool);
      references.push(...decoded);
    }
    return { status: plan.tools.includes("prepare_rfq_preview") || plan.tools.includes("propose_distinta") ? "waiting_review" : "completed", plan, completed, references };
  } catch {
    return blocked("runtime_unavailable");
  }
}
