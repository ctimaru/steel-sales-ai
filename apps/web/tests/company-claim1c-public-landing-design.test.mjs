import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const landing = fs.readFileSync(
  new URL("../app/(italian)/(public)/azienda/page.tsx", import.meta.url),
  "utf8",
);

test("CLAIM1.C public acquisition hero is genuinely responsive and focused on company search", () => {
  assert.match(landing, /company-claim-title/);
  assert.match(landing, /La tua voce/);
  assert.match(landing, /IndustrialLinework/);
  assert.match(landing, /lg:grid-cols-\[minmax\(0,1\.04fr\)_minmax\(0,0\.96fr\)\]/);
  assert.match(landing, /id="ricerca-azienda"/);
  assert.match(landing, /href="#ricerca-azienda"/);
  assert.match(landing, /<PublicCompanyLookup \/>/);
  assert.match(landing, /sm:flex-row/);
  assert.match(landing, /lg:hidden/);
});

test("CLAIM1.C preserves free claim semantics, gated registration, and private Network", () => {
  assert.match(landing, /registrationPilotGateActive\(\)/);
  assert.match(landing, /Accesso pilota su invito/);
  assert.match(landing, /<PilotInviteLink/);
  assert.match(landing, /placement="company_landing"/);
  assert.match(landing, /Gestione del profilo gratuita/);
  assert.match(landing, /Verifichiamo il diritto di rappresentare l’azienda/);
  assert.match(landing, /Il profilo pubblicato è visibile alle aziende registrate con accesso al Network/);
  assert.match(landing, /Network PRO opzionale/);
  assert.doesNotMatch(landing, /href="\/network"/);
  assert.doesNotMatch(landing, /company_ref|claim_ref|company_query|vat_id/);
});

test("CLAIM1.C offers accessible steps, a truthful illustrative preview, and stable SEO", () => {
  assert.match(landing, /aria-labelledby="company-claim-steps"/);
  assert.match(landing, /<ol className=/);
  assert.match(landing, /steps\.map/);
  assert.match(landing, /Anteprima illustrativa · Non rappresenta un profilo aziendale reale/);
  assert.match(landing, /canonical: absoluteUrl\("\/azienda"\)/);
  assert.match(landing, /robots: publicIndexRobots/);
  assert.match(landing, /"@type": "BreadcrumbList"/);
  assert.match(landing, /aria-label="Navigazione pubblica"/);
  assert.match(landing, /focus-visible:outline/);
  assert.match(landing, /href="\/company-data"/);
});
