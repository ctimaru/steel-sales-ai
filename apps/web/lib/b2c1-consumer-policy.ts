/** B2C1.B.1 — preview-only consumer entry. No role, organization or entitlement is granted. */
type Env = Record<string, string | undefined>;
export type ConsumerLocale = "it" | "en";
export function consumerLocale(value: unknown): ConsumerLocale {
  return value === "en" ? "en" : "it";
}
export function consumerPath(locale: ConsumerLocale): "/progetti" | "/en/projects" {
  return locale === "en" ? "/en/projects" : "/progetti";
}
export function isConsumerEntry(path: unknown): boolean {
  return path === "/progetti" || path === "/en/projects";
}
const STAGING_URL = "https://lwrrrphakpbjhbzljqhn.supabase.co";
function localOrigin(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname)
      && value === url.origin && !!url.port ? url.origin : null;
  } catch { return null; }
}
export function consumerPreviewOrigin(env: Env): string | null {
  if (env.B2C1_PREVIEW_ENABLED !== "1" || env.VERCEL_ENV === "production") return null;
  if (env.VERCEL_ENV === "preview" && env.NEXT_PUBLIC_SUPABASE_URL === STAGING_URL
      && /^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.vercel\.app$/i.test(env.VERCEL_URL ?? "")) {
    return "https://" + env.VERCEL_URL;
  }
  if (!env.VERCEL_ENV && env.NODE_ENV === "development"
      && localOrigin(env.NEXT_PUBLIC_SUPABASE_URL)) {
    return localOrigin(env.B2C1_PREVIEW_ORIGIN);
  }
  return null;
}
export function consumerPreviewEnabled(env: Env): boolean {
  return consumerPreviewOrigin(env) !== null;
}
export function consumerEmailAllowed(email: unknown, env: Env): boolean {
  if (!consumerPreviewEnabled(env) || typeof email !== "string") return false;
  const normalized = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized) || normalized.length > 254) return false;
  return (env.B2C1_PREVIEW_ALLOWLIST ?? "").split(/[,;\s]+/)
    .some(entry => entry.toLowerCase() === normalized);
}
export function personalProjectTitle(value: unknown): string | null {
  if (typeof value !== "string" || /[\x00-\x1f\x7f]/.test(value)) return null;
  const title = value.trim();
  return title.length >= 1 && title.length <= 120 ? title : null;
}
export type ConsumerAccountState = "denied" | "unavailable" | "legal" | "ready";
function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : {};
}
/** Unknown lifecycle/acceptance is never interpreted as permission. */
export function consumerAccountState(lifecycle: unknown, legal: unknown): ConsumerAccountState {
  const life = record(lifecycle), terms = record(legal);
  if (life.authenticated !== true || typeof life.access_suspended !== "boolean") return "unavailable";
  if (life.access_suspended) return "denied";
  if (terms.authenticated !== true || typeof terms.accepted !== "boolean") return "unavailable";
  return terms.accepted ? "ready" : "legal";
}
