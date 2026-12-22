import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const js = ts.transpileModule(read("../lib/b2c1-consumer-policy.ts"), {
  compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { consumerPreviewOrigin, consumerEmailAllowed, consumerPath, consumerLocale,
  isConsumerEntry, personalProjectTitle, consumerAccountState } =
  await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));
const env = { VERCEL_ENV:"preview", B2C1_PREVIEW_ENABLED:"1", VERCEL_URL:"sss-qa.vercel.app",
  NEXT_PUBLIC_SUPABASE_URL:"https://lwrrrphakpbjhbzljqhn.supabase.co",
  B2C1_PREVIEW_ALLOWLIST:"qa-a@example.test;qa-b@example.test @example.test" };
test("preview disabled by default, hard-denied in production and with production DB", () => {
  assert.equal(consumerPreviewOrigin({}), null);
  assert.equal(consumerPreviewOrigin(env), "https://sss-qa.vercel.app");
  assert.equal(consumerPreviewOrigin({...env, VERCEL_ENV:"production"}), null);
  assert.equal(consumerPreviewOrigin({...env, NEXT_PUBLIC_SUPABASE_URL:"https://ecrafjdummcdfycznitx.supabase.co"}), null);
  assert.equal(consumerPreviewOrigin({...env, B2C1_PREVIEW_ENABLED:"0"}), null);
  assert.equal(consumerPreviewOrigin({...env, VERCEL_URL:"evil.example/path"}), null);
});
test("local development needs both loopback endpoints and explicit flag", () => {
  const local = {NODE_ENV:"development", B2C1_PREVIEW_ENABLED:"1", NEXT_PUBLIC_SUPABASE_URL:"http://127.0.0.1:54321", B2C1_PREVIEW_ORIGIN:"http://localhost:3000"};
  assert.equal(consumerPreviewOrigin(local), "http://localhost:3000");
  assert.equal(consumerPreviewOrigin({...local, NODE_ENV:"production"}), null);
  assert.equal(consumerPreviewOrigin({...local, B2C1_PREVIEW_ORIGIN:"https://evil.example"}), null);
});
test("exact email allowlist, no domain grants or production enablement", () => {
  assert.equal(consumerEmailAllowed("QA-A@EXAMPLE.TEST",env), true);
  assert.equal(consumerEmailAllowed("qa-c@example.test",env), false);
  assert.equal(consumerEmailAllowed("@example.test",env), false);
  assert.equal(consumerEmailAllowed("qa-a@example.test",{...env,VERCEL_ENV:"production"}), false);
});
test("consumer routes only, no arbitrary callback or locale", () => {
  assert.equal(consumerPath(consumerLocale("en")), "/en/projects");
  assert.equal(consumerPath(consumerLocale("//evil.example")), "/progetti");
  assert.equal(isConsumerEntry("/progetti"), true);
  assert.equal(isConsumerEntry("/en/projects"), true);
  assert.equal(isConsumerEntry("/progetti?next=/dashboard"), false);
  assert.equal(isConsumerEntry("//evil.example"), false);
});
test("lifecycle and acceptance fail closed", () => {
  const active = {authenticated:true,access_suspended:false};
  const accepted = {authenticated:true,accepted:true};
  assert.equal(consumerAccountState(active,accepted),"ready");
  assert.equal(consumerAccountState({...active,access_suspended:true},accepted),"denied");
  assert.equal(consumerAccountState(active,{...accepted,accepted:false}),"legal");
  assert.equal(consumerAccountState(null,accepted),"unavailable");
  assert.equal(consumerAccountState(active,null),"unavailable");
  assert.equal(consumerAccountState({authenticated:true},accepted),"unavailable");
});
test("personal project title is bounded and does not accept a forged object", () => {
  assert.equal(personalProjectTitle("  Fioriera  "), "Fioriera");
  for (const value of ["","   ","a".repeat(121),"a\nb",{title:"x"},null]) assert.equal(personalProjectTitle(value),null);
});
test("server and SQL keep ownership, lifecycle, admission, and B2B isolation explicit", () => {
  const server = read("../lib/b2c1-consumer-server.ts");
  const actions = read("../app/(italian)/progetti/actions.ts");
  const sql = read("../../../docs/architecture/b2c1-b1-preview-schema.sql");
  assert.match(server,/auth\.getUser\(\)/);
  assert.match(server,/email_confirmed_at/);
  assert.match(server,/b2c1_preview_admissions/);
  assert.match(actions,/registrationAllowedFor\(email\)/);
  assert.match(actions,/owner_user_id: context\.userId/);
  assert.doesNotMatch(actions,/buyer_create_distinta_snapshot|default_organization_for_user|claim_pending_organization_invitations|service_role/);
  assert.match(sql,/enable row level security/g);
  assert.match(sql,/owner_user_id = \(select auth\.uid\(\)\)/g);
  assert.match(sql,/lr5_account_lifecycle_state/);
  assert.match(sql,/lr5_current_legal_acceptance_state/);
  assert.doesNotMatch(sql,/grant (?:insert|update|delete).*on public\.b2c1_preview_admissions/i);
});
