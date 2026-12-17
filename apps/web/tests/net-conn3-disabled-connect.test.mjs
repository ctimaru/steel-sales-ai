import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
const ui=read("../components/network-compact-experience.tsx");
const profile=read("../app/(italian)/(workspace)/network/[id]/page.tsx");
const overview=read("../components/network-profile-overview.tsx");

test("NET-UX3.B non-active companies show an informative status, never an action",()=>{
  assert.match(ui,/data-testid="network-row-connect-disabled"/);
  assert.doesNotMatch(ui,/role="button" aria-disabled="true"/);
  assert.match(ui,/Non ancora attiva/);
  assert.match(ui,/Connetti sarà disponibile quando l’azienda sarà attiva sulla piattaforma/);
  const disabled=ui.slice(ui.indexOf("function DisabledConnect"),ui.indexOf("function ContactCell"));
  assert.doesNotMatch(disabled,/href=/,"the informative status must never navigate to /connect");
});

test("NET-CONN3 list: only SQL 'unavailable', only for roles that can act, never for discovered records",()=>{
  assert.match(ui,/if\(status==="unavailable"&&canAct&&!company\.discovery_status\)return <DisabledConnect/);
  assert.match(ui,/if\(status==="available"\)return <Link href=\{"\/network\/"\+company\.id\+"\/connect"\}/);
  assert.match(ui,/canAct=\{canCompose\}/);
  // Email-reachable companies keep their contact channel but do not get a fake connection action.
  assert.match(ui,/<DisabledConnect name=\{name\} emailReachable=\{emailReachable\}\/>/);
});

test("NET-CONN3 profile: only eligible recipients get an active connection action",()=>{
  assert.match(profile,/inquiryEligible && canInteract/);
  assert.match(profile,/getInquiryEligibility\(context\.organizationId, id\)/); // NET-PROFILE-FAST1: same company, read in parallel
  assert.match(profile,/inquiryReason !== "self_inquiry"|inquiryEligible && canInteract/);
  assert.doesNotMatch(profile,/data-testid="network-profile-connect-disabled"/);
  assert.doesNotMatch(profile,/Connessione nella piattaforma non disponibile/);
  assert.match(overview,/Sito aziendale/);
});
