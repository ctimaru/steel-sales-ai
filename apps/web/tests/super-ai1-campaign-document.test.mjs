import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import ts from "typescript";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const lib=read("../lib/super-ai1-campaign-document.ts");
const js=ts.transpileModule(lib,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {parseCampaignDraftCommand:parse,candidateContactSearch}=await import("data:text/javascript;base64,"+Buffer.from(js).toString("base64"));
test("A.6.4 explicit chat commands affect only the current preparation step",()=>{
  assert.deepEqual(parse("Cerca fornitore: Azienda Demo","suppliers"),{kind:"search",value:"Azienda Demo"});
  assert.equal(parse("Cerca fornitore: Azienda Demo","review"),null);
  assert.deepEqual(parse("Cerca il fornitore Azienda Demo","suppliers"),{kind:"search",value:"Azienda Demo"});
  assert.deepEqual(parse("Messaggio: Buongiorno, richiedo la migliore offerta.","review"),{kind:"message",value:"Buongiorno, richiedo la migliore offerta."});
  assert.equal(parse("Messaggio: Test","suppliers"),null);
  assert.deepEqual(parse("Scrivi ai fornitori: Richiedo disponibilità.","review"),{kind:"message",value:"Richiedo disponibilità."});
  assert.deepEqual(parse("Scadenza: 2027-01-20 12:00","review"),{kind:"deadline",value:"2027-01-20T12:00"});
  for(const s of ["Invia RFQ","Conferma invio","Aggiungi azienda X","Elimina destinatario","Scadenza: 2027-02-31 12:00","Scadenza: domani alle 12","Messaggio: ","Cerca fornitore: A"])for(const phase of ["suppliers","review"])assert.equal(parse(s,phase),null,s);
});
test("A.6.4 one canonical picker/review in chat, no inputs or mutations in the live document",()=>{
  const ui=read("../components/super-ai1-campaign-workspace.tsx");
  const document=read("../components/super-ai1-campaign-document.tsx");
  const picker=read("../components/rfq-supplier-picker.tsx");
  const dispatch=read("../components/rfq-dispatch-panel.tsx");
  const page=read("../app/(italian)/(workspace)/marketplace/rfq-hub/[rfqId]/page.tsx");
  assert.doesNotMatch(document,/<(?:button|input|select|textarea|form)\b|onClick=|onChange=/);
  assert.match(ui,/data-testid="super-ai1-commercial-chat-tools"[\s\S]*?\{props.children\}/);
  assert.match(ui,/<SuperAi1CampaignDocument/);
  assert.equal((ui.match(/\{props.children\}/g)||[]).length,1);
  assert.match(ui,/handler\.current\?\.\(command\)===true/);
  assert.match(page,/recipients:suppliersError\?null:pickerSelected\.map/);
  assert.match(page,/materials:sourceAvailable\?lineRows\.map/);
  assert.match(picker,/command.kind!=="search"\|\|!canEdit\|\|pending/);
  assert.match(picker,/searchReadback\?\.query===clean/);
  assert.match(picker,/setSearchReadback\(\{query:clean,state:result.ok\?"ready":"unavailable"\}\)/);
  assert.match(dispatch,/!isDraft\|\|!canExecute\|\|launchPending\|\|command.kind==="search"/);
  assert.match(dispatch,/setConfirmOpen\(false\);setConfirmChecked\(false\);setTrustedReview\(null\);\s*previewEpoch.current\+\+;setPreviewResult\(null\)/);
  assert.match(dispatch,/if \(commercialPreviewOnly \|\| !confirmOpen \|\| !confirmChecked/);
  assert.doesNotMatch(ui+document,/launchBuyerRfq|addSupplierToBuyerRfq|removeSupplierFromBuyerRfq|prepareTrustedBuyerRfqReview|fetch\(|localStorage|sessionStorage/);
  for(const [name,source] of [["ui",ui],["document",document],["picker",picker],["dispatch",dispatch],["page",page]])assert.deepEqual(ts.createSourceFile(name+".tsx",source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX).parseDiagnostics.map(d=>ts.flattenDiagnosticMessageText(d.messageText,"\n")),[],name);
});

test("A.6.6 empty eligible recommendations never imply a lack of technical producers",()=>{
  const picker=read("../components/rfq-supplier-picker.tsx");
  const empty=picker.slice(picker.indexOf("  function emptyText()"),picker.indexOf("  return (",picker.indexOf("  function emptyText()")));
  assert.match(empty,/Nessun nuovo fornitore invitabile/);
  assert.match(empty,/perimetro autorizzato/);
  assert.match(empty,/questo non esclude produttori tecnicamente compatibili/);
  assert.doesNotMatch(empty,/Nessuna azienda contattabile del Network lavora/);
  assert.match(picker,/!searchRows && activeTab === "recommended" && !networkEnabled/);
  assert.match(picker,/getBuyerRfqSupplierPicker\(rfqId\)/);
  assert.match(picker,/addSuppliersToBuyerRfqBulk\(/);
});


test("A.6.8 candidate check carries identity, not permission or a recipient mutation",()=>{
 const id="00000000-0000-4000-8000-000000000001";
 assert.deepEqual(candidateContactSearch({companyId:id,name:" Azienda Demo "}),{kind:"search",value:"Azienda Demo",networkCompanyId:id});
 assert.equal(candidateContactSearch({companyId:"invalid",name:"Azienda Demo"}),null);
 assert.equal(candidateContactSearch({companyId:id,name:"A"}),null);
 assert.equal(candidateContactSearch({companyId:id,name:"x".repeat(121)}),null);
 assert.equal(candidateContactSearch({companyId:id,name:"Azienda\nDemo"}),null);
 assert.deepEqual(parse("Cerca fornitore: Azienda Demo","suppliers"),{kind:"search",value:"Azienda Demo"});
 const ui=read("../components/super-ai1-campaign-workspace.tsx");
 const picker=read("../components/rfq-supplier-picker.tsx");
 const panel=read("../components/super-ai1-industrial-coverage-panel.tsx");
 assert.match(ui,/candidateContactSearch\(company\)/);
 assert.match(ui,/onCheckContact=\{checkProducerContact\}/);
 assert.match(ui,/row\.networkCompanyId\?\[row\.networkCompanyId\]:\[\]/);
 assert.match(panel,/commercialCompanyIds\?\.includes\(companyId\)/);
 assert.match(picker,/row\.supplier_network_company_id===candidateFocus\.companyId/);
 assert.match(picker,/searchSeq\.current\+\+;setSearchReadback\(null\);setSearchRows\(\[\]\)/);
 assert.match(picker,/networkCompanyId:row\.supplier_network_company_id\?\?null/);
 const registration=picker.slice(picker.indexOf("return register(command=>"),picker.indexOf("},[register,canEdit,pending])"));
 assert.doesNotMatch(registration,/setChecked|addChecked|addSuppliersToBuyerRfqBulk|launchBuyerRfq/);
 assert.match(panel,/otherCatalogs\.map/);
 assert.match(panel,/p\.dimensions\.filter/);
});
