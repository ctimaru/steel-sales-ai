import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const compact=read("components/network-compact-experience.tsx");
const directory=read("lib/network-compact-directory.ts");
const selection=read("components/network-rfq-selection-bar.tsx");
const pro=read("components/network-producers-entry.tsx");
const saved=read("app/(italian)/(workspace)/network/saved/page.tsx");

test("UX3.C passes an authorized viewer role into the existing server browse, with manual persona override",()=>{
  assert.match(directory,/getFreeNetworkViewerRole\(organizationId\)/);
  assert.match(directory,/activeNetworkPersona\(filters.persona,viewerRole\)/);
  assert.match(directory,/persona:validNetworkPersona\(filters.persona\)/);
  assert.match(compact,/data-testid="network-compact-persona"/);
  assert.match(compact,/persona:role,role:null,np:null/);
  assert.match(compact,/persona:null,role:null,np:null/);
  assert.match(compact,/NETWORK_COMPANY_ROLES.map/);
});

test("COMM3 compares only visible source fields and maintains the existing guarded RFQ handoff",()=>{
  assert.match(compact,/rfqSelection&&accessMode==="pro"&&canCompose/);
  assert.match(compact,/canSelectRfq&&!company.discovery_status&&isRfqReachable/);
  assert.match(compact,/href="\/network\/saved"/);
  assert.match(selection,/comparisons.filter\(company=>selected.includes\(company.id\)\)/);
  assert.match(selection,/serializeNetworkRfqHandoff\(visible,specSummary\)/);
  assert.match(selection,/router.push\(NETWORK_RFQ_RECEIVER_PATH\)/);
  assert.match(selection,/Nessuna richiesta parte automaticamente/);
  assert.match(saved,/rfqSelection && canEdit && saved.length/);
});

test("PRO3 shows only backend-confirmed territory entitlements, never fabricates a grant",()=>{
  assert.match(compact,/getNetworkProAccess\(organizationId\)/);
  assert.match(pro,/access\?\.modules\[module.key\].italy:access\?\.modules\[module.key\].europe/);
  assert.match(pro,/Stato accessi non disponibile/);
  assert.match(pro,/network-active-module-/);
  assert.doesNotMatch(pro,/grant|service_role|checkout\(/i);
});
