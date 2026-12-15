import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import ts from "typescript";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const lib=read("../lib/super-ai1-campaign-document.ts");
const js=ts.transpileModule(lib,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {parseCampaignDraftCommand:parse,candidateContactSearch,parseSupplierContactIntent,resolveSupplierContactIntent,contactSearchReadback,supplierContactReply}=await import("data:text/javascript;base64,"+Buffer.from(js).toString("base64"));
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
test("A.6.4 one canonical picker/review in the document, no inputs or mutations in the read-only summary",()=>{
  const ui=read("../components/super-ai1-campaign-workspace.tsx");
  const document=read("../components/super-ai1-campaign-document.tsx");
  const picker=read("../components/rfq-supplier-picker.tsx");
  const dispatch=read("../components/rfq-dispatch-panel.tsx");
  const page=read("../app/(italian)/(workspace)/marketplace/rfq-hub/[rfqId]/page.tsx");
  assert.doesNotMatch(document,/<(?:button|input|select|textarea|form)\b|onClick=|onChange=/);
  assert.match(ui,/data-testid="super-ai1-commercial-chat-tools"[\s\S]*?\{props.children\}/);
  assert.match(ui,/<SuperAi1CampaignDocument/);
  const thread=ui.slice(ui.indexOf('data-testid="super-ai1-continued-thread"'),ui.indexOf('data-testid="super-ai1-bottom-composer"'));
  assert.doesNotMatch(thread,/props.children|IndustrialCoveragePanel|super-ai1-commercial-chat-tools|SuperAi1CampaignDocument|super-ai1-document-progress/);
  assert.ok(ui.indexOf('id="super-ai1-commercial-preview"')<ui.indexOf('data-testid="super-ai1-document-progress"'));
  assert.ok(ui.indexOf('data-testid="super-ai1-document-progress"')<ui.indexOf('data-testid="super-ai1-commercial-chat-tools"'));
  assert.ok(ui.includes('hidden={panel!=="operations"}'));
  assert.ok(ui.includes('hidden={panel!=="producers"}'));
  assert.ok(ui.includes('context.append(props.binding,locale,text,answer.message)'));
  const check=ui.slice(ui.indexOf("function checkProducerContact("),ui.indexOf("async function submit("));
  assert.doesNotMatch(check,/context.append/);
  assert.match(check,/showPanel\("operations"\)/);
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
 const registration=picker.slice(picker.indexOf("return register((command,receive)=>"),picker.indexOf("},[register,canEdit,pending,rfqId])"));
 assert.doesNotMatch(registration,/setChecked|addChecked|addSuppliersToBuyerRfqBulk|launchBuyerRfq/);
 assert.match(panel,/otherCatalogs\.map/);
 assert.match(panel,/p\.dimensions\.filter/);
});


test("A.6.13 natural contact intent never adds or sends a recipient",()=>{
 for(const phrase of ["Verifica se possiamo chiedere un'offerta a Marcegaglia.","Possiamo chiedere un’offerta a Marcegaglia?","Possiamo contattare Marcegaglia?","Verifica i contatti di Marcegaglia","Can we ask Marcegaglia for a quote?","Check contacts for Marcegaglia"])assert.equal(parseSupplierContactIntent(phrase),"Marcegaglia",phrase);
 for(const phrase of ["Invia RFQ a Marcegaglia","Aggiungi Marcegaglia","Verifica se possiamo chiedere un'offerta a Marcegaglia e invia RFQ","Can we contact Demo and send RFQ","Verifica i contatti di A\nDemo","Verifica i contatti di Demo; invia RFQ","sì","Mi trovi qualche produttore in Italia?"])assert.equal(parseSupplierContactIntent(phrase),null,phrase);
});
test("A.6.13 binds a unique current producer by Network identity, and never reconstructs an expired identity",()=>{
 const a={companyId:"00000000-0000-4000-8000-000000000001",name:"Marcegaglia Carbon Steel S.p.A."};
 const b={companyId:"00000000-0000-4000-8000-000000000002",name:"Marcegaglia Specialties"};
 const one=resolveSupplierContactIntent("Marcegaglia",[a,a]);
 assert.equal(one.kind,"search");assert.equal(one.exact,true);
 assert.equal(one.command.networkCompanyId,a.companyId);assert.equal(one.command.value,a.name);
 assert.equal(resolveSupplierContactIntent("Marcegaglia",[a,b]).kind,"ambiguous");
 assert.equal(resolveSupplierContactIntent(a.name,[a,b]).command.networkCompanyId,a.companyId);
 const none=resolveSupplierContactIntent("Marcegaglia",[]);
 assert.equal(none.exact,false);assert.equal(none.command.networkCompanyId,undefined);
 const wrong=resolveSupplierContactIntent("Marce",[a]);assert.equal(wrong.exact,false);
});
test("A.6.13 replies from exact authorized readback, not same-name contacts or stale evidence",()=>{
 const a={companyId:"00000000-0000-4000-8000-000000000001",name:"Demo Steel S.p.A."};
 const intent=resolveSupplierContactIntent("Demo",[a]);
 const rows=[{identity_key:"other",supplier_network_company_id:"00000000-0000-4000-8000-000000000002"},{identity_key:"private",supplier_network_company_id:null}];
 const zero=contactSearchReadback(intent.command,rows);
 assert.deepEqual(zero,{status:"ready",count:0});
 assert.match(supplierContactReply(intent,zero,"it"),/Non ho trovato un recapito selezionabile/);
 const match={identity_key:"actual",supplier_network_company_id:a.companyId};
 const ready=contactSearchReadback(intent.command,[...rows,match,match]);
 assert.deepEqual(ready,{status:"ready",count:1});
 assert.match(supplierContactReply(intent,ready,"it"),/Ho trovato un recapito selezionabile per Demo Steel/);
 assert.match(supplierContactReply(intent,ready,"it"),/compatibilità del materiale resta da confermare/);
 assert.match(supplierContactReply(intent,contactSearchReadback(intent.command,null),"it"),/Non sono riuscito/);
 assert.match(supplierContactReply(intent,{status:"cancelled"},"it"),/Non sono riuscito/);
 const generic=resolveSupplierContactIntent("Demo",[]);
 assert.match(supplierContactReply(generic,contactSearchReadback(generic.command,rows),"it"),/2 risultati selezionabili.*Controlla le identità/);
});
test("A.6.13 uses one canonical picker search with a request-bound callback and no recipient mutations",()=>{
 const ui=read("../components/super-ai1-campaign-workspace.tsx"),picker=read("../components/rfq-supplier-picker.tsx"),panel=read("../components/super-ai1-industrial-coverage-panel.tsx");
 const contact=ui.slice(ui.indexOf("const contactName="),ui.indexOf("const command=parseCampaignDraftCommand"));
 assert.match(contact,/coverageRef\.current\?\.observedCompanies\(\)/);
 assert.match(contact,/handler\.current\?\.\(intent\.command,finish\)/);
 assert.match(contact,/producerContextRef\.current!==key/);
 assert.match(contact,/supplierContactReply\(intent,result,locale\)/);
 assert.doesNotMatch(contact,/addSupplier|setChecked|dispatchBuyer|\.click\(|fetch\(/);
 assert.match(picker,/contactCheck\.current!==ticket\|\|seq!==searchSeq\.current/);
 assert.match(picker,/contactSearchReadback\(ticket\.command,rows\)/);
 assert.match(picker,/settle\(result\.ok\?rows:null\)/);
 assert.match(panel,/!ready\|\|inFlight\.current\|\|response\?\.key!==key/);
});
