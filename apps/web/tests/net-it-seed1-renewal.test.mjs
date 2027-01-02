import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as jsxRuntime from "react/jsx-runtime";

const route = new URL("../app/(italian)/(platform)/platform/company-discovery/scale15k/", import.meta.url);
const source = readFileSync(new URL("actions.ts", route), "utf8");
const page = readFileSync(new URL("page.tsx", route), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const root = "/platform/company-discovery/scale15k";
const expiry = "2026-12-11T12:22:40.660980+00:00";
const active = { contract: "net-it-seed1-status-v1", enabled: true, active: true, daily_crawl_cap: 5000, expires_at: expiry };
const updated = { contract: "net-it-seed1-policy-v1", enabled: true, daily_crawl_cap: 5000,
  expires_at: "2027-03-08T12:00:00+00:00", publication_authorized: false };
const note = "Rinnovo l'autorizzazione alla ricerca dei domini aziendali italiani mantenendo il limite esistente.";

function form(overrides = {}) {
  const data = new FormData();
  for (const [key, value] of Object.entries({ attested: "on", policy_note: note,
    expected_expires_at: expiry, expected_daily_crawl_cap: "5000", ...overrides })) {
    if (value !== null) data.set(key, value);
  }
  return data;
}

function setup({ owner = true, status = active, result = updated, accessError = null,
  statusError = null, writeError = null, denyPermission } = {}) {
  const calls = [];
  const redirect = (url) => { throw Object.assign(new Error("redirect"), { url }); };
  const stubs = {
    "next/cache": { revalidatePath: (path) => calls.push(["revalidate", path]) },
    "next/navigation": { redirect },
    "@/lib/platform-admin": { requirePlatformPermission: async (permission) => {
      calls.push(["permission", permission]);
      if (permission === denyPermission) throw new Error("Permission denied");
    } },
    "@/lib/supabase/server": { createClient: async () => ({ rpc: async (name, args) => {
      calls.push(["rpc", name, args]);
      if (name === "platform_access_context") return { data: { is_platform_owner: owner }, error: accessError };
      if (name === "net_it_seed1_status") return { data: status, error: statusError };
      if (name === "net_it_seed1_renew_policy") return { data: result, error: writeError };
      throw new Error(`Unexpected RPC: ${name}`);
    } }) },
    "@/lib/user-facing-error": {},
  };
  const exports = {};
  runInNewContext(compiled, { exports, require: (name) => {
    if (!Object.hasOwn(stubs, name)) throw new Error(`Unexpected import: ${name}`);
    return stubs[name];
  } });
  return { calls, renew: exports.renewSeed1Policy };
}
const writeCalls = (calls) => calls.filter((entry) => entry[1] === "net_it_seed1_renew_policy");
const redirects = (field) => (error) => typeof error.url === "string" && error.url.startsWith(`${root}?${field}=`);

test("active owner renewal sends the reviewed snapshot once to the atomic owner RPC", async () => {
  const { calls, renew } = setup();
  await assert.rejects(renew(form({ daily_crawl_cap: "1", valid_days: "999" })), redirects("message"));
  assert.deepEqual(calls.map((entry) => entry.slice(0, 2)), [
    ["permission", "platform.settings.manage"], ["permission", "discovery.run"],
    ["rpc", "platform_access_context"], ["rpc", "net_it_seed1_status"],
    ["rpc", "net_it_seed1_renew_policy"], ["revalidate", root],
  ]);
  assert.deepEqual({ ...writeCalls(calls)[0][2] }, {
    p_expected_expires_at: expiry, p_expected_daily_crawl_cap: 5000, p_attested: true, p_note: note,
  });
});

test("owner authorization and explicit attestation are mandatory before any policy write", async () => {
  for (const [options, inputs] of [
    [{ owner: false }, {}], [{ owner: "true" }, {}], [{ accessError: {} }, {}],
    [{}, { attested: null }], [{}, { policy_note: "short" }], [{}, { policy_note: "a".repeat(2001) }],
  ]) {
    const { calls, renew } = setup(options);
    await assert.rejects(renew(form(inputs)), redirects("error"));
    assert.equal(writeCalls(calls).length, 0);
  }
  const { calls, renew } = setup({ denyPermission: "discovery.run" });
  await assert.rejects(renew(form()), /Permission denied/);
  assert.equal(writeCalls(calls).length, 0);
});

test("expired, revoked, malformed, or changed policy fails closed before any write", async () => {
  for (const [options, inputs] of [
    [{ status: { ...active, active: false } }, {}], [{ status: { ...active, enabled: false } }, {}],
    [{ status: { ...active, daily_crawl_cap: 5001 } }, {}], [{ status: { ...active, contract: "unknown" } }, {}],
    [{ status: { ...active, expires_at: "invalid" } }, { expected_expires_at: "invalid" }],
    [{ statusError: {} }, {}], [{}, { expected_expires_at: "2026-12-10T12:00:00Z" }],
    [{}, { expected_daily_crawl_cap: "4999" }],
  ]) {
    const { calls, renew } = setup(options);
    await assert.rejects(renew(form(inputs)), redirects("error"));
    assert.equal(writeCalls(calls).length, 0);
  }
});

test("unexpected receipts cannot be reported as a successful renewal", async () => {
  for (const options of [{ result: { ...updated, publication_authorized: true } },
    { result: { ...updated, daily_crawl_cap: 1200 } }, { result: { ...updated, expires_at: expiry } },
    { writeError: {} }]) {
    const { calls, renew } = setup(options);
    await assert.rejects(renew(form()), redirects("error"));
    assert.equal(writeCalls(calls).length, 1);
    assert.equal(calls.some(([kind]) => kind === "revalidate"), false);
  }
});

const compiledPage = ts.transpileModule(page, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
}).outputText;

