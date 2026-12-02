/**
 * LOCAL TEST ONLY. Preload into a dedicated Next process with NODE_OPTIONS.
 * Exercises the production Resend transport without making a provider request.
 * Capability links stay in a mode-0600 file in the ephemeral runner directory.
 */
"use strict";

const { createHash } = require("node:crypto");
const { appendFileSync, chmodSync, existsSync, readFileSync, statSync } = require("node:fs");
const path = require("node:path");

function requireLocal(condition) {
  if (!condition) throw new Error("FLOW1 local provider refused unsafe configuration");
}

requireLocal(process.env.FLOW1_LOCAL_PROVIDER === "true" && process.env.CI === "true");
requireLocal(process.env.DEMOTEST23_WEB_URL === "http://127.0.0.1:3000");
requireLocal(process.env.NEXT_PUBLIC_SITE_URL === "http://127.0.0.1:3000");
requireLocal(process.env.NEXT_PUBLIC_SUPABASE_URL === "http://127.0.0.1:54321");
requireLocal(process.env.RESEND_API_KEY === "flow1-local-synthetic");
const temp = process.env.RUNNER_TEMP;
requireLocal(typeof temp === "string" && path.isAbsolute(temp) && statSync(temp).isDirectory());
const capturePath = path.join(temp, "product-flow1-provider.jsonl");
const guardPath = path.join(temp, "product-flow1-provider-guard-codes.txt");
// CI-only non-sensitive guard stages; never store email payloads, URLs or tokens.
function requireRequest(condition, code) {
  if (condition) return;
  appendFileSync(guardPath, code + "\n", { mode: 0o600 });
  chmodSync(guardPath, 0o600);
  requireLocal(false);
}
// Separate explicit offer scope; the default FLOW1 allowlist is unchanged.
const agentsOffers = process.env.NETWORK_AGENTS1_SCOPE === "offers";
const allowedRecipients = new Set(agentsOffers ? ["sales@net-roadmap-producer.example.test", "sales@net-roadmap-trader.example.test"] : ["rfqh14-producer@example.test", "rfqh14-trader@example.test"]);
const originalFetch = globalThis.fetch;
requireLocal(typeof originalFetch === "function");

globalThis.fetch = async function flow1LocalFetch(input, init) {
  const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
  if (url.origin !== "https://api.resend.com") {
    // This dedicated test process needs only Next, the Worker and local Supabase.
    requireLocal(["127.0.0.1", "localhost", "[::1]"].includes(url.hostname));
    // A local endpoint must not redirect this process to an external provider.
    return originalFetch.call(globalThis, input, { ...init, redirect: "error" });
  }

  appendFileSync(guardPath, "resend-intercepted\n", { mode: 0o600 });
  chmodSync(guardPath, 0o600);
  const request = new Request(input, init);
  requireRequest(url.pathname === "/emails" && !url.search && request.method === "POST", "path-method");
  requireRequest(request.headers.get("authorization") === "Bearer flow1-local-synthetic", "auth-header");
  const idempotencyKey = request.headers.get("idempotency-key");
  requireRequest(typeof idempotencyKey === "string" && /^rfqh3-[0-9a-f-]{36}-invite-v1$/.test(idempotencyKey), "idempotency-key");
  const body = await request.json();
  requireRequest(Array.isArray(body.to) && body.to.length === 1 && allowedRecipients.has(body.to[0]), "recipient");
  requireRequest(typeof body.subject === "string" && (agentsOffers ? body.subject.endsWith("NETWORK-AGENTS1.C1 LOCAL 40 TUBI") : body.subject.includes("FLOW1 E2E LOCAL ")), "subject");
  requireRequest(typeof body.text === "string" && typeof body.html === "string", "format");
  const links = body.text.match(/https?:\/\/[^\s<>"']+\/rfq\/respond\/[A-Za-z0-9_-]+/g) ?? [];
  requireRequest(links.length === 1, "invite-count");
  const invite = new URL(links[0]);
  requireRequest(invite.origin === "http://127.0.0.1:3000" && /^\/rfq\/respond\/[A-Za-z0-9_-]{43}$/.test(invite.pathname), "invite-origin-format");
  requireRequest(!invite.search && !invite.hash, "invite-no-query");

  const providerId = "flow1-local-" + createHash("sha256").update(idempotencyKey).digest("hex").slice(0, 32);
  const previous = existsSync(capturePath)
    ? readFileSync(capturePath, "utf8").trim().split("\n").filter(Boolean).map(line => JSON.parse(line))
    : [];
  const existing = previous.find(row => row.idempotencyKey === idempotencyKey);
  if (existing) {
    requireRequest(existing.recipient === body.to[0] && existing.invitePath === invite.pathname && existing.subject === body.subject, "idempotent-match");
  } else {
    appendFileSync(capturePath, JSON.stringify({ recipient: body.to[0], subject: body.subject,
      invitePath: invite.pathname, idempotencyKey, providerId }) + "\n", { mode: 0o600 });
    chmodSync(capturePath, 0o600);
  }
  return new Response(JSON.stringify({ id: providerId }), { status: 200,
    headers: { "content-type": "application/json", "x-flow1-local-provider": "true" } });
};
