import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import ts from "typescript";

const get = path => fs.readFileSync(new URL("../" + path, import.meta.url), "utf8");
const source = get("lib/super-ai1-production-pilot-grant.ts");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }
});
const { productionPilotScope, verifiedPilotMember, productionPilotGrant, validPilotReceipt, PILOT_CONFIRMATION } =
  await import("data:text/javascript;base64," + Buffer.from(outputText).toString("base64"));
const organizationId = "11111111-1111-4111-8111-111111111111";
const userId = "22222222-2222-4222-8222-222222222222";
const operatorId = "33333333-3333-4333-8333-333333333333";
const pair = organizationId + ":" + userId;
const env = { VERCEL_ENV: "production", NEXT_PUBLIC_SUPABASE_URL: "https://ecrafjdummcdfycznitx.supabase.co", SUPER_AI1_V1_ACTORS: pair };
const scope = productionPilotScope(env);
const operator = { user_id: operatorId, role: "admin", status: "active" };
const target = { user_id: userId, role: "member", business_role: "purchasing", status: "active", email: "pilot@example.test" };
const team = { organization_id: organizationId, members: [operator, target] };

test("production grant only before V1 activation, on exact hosted target with one configured pair", () => {
  assert.deepEqual(scope, { organizationId, userId, pair });
  assert.deepEqual(productionPilotScope({ ...env, SUPER_AI1_V1_ENABLED: "0" }), scope);
  for (const overrides of [
    { VERCEL_ENV: "preview" }, { VERCEL_ENV: undefined },
    { NEXT_PUBLIC_SUPABASE_URL: "https://lwrrrphakpbjhbzljqhn.supabase.co" },
    { NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321" },
    { SUPER_AI1_V1_ACTORS: "" }, { SUPER_AI1_V1_ACTORS: "*" },
    { SUPER_AI1_V1_ACTORS: pair + "," + pair },
    { SUPER_AI1_V1_ACTORS: pair + ":unexpected" },
    { SUPER_AI1_V1_ACTORS: organizationId + ":" + organizationId },
    { SUPER_AI1_V1_ENABLED: "1" }, { SUPER_AI1_V1_ENABLED: "true" },
  ]) assert.equal(productionPilotScope({ ...env, ...overrides }), null);
});

test("current same-tenant admin and distinct active ordinary purchasing member required", () => {
  assert.deepEqual(verifiedPilotMember(team, scope, operatorId), { email: target.email });
  assert.equal(verifiedPilotMember(team, scope, userId), null);
  assert.equal(verifiedPilotMember({ ...team, organization_id: userId }, scope, operatorId), null);
  for (const bad of [
    { ...operator, role: "member" }, { ...operator, status: "suspended" }
  ]) assert.equal(verifiedPilotMember({ ...team, members: [bad, target] }, scope, operatorId), null);
  for (const bad of [
    { ...target, role: "admin" }, { ...target, role: "viewer" },
    { ...target, business_role: "salesperson" }, { ...target, status: "suspended" },
    { ...target, email: "" },
  ]) assert.equal(verifiedPilotMember({ ...team, members: [operator, bad] }, scope, operatorId), null);
  assert.equal(verifiedPilotMember({ ...team, members: [operator, target, target] }, scope, operatorId), null);
  assert.equal(verifiedPilotMember({ ...team, members: [] }, scope, operatorId), null);
});

test("explicit confirmation, exact Italy scope and one immutable idempotency key for 30-day grant", () => {
  const now = Date.parse("2026-12-14T12:00:00Z");
  const args = productionPilotGrant(scope, pair, PILOT_CONFIRMATION, now);
  assert.equal(args.p_organization_id, organizationId);
  assert.equal(args.p_module, "producers");
  assert.equal(args.p_territory, "IT");
  assert.equal(args.p_event_type, "granted");
  assert.equal(args.p_source_kind, "pilot");
  assert.equal(args.p_expires_at, "2027-01-13T12:00:00.000Z");
  assert.equal(productionPilotGrant(scope, pair, PILOT_CONFIRMATION, now + 1000).p_idempotency_key, args.p_idempotency_key);
  assert.equal(productionPilotGrant(scope, "wrong", PILOT_CONFIRMATION, now), null);
  assert.equal(productionPilotGrant(scope, pair, "", now), null);
  assert.equal(productionPilotGrant(scope, pair, PILOT_CONFIRMATION, NaN), null);
});

test("canonical receipt and server-side authorization on every submission", () => {
  assert.equal(validPilotReceipt({ event_id: userId, product_key: "network_pro_producers_it", event_type: "granted" }), true);
  assert.equal(validPilotReceipt({ event_id: userId, product_key: "network_pro_producers_eu", event_type: "granted" }), false);
  assert.equal(validPilotReceipt({ event_id: "bad", product_key: "network_pro_producers_it", event_type: "granted" }), false);
  assert.equal(validPilotReceipt(null), false);
  const server = get("lib/super-ai1-production-pilot-server.ts");
  const actions = get("app/(italian)/(platform)/platform/network-activation/pilot/actions.ts");
  assert.match(server, /await requirePlatformConsoleContext\(\)/);
  assert.match(server, /!access\.is_platform_owner \|\| !\(await isPlatformSuperadmin\(\)\)/);
  assert.match(server, /organization\.onboarding_status !== "completed"/);
  assert.match(server, /verifiedPilotMember\(team, scope, access\.user_id\)/);
  assert.ok(actions.indexOf("await readProductionPilotTarget()") < actions.indexOf('rpc("netpro1b_module_event"'));
  assert.match(actions, /!validPilotReceipt\(data\)/);
  assert.doesNotMatch(server + actions, /service_role|SUPABASE_SERVICE|\.insert\(|\.update\(|\.upsert\(|\.delete\(/i);
});