async function renderRoute({ owner, status, renew }) {
  const controls = {
    renewSeed1Policy: renew,
    setSeed1Policy: () => { throw new Error("Renewal must not call activation or revocation"); },
  };
  const stubs = {
    "react/jsx-runtime": jsxRuntime,
    "next/link": () => null,
    "./actions": controls,
    "@/lib/platform-admin": { requirePlatformPermission: async () => {},
      getPlatformAccessContext: async () => ({ permissions: [], is_platform_owner: owner }) },
    "@/lib/supabase/server": { createClient: async () => ({ rpc: async (name) => ({
      data: name === "net_it_seed1_status" ? status : null, error: null,
    }) }) },
  };
  const exports = {};
  runInNewContext(compiledPage, { exports, require: (name) => {
    if (!Object.hasOwn(stubs, name)) throw new Error(`Unexpected import: ${name}`);
    return stubs[name];
  } });
  return { tree: await exports.default({ searchParams: Promise.resolve({}) }), controls };
}

function findElements(node, predicate) {
  if (Array.isArray(node)) return node.flatMap((child) => findElements(child, predicate));
  if (!node?.props) return [];
  return [...(predicate(node) ? [node] : []), ...findElements(node.props.children, predicate)];
}

test("the rendered Platform entry point wires the active owner form to the actual renewal action", async () => {
  const { calls, renew } = setup();
  const { tree, controls } = await renderRoute({ owner: true, status: active, renew });
  const [renewalForm] = findElements(tree, (el) => el.type === "form" && el.props.action === renew);
  assert.ok(renewalForm);
  const data = form({ expected_expires_at: null, expected_daily_crawl_cap: null });
  for (const { props } of findElements(renewalForm, (el) => el.type === "input" && el.props.type === "hidden")) {
    data.set(props.name, props.value);
  }
  assert.equal(data.get("expected_expires_at"), expiry);
  assert.equal(data.get("expected_daily_crawl_cap"), "5000");
  assert.equal(findElements(renewalForm, (el) => el.type === "input" && el.props.name === "attested")[0].props.required, true);
  const [revokeForm] = findElements(tree, (el) => el.type === "form" && el.props.action === controls.setSeed1Policy);
  assert.equal(findElements(revokeForm, (el) => el.type === "input" && el.props.name === "enabled")[0].props.value, "false");
  await assert.rejects(renewalForm.props.action(data), redirects("message"));
  assert.equal(writeCalls(calls).length, 1);
});

test("the rendered Platform entry point never exposes renewal to non-owners or for inactive grants", async () => {
  const { renew } = setup();
  for (const [owner, status] of [[false, active], [true, { ...active, active: false }]]) {
    const { tree, controls } = await renderRoute({ owner, status, renew });
    assert.equal(findElements(tree, (el) => el.type === "form" && el.props.action === renew).length, 0);
    const setForms = findElements(tree, (el) => el.type === "form" && el.props.action === controls.setSeed1Policy);
    assert.equal(setForms.length, owner ? 1 : 0);
    if (owner) assert.equal(findElements(setForms[0], (el) => el.type === "input" && el.props.name === "enabled")[0].props.value, "true");
  }
});

test("a database-side stale snapshot is reported without succeeding or revalidating", async () => {
  const { calls, renew } = setup({ writeError: { code: "P0001" } });
  await assert.rejects(renew(form()), (e) => redirects("error")(e) && decodeURIComponent(e.url).includes("cambiata o scaduta"));
  assert.equal(writeCalls(calls).length, 1);
  assert.equal(calls.some(([kind]) => kind === "revalidate"), false);
});
