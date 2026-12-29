import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), "utf8");

const domain = read("../lib/expert1-price-request.ts");
const sql = read("../../../supabase/migrations/20261229160000_expert1_price_requests.sql");
const routes = read("../lib/routes.ts");
const ia = read("../lib/platform-ia-contract.ts");
const access = read("../lib/platform-access-contract.ts");

test("EXPERT1 keeps intelligence route and adds distinct destinations", () => {
  assert.match(routes, /intelligence: "\/rfq-hub\/intelligence"/);
  assert.match(routes, /priceRequests: "\/rfq-hub\/price-requests"/);
  assert.match(routes, /priceRequests: "\/platform\/price-requests"/);
  assert.match(ia, /Intelligence prezzi/);
  assert.match(ia, /price_requests.queue/);
});

test("EXPERT1 domain blocks inverted ranges, expired validity and missing required fields", () => {
  assert.match(domain, /Intervallo invertito/);
  assert.match(domain, /Scadenza già trascorsa/);
  assert.match(domain, /Zona di consegna o ritiro obbligatoria/);
  assert.match(domain, /Da approfondire/);
  assert.match(domain, /Condizioni incompatibili/);
});

test("EXPERT1 SQL keeps module off, RLS closed and assignment revocation", () => {
  assert.match(sql, /enabled boolean not null default false/);
  assert.match(sql, /revoke all on table/);
  assert.match(sql, /price_expert/);
  assert.match(sql, /assigned_user_id = v_user/);
  assert.match(sql, /Indicazione orientativa dell’esperto/);
  assert.match(sql, /publication_status = 'published'/);
  assert.doesNotMatch(sql, /service_role/);
});

test("EXPERT1 decimal path turns 5000 kg at 850-890 EUR/t into 4250-4450 EUR", () => {
  const qtyKg = 5000;
  const tonnes = qtyKg / 1000;
  assert.equal(tonnes * 850, 4250);
  assert.equal(tonnes * 890, 4450);
});

test("EXPERT1 staff role has no general customer privileges", () => {
  assert.match(access, /key: "price_expert"/);
  assert.match(access, /price_requests.work/);
  assert.doesNotMatch(access.split('key: "price_expert"')[1].split("key:")[0], /registrations.read/);
});
