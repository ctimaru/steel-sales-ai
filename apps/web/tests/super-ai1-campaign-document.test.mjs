import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {runInNewContext} from "node:vm";
import ts from "typescript";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const lib=read("../lib/super-ai1-campaign-document.ts");
const js=ts.transpileModule(lib,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {parseCampaignDraftCommand:parse,candidateContactSearch,parseSupplierContactIntent,resolveSupplierContactIntent,contactSearchReadback,supplierContactReply,parseCampaignContinuityIntent,existingContactsReadback,existingContactsReply,excludedProducerIds,campaignPreparationPlan,pickerCompanyContactHints,parseCampaignShortDecision,resolveCampaignProducerDecision,currentCampaignDecisionSnapshot,CAMPAIGN_DECISION_TTL}=await import("data:text/javascript;base64,"+Buffer.from(js).toString("base64"));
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
 assert.match(ui,/const companyHints=supplierDocument\?\.rfqId===props\.binding\.rfqId\?supplierDocument\.companyHints\?\?null:null/);
 assert.match(ui,/commercialCompanyIds=\{companyHints\?\.selectableCompanyIds\?\?\[\]\} companyHints=\{companyHints\}/);
 assert.match(panel,/commercialCompanyIds\?\.includes\(companyId\)/);
 assert.match(picker,/row\.supplier_network_company_id===candidateFocus\.companyId/);
 assert.match(picker,/searchSeq\.current\+\+;setSearchReadback\(null\);setSearchRows\(\[\]\)/);
 assert.match(picker,/networkCompanyId:row\.supplier_network_company_id\?\?null/);
 const registration=picker.slice(picker.indexOf("return register((command,receive)=>"),picker.indexOf("},[register,canEdit,pending,rfqId,groupScope"));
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


test("A.6.14 next-step intents are bounded and separate from recipient writes",()=>{
 for(const [phrase,kind] of [["Controlla i miei contatti","contacts"],["Verifichiamo i contatti aziendali","contacts"],["Ho un contatto","manual_contact"],["Voglio inserire un contatto aziendale","manual_contact"],["Quali altri produttori possiamo verificare?","alternatives"],["Proponimi altri produttori","alternatives"],["Prepara il testo della richiesta d’offerta","prepare"],["Prepariamo la richiesta","prepare"],["Mostrami l'anteprima completa","preview"],["E adesso?","next"],["Check my business contacts","contacts"],["I have a business contact","manual_contact"],["Suggest other producers","alternatives"],["Prepare the RFQ message","prepare"],["Show the complete request","preview"]])assert.equal(parseCampaignContinuityIntent(phrase),kind,phrase);
 for(const phrase of ["Invia RFQ","Aggiungi Marcegaglia","Aggiungi un contatto e invia RFQ","Controlla i miei contatti e invia","Prepare the RFQ message and send","Cerca altri produttori","sì","Controlla i miei contatti; invia","Ho un contatto: test@example.invalid","Prepara una bozza\nInvia"])assert.equal(parseCampaignContinuityIntent(phrase),null,phrase);
});
test("A.6.14 counts only the existing selectable contacts, not Network or unreachable rows",()=>{
 const rows=[{identity_key:"a",group:"contacts",reachable:true},{identity_key:"a",group:"contacts",reachable:true},{identity_key:"b",group:"contacts",reachable:false},{identity_key:"c",group:"recommended",reachable:true}];
 assert.deepEqual(existingContactsReadback(rows),{status:"ready",count:1});
 assert.match(existingContactsReply(existingContactsReadback(rows),"it"),/1 contatto selezionabile/);
 assert.match(existingContactsReply(existingContactsReadback([]),"it"),/non ho trovato recapiti/);
 assert.match(existingContactsReply(existingContactsReadback(null),"it"),/Non riesco/);
 assert.doesNotMatch(existingContactsReply(existingContactsReadback(null),"it"),/non ho trovato/);
 const id="00000000-0000-4000-8000-000000000001",other="00000000-0000-4000-8000-000000000002";
 const observed=[{companyId:id,name:"Demo Steel S.p.A."},{companyId:other,name:"Another Producer"}];
 assert.deepEqual(excludedProducerIds({name:"Demo",companyId:id},observed),[id]);
 assert.deepEqual(excludedProducerIds({name:"Demo"},observed),[id]);
 assert.deepEqual(excludedProducerIds({name:"Demo"},[]),[]);
});
test("A.6.14 draft is available before recipients; confirmation is never claimed from incomplete readback",()=>{
 const data={title:"RDO test",materials:[{id:"a",description:"1. CHS",detail:"EN 10210 · S355 · 500 m"},{id:"b",description:"2. RHS",detail:"EN 10219 · 20 barre"}],draftMessage:"Canonical draft",recipients:[]};
 const draft=campaignPreparationPlan("prepare","suppliers",data,null,"it");
 assert.equal(draft.panel,"summary");assert.equal(draft.fullPreview,true);assert.equal(draft.openReview,false);assert.match(draft.message,/Manca ancora almeno un destinatario/);
 assert.match(campaignPreparationPlan("prepare","suppliers",{...data,recipients:null},null,"it").message,/non riesco a verificare i destinatari/);
 assert.equal(campaignPreparationPlan("prepare","suppliers",{...data,materials:null},null,"it").openReview,false);
 assert.equal(campaignPreparationPlan("prepare","suppliers",{...data,recipients:[{id:"r",name:"Demo",email:null}]},null,"it").openReview,false);
 const ready={...data,recipients:[{id:"r",name:"Demo",email:"demo@example.invalid"}]};
 assert.equal(campaignPreparationPlan("prepare","suppliers",ready,null,"it").openReview,true);
 assert.equal(campaignPreparationPlan("preview","suppliers",ready,null,"it").openReview,false);
 const dispatch={rfqId:"r",message:"Edited message",deadline:"2099-12-01T12:00",busy:false};
 assert.match(campaignPreparationPlan("preview","review",ready,dispatch,"it").message,/Non ho inviato nulla/);
 assert.match(campaignPreparationPlan("preview","review",ready,{...dispatch,deadline:""}, "it").message,/scadenza o la verifica non è ancora pronta/);
 assert.match(campaignPreparationPlan("preview","review",ready,null,"it").message,/testo della bozza non è disponibile/);
});
test("A.6.14 document reuses actual draft, picker and canonical review without synthetic clicks",()=>{
 const ui=read("../components/super-ai1-campaign-workspace.tsx"),picker=read("../components/rfq-supplier-picker.tsx"),panel=read("../components/super-ai1-industrial-coverage-panel.tsx"),doc=read("../components/super-ai1-campaign-document.tsx"),page=read("../app/(italian)/(workspace)/marketplace/rfq-hub/[rfqId]/page.tsx"),dispatch=read("../components/rfq-dispatch-panel.tsx");
 const flow=ui.slice(ui.indexOf("const requested="),ui.indexOf("const contactName="));
 assert.match(flow,/requested==="next"&&missing&&props.document.recipients\?\.length===0\?"contacts":requested/);
 assert.match(flow,/handler\.current\?\.\(\{kind:"contacts"\}/);
 assert.match(flow,/handler\.current\?\.\(\{kind:"manual_contact"\}\)/);
 assert.match(flow,/const activePrevious=continuation==="recommend"\?null:missing\?\?\(currentHint\?\.lastCheckedProducerId/);
 assert.match(flow,/excludedProducerIds\(activePrevious,observed\)/);
 assert.match(flow,/presented\.flatMap\(company=>excludedProducerIds\(company,observed\)\)/);
 assert.match(flow,/alternativeReply\(exclusions\)/);
 assert.match(flow,/if\(draft.openReview\)router.push\(props.step3Href\)/);
 assert.doesNotMatch(flow,/addSupplier|setChecked|dispatchBuyer|\.click\(|fetch\(/);
 const registration=picker.slice(picker.indexOf("return register((command,receive)=>"),picker.indexOf("},[register,canEdit,pending,rfqId,groupScope"));
 assert.match(registration,/loadedGroupScope.current===groupScope&&currentGroupScope.current===groupScope&&!loading&&!loadError/);
 assert.match(registration,/setManualOpen\(true\)/);
 assert.doesNotMatch(registration,/setChecked|addChecked|addSuppliersToBuyerRfqBulk|launchBuyerRfq/);
 assert.match(panel,/alternativeReply:\(excludeCompanyIds\)=>\{\s*if\(!ready\|\|inFlight.current\|\|response\?\.key!==key\)return null/);
 assert.match(page,/const preparationDraftMessage=sourceAvailable&&lineRows.length>0\?/);
 assert.match(page,/draftMessage:preparationDraftMessage,/);
 const preparation=page.slice(page.indexOf("function wrapPreparation"),page.indexOf("const stepsHeader",page.indexOf("function wrapPreparation")));
 assert.doesNotMatch(preparation,/campaign\.buyer_message/);
 assert.match(page,/defaultMessage=\{preparationMessage\}/);
 assert.match(doc,/fullPreview\?data.materials:data.materials.slice\(0,3\)/);
 assert.match(doc,/const draft=review\?dispatch\?\.message:data.draftMessage/);
 assert.match(dispatch,/command.kind!=="message"&&command.kind!=="deadline"/);
});


test("A.6.15.B picker hints use all current reachable canonical IDs, not names or emails",()=>{
 const a="00000000-0000-4000-8000-000000000001",b="00000000-0000-4000-8000-000000000002",c="00000000-0000-4000-8000-000000000003";
 const rows=[{group:"contacts",reachable:true,supplier_network_company_id:a,company_name:"Demo",email:"private@example.invalid"},
  {group:"saved",reachable:true,supplier_network_company_id:a},{group:"recommended",reachable:true,supplier_network_company_id:b},
  {group:"contacts",reachable:false,supplier_network_company_id:c},{group:"contacts",reachable:true,supplier_network_company_id:null,company_name:"Demo"},
  {group:"contacts",reachable:true,supplier_network_company_id:"Demo"},{group:"unknown",reachable:true,supplier_network_company_id:c}];
 assert.deepEqual(pickerCompanyContactHints(rows),{selectableCompanyIds:[a,b],privateContactCompanyIds:[a]});
 assert.equal(pickerCompanyContactHints(null),null);
 assert.deepEqual(pickerCompanyContactHints([]),{selectableCompanyIds:[],privateContactCompanyIds:[]});
 assert.doesNotMatch(JSON.stringify(pickerCompanyContactHints(rows)),/Demo|private@example/);
 const picker=read("../components/rfq-supplier-picker.tsx"),ui=read("../components/super-ai1-campaign-workspace.tsx");
 assert.match(picker,/groupsCurrent=canEdit&&!pending&&loadedGroupScope.current===groupScope&&currentGroupScope.current===groupScope&&!loading&&!loadError/);
 assert.match(picker,/searchReadback\?\.query===clean&&searchReadback.state==="ready"/);
 assert.match(picker,/pickerCompanyContactHints\(groupsCurrent\?\[\.\.\.groups,\.\.\.\(searchCurrent\?activeRows:\[\]\)\]:null\)/);
 assert.match(ui,/companyHints=\{companyHints\}/);
});
test("A.6.15.B recommendation is a bounded read-only intent using current or refreshed evidence",()=>{
 for(const q of ["A chi mi consigli di chiedere un'offerta?","Quali produttori mi consigli?","Da chi iniziamo?","Who should we ask for a quote?"])assert.equal(parseCampaignContinuityIntent(q),"recommend",q);
 for(const q of ["A chi mi consigli di chiedere un'offerta e invia","Quali produttori mi consigli; aggiungili","sì","Aggiungi il primo","Invia RFQ"])assert.equal(parseCampaignContinuityIntent(q),null,q);
 const ui=read("../components/super-ai1-campaign-workspace.tsx");
 const flow=ui.slice(ui.indexOf('continuation==="alternatives"'),ui.indexOf("const contactName="));
 assert.match(flow,/continuation==="alternatives"\|\|continuation==="recommend"/);
 assert.match(flow,/activePrevious=continuation==="recommend"\?null:/);
 assert.match(flow,/previous=continuation==="recommend"\?null:/);
 assert.match(flow,/searchAlternatives\(plan.country,plan.broaden===true,previous\)/);
 assert.doesNotMatch(flow,/addSupplier|setChecked|launchBuyerRfq|\.click\(|fetch\(/);
});

test("A.6.15.B.4 short replies are exact read-only decisions, not general confirmations",()=>{
 for(const q of ["Sì","Va bene","Procediamo","andiamo avanti","Sì, procediamo.","Va bene, procedi","yes please","Yes, go ahead","go ahead"])
  assert.deepEqual(parseCampaignShortDecision(q),{kind:"affirm"},q);
 for(const q of ["Verifica il primo","Check the first","il primo"])
  assert.deepEqual(parseCampaignShortDecision(q),{kind:"ordinal",index:0},q);
 for(const q of ["Proviamo con il secondo","try the second","secondo"])
  assert.deepEqual(parseCampaignShortDecision(q),{kind:"ordinal",index:1},q);
 for(const q of ["Verifica il successivo","Controlla il prossimo produttore","Proviamo con il prossimo","Check the next producer","Verify the next one","Try next"])
  assert.deepEqual(parseCampaignShortDecision(q),{kind:"next"},q);
 for(const q of ["Verifica il successivo e invia","Check the next and send","Next","Prossimo","Invia RFQ","sì e invia","sì, procediamo e invia","yes, go ahead and send","aggiungi il primo","conferma ordine","proviamo con il secondo e invia","sì\ninvia","no","500 m","SI IT"])
  assert.equal(parseCampaignShortDecision(q),null,q);
});
test("A.6.15.B.4 decisions use the displayed canonical IDs and fail closed for expired or changed evidence",()=>{
 const a={companyId:"00000000-0000-4000-8000-000000000001",name:"Demo Twin"};
 const b={companyId:"00000000-0000-4000-8000-000000000002",name:"Demo Twin"};
 const snapshot={scope:"tenant-user-rfq-bill",turnId:12,version:8,savedAt:1000,allowAffirmation:true,companies:[b,a]};
 const current={scope:snapshot.scope,turnId:12,version:8};
 const yes=parseCampaignShortDecision("sì"),second=parseCampaignShortDecision("verifica il secondo");
 const pick=(d,s=snapshot,c=current,now=1001)=>resolveCampaignProducerDecision(d,s,c,now);
 assert.deepEqual(pick(yes),{kind:"search",exact:true,name:b.name,command:{kind:"search",value:b.name,networkCompanyId:b.companyId}});
 assert.equal(pick(second).command.networkCompanyId,a.companyId);
 assert.equal(pick(parseCampaignShortDecision("terzo")),null);
 assert.equal(pick(parseCampaignShortDecision("Verifica il successivo")),null);
 assert.equal(pick(yes,null),null);
 for(const changed of [{scope:"other"},{turnId:13},{version:9},{version:null}])assert.equal(pick(yes,snapshot,{...current,...changed}),null);
 assert.equal(pick(yes,snapshot,current,1000+CAMPAIGN_DECISION_TTL+1),null);
 assert.equal(pick(yes,snapshot,current,999),null);
 assert.equal(pick(yes,{...snapshot,allowAffirmation:false}),null);
 assert.equal(pick(second,{...snapshot,allowAffirmation:false}).command.networkCompanyId,a.companyId);
 assert.equal(pick(yes,{...snapshot,companies:[{companyId:"not-a-canonical-id",name:"Demo"},a]}),null);
});
test("A.6.15.B.4 scoped chat decision reuses the existing readback and cannot dispatch",()=>{
 const ui=read("../components/super-ai1-campaign-workspace.tsx"),panel=read("../components/super-ai1-industrial-coverage-panel.tsx"),hook=read("../components/use-super-ai1-industrial-conversation.ts");
 assert.match(ui,/decisionRef.current=null;previewOfferRef.current=null;/);
 assert.match(ui,/version:coverageRef.current\?\.decisionVersion\(\)\?\?null/);
 assert.match(ui,/turnId:\(lastId\?\?0\)\+2/);
 assert.match(ui,/contextualIntent\?\?resolveSupplierContactIntent/);
 assert.match(ui,/handler.current\?\.\(intent.command,finish\)/);
 assert.match(ui,/allowAffirmation:false/);
 assert.match(ui,/short&&!contextualIntent&&!previewAccepted&&!broadenAccepted/);
 assert.match(ui,/producerDialog\?\.hasBroaderOffer\?\.\(\)===true/);
 assert.match(panel,/decisionVersion:\(\)=>ready&&!inFlight.current&&response\?\.key===key/);
 assert.match(hook,/outcome.recommendation&&turnId===generation.current/);
 const shortFlow=ui.slice(ui.indexOf("const short=parseCampaignShortDecision"),ui.indexOf("const requested="));
 assert.doesNotMatch(shortFlow,/addSupplier|setChecked|launchBuyerRfq|dispatchBuyer|\.click\(|fetch\(/);
});

test("A.6.15.B.4 a short reply accepts only the last explicit preview offer, in either language",async()=>{
 const ui=read("../components/super-ai1-campaign-workspace.tsx");
 const source=ui.slice(ui.indexOf("async function submit(raw:"),ui.indexOf("return <CampaignUiContext.Provider"));
 const handler=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
 const continuity=ts.transpileModule(read("../lib/super-ai1-commercial-continuity.ts"),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
 const {answerCampaignConversation}=await import("data:text/javascript;base64,"+Buffer.from(continuity).toString("base64"));
 const commands=await import("data:text/javascript;base64,"+Buffer.from(js).toString("base64"));
 for(const [locale,question,yes,offer] of [
  ["it","Cosa manca?","Sì",true],["it","Cosa facciamo?","Sì",true],
  ["en","What next?","Yes",true],["en","Thanks","Yes",false],
  ["en","What is missing?","Yes",true],["en","What's missing?","Yes",true],
  ["en","What’s missing?","Yes",true],["en","What's missing and send RFQ?","Yes",false],
 ]){
  const messages=[],panels=[],keys=[];
  const props={binding:{rfqId:"demo"},summary:{phase:"suppliers",selectedNames:["QA"]},
   document:{materials:[{}],draftMessage:"Draft",recipients:[{email:"qa@example.invalid"}]}};
  // Exercise the real composer with no router, picker, network or dispatch capability.
  const ctx={...commands,props,locale,it:locale==="it",tr:(a,b)=>locale==="it"?a:b,answerCampaignConversation,
   context:{append:(_binding,_locale,_text,answer)=>messages.push(answer)},sameScope:()=>true,
   decisionRef:{current:null},previewOfferRef:{current:null},contactOfferRef:{current:null},lastId:10,documentKey:"draft",dispatchDocument:null,
   producerLock:{current:false},producerEnabled:true,producerContextKey:"demo",coverageRef:{current:null},
   producerDialog:null,currentMissingContact:()=>null,setValue(){},setContactFeedback(){},follow:{current:false},
   showPanel:panel=>panels.push(panel),setFullPreviewKey:key=>keys.push(key)};
  const submit=runInNewContext(handler+"\nsubmit",ctx);
  await submit(question);
  assert.equal(/Vuoi vedere l'anteprima\?|Would you like to see the preview\?/.test(messages[0]),offer,question);
  assert.equal(Boolean(ctx.previewOfferRef.current),offer,question);
  ctx.lastId+=2;
  await submit(yes);
  assert.deepEqual(panels,offer?["summary"]:[],question);
  assert.deepEqual(keys,offer?["draft"]:[],question);
  assert.equal(ctx.previewOfferRef.current,null);
 }
});

test("A.6.15.B.5.C natural commercial follow-ups stay in the current evidence and never add or send",()=>{
 for(const phrase of ["Chi produce questi tubi?","A chi posso chiedere un'offerta?","Who makes these tubes?","Who can I ask for a quote?"])
  assert.equal(parseCampaignContinuityIntent(phrase),"recommend",phrase);
 for(const phrase of ["Ci sono altre alternative?","Hai altre alternative?","Quali altre alternative abbiamo?","Any other options?","Are there any alternatives?"])
  assert.equal(parseCampaignContinuityIntent(phrase),"alternatives",phrase);
 for(const phrase of ["Ci sono altre alternative e invia RFQ?","Ci sono altre alternative; aggiungile","A chi posso chiedere un'offerta e invia?","Any other options and send?","Quali produttori italiani mi consigli?"])
  assert.equal(parseCampaignContinuityIntent(phrase),null,phrase);
 const companies=[{companyId:"00000000-0000-4000-8000-000000000001",name:"Demo A"},{companyId:"00000000-0000-4000-8000-000000000002",name:"Demo B"}];
 const snapshot={scope:"test-scope",turnId:8,version:3,savedAt:1000,allowAffirmation:false,companies};
 const current={scope:snapshot.scope,turnId:8,version:3};
 assert.equal(currentCampaignDecisionSnapshot(snapshot,current,1001),snapshot);
 for(const c of [{...current,scope:"other"},{...current,turnId:9},{...current,version:4},{...current,version:null}])
  assert.equal(currentCampaignDecisionSnapshot(snapshot,c,1001),null);
 assert.equal(currentCampaignDecisionSnapshot(snapshot,current,1000+CAMPAIGN_DECISION_TTL+1),null);
 assert.deepEqual(companies.flatMap(p=>excludedProducerIds(p,[companies[1]])),[companies[1].companyId]);
 const ui=read("../components/super-ai1-campaign-workspace.tsx");
 assert.match(ui,/continuation==="alternatives"\?currentCampaignDecisionSnapshot\(previousDecision/);
});


test("A.6.16 only a fresh exact contact offer enables a local checkbox selection",async()=>{
 const commands=await import("data:text/javascript;base64,"+Buffer.from(js).toString("base64"));
 const {parseCampaignContactSelection,currentContactSelectionCommand,uniqueVerifiedContact}=commands;
 const id="00000000-0000-4000-8000-000000000001",other="00000000-0000-4000-8000-000000000002";
 const row={identity_key:"actual",supplier_network_company_id:id,reachable:true};
 assert.equal(uniqueVerifiedContact([row,{identity_key:"same name",supplier_network_company_id:other,reachable:true}],id),row);
 for(const rows of [null,[],[{...row,reachable:false}],[row,{...row,identity_key:"second"}],[{...row,supplier_network_company_id:other}]])
  assert.equal(uniqueVerifiedContact(rows,id),null);
 for(const phrase of ["Seleziona il recapito","Spunta questo contatto","Selezionalo","Select this contact"])
  assert.deepEqual(parseCampaignContactSelection(phrase),{kind:"current"},phrase);
 assert.deepEqual(parseCampaignContactSelection("Seleziona Demo Steel"),{kind:"named",name:"Demo Steel"});
 for(const phrase of ["Seleziona il recapito e invia","Seleziona tutti","Seleziona il primo","Select this contact and send","Aggiungi Demo","Invia RFQ","Seleziona Demo; invia"])
  assert.equal(parseCampaignContactSelection(phrase),null,phrase);
 const command={kind:"select_contact",value:"Demo Steel",networkCompanyId:id};
 const scope=JSON.stringify(["demo","draft"]),offer={scope,turnId:10,savedAt:1000,command};
 assert.deepEqual(currentContactSelectionCommand(offer,scope,10,1001),command);
 for(const [s,t,now] of [["other",10,1001],[scope,11,1001],[scope,10,999],[scope,10,1000+CAMPAIGN_DECISION_TTL+1]])
  assert.equal(currentContactSelectionCommand(offer,s,t,now),null);
 const ui=read("../components/super-ai1-campaign-workspace.tsx"),picker=read("../components/rfq-supplier-picker.tsx");
 const source=ui.slice(ui.indexOf("async function submit(raw:"),ui.indexOf("return <CampaignUiContext.Provider"));
 const handler=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
 for(const [phrase,fresh,accept,expected] of [["Sì",true,true,1],["Seleziona il recapito",true,true,1],["Select this contact",true,false,1],["Seleziona il recapito",false,true,0],["Sì",false,true,0]]){
  const calls=[],messages=[],panels=[];
  const props={binding:{rfqId:"demo"},summary:{phase:"suppliers",selectedNames:[]},document:{recipients:[]}};
  const ctx={...commands,props,locale:"it",it:true,tr:a=>a,context:{append:(_b,_l,_t,a)=>messages.push(a)},sameScope:()=>true,
    decisionRef:{current:null},previewOfferRef:{current:null},contactOfferRef:{current:fresh?{...offer,savedAt:Date.now()}:null},
    lastId:10,documentKey:"draft",producerContextKey:"demo",producerLock:{current:false},producerEnabled:true,coverageRef:{current:null},
    producerDialog:null,currentMissingContact:()=>null,handler:{current:c=>{calls.push(c);return accept;}},setValue(){},setContactFeedback(){},follow:{current:false},showPanel:p=>panels.push(p)};
  await runInNewContext(handler+"\nsubmit",ctx)(phrase);
  assert.equal(calls.length,expected,phrase);
  if(expected)assert.deepEqual(JSON.parse(JSON.stringify(calls[0])),command);
  if(expected&&accept)assert.match(messages[0],/Ho spuntato.*Non ho ancora aggiunto/);
  if(expected&&!accept)assert.match(messages[0],/non è più selezionabile/);
  assert.equal(ctx.contactOfferRef.current,null);
 }
 const select=picker.slice(picker.indexOf("function preselectVerifiedContact("),picker.indexOf("  useEffect(()=>",picker.indexOf("function preselectVerifiedContact(")));
 assert.match(select,/proof.seq!==searchSeq.current/);
 assert.match(select,/proof.groupScope!==groupScope/);
 assert.match(select,/searchReadback.state!=="ready"/);
 assert.match(select,/uniqueVerifiedContact\(searchRows,proof.companyId\)/);
 assert.match(select,/verifiedSelection.current=null/);
 assert.match(select,/setChecked/);
 assert.doesNotMatch(select,/addSupplier|addChecked|launchBuyerRfq|dispatchBuyer|\.click\(|fetch\(/);
 assert.match(picker,/command.kind==="select_contact"\)return preselectVerifiedContact\(command\)/);
});


test("A.6.16.E a missing exact contact offers the next untried company without changing original ordinals",async()=>{
 const commands=await import("data:text/javascript;base64,"+Buffer.from(js).toString("base64"));
 const {recoverCampaignContactDecision,campaignContactRecoveryReply,resolveCampaignProducerDecision,parseCampaignShortDecision}=commands;
 const companies=["Demo A","Demo B","Demo C"].map((name,i)=>({companyId:"00000000-0000-4000-8000-00000000000"+(i+1),name}));
 const snapshot={scope:"scope",version:2,turnId:10,savedAt:1000,allowAffirmation:true,companies};
 const current={scope:"scope",version:2,turnId:10};
 const first=recoverCampaignContactDecision(snapshot,current,1001,12,companies[1].companyId,companies);
 assert.equal(first.savedAt,1000);assert.deepEqual(first.companies,companies);
 assert.equal(first.contactRecovery.nextCompanyId,companies[0].companyId);
 assert.match(campaignContactRecoveryReply(first,"it"),/Demo A\?/);
 assert.match(campaignContactRecoveryReply(first,"en"),/Demo A\?/);
 const intent=(s,d,t)=>resolveCampaignProducerDecision(parseCampaignShortDecision(s),d,{...current,turnId:t},1002);
 assert.equal(intent("Sì",first,12).command.networkCompanyId,companies[0].companyId);
 assert.equal(intent("Verifica il successivo",{...first,allowAffirmation:false},12).command.networkCompanyId,companies[0].companyId);
 assert.equal(intent("Check the next producer",first,12).command.networkCompanyId,companies[0].companyId);
 assert.equal(intent("Verifica il successivo",first,13),null);
 assert.equal(intent("Verifica il successivo",{...first,contactRecovery:{checkedCompanyIds:[companies[1].companyId],nextCompanyId:companies[1].companyId}},12),null);
 assert.equal(intent("Verifica il terzo",first,12).command.networkCompanyId,companies[2].companyId);
 const second=recoverCampaignContactDecision(first,{...current,turnId:12},1003,14,companies[0].companyId,companies);
 assert.equal(second.contactRecovery.nextCompanyId,companies[2].companyId);
 const final=recoverCampaignContactDecision(second,{...current,turnId:14},1004,16,companies[2].companyId,companies);
 assert.equal(final.allowAffirmation,false);assert.equal(intent("Sì",final,16),null);
 assert.equal(intent("Verifica il successivo",final,16),null);
 assert.match(campaignContactRecoveryReply(final,"it"),/esaurito le verifiche/);
 for(const c of [{...current,scope:"another"},{...current,turnId:11},{...current,version:3},{...current,version:null}])
  assert.equal(recoverCampaignContactDecision(snapshot,c,1001,12,companies[1].companyId,companies),null);
 assert.equal(recoverCampaignContactDecision(snapshot,current,1000+CAMPAIGN_DECISION_TTL+1,12,companies[1].companyId,companies),null);
 assert.equal(recoverCampaignContactDecision(snapshot,current,1001,12,companies[1].companyId,[companies[0]]),null);
 assert.equal(recoverCampaignContactDecision(snapshot,current,1001,12,companies[1].companyId,companies.slice(0,2)),null);
 assert.equal(parseCampaignContinuityIntent("Cosa manca?"),"next");
 assert.equal(parseCampaignContinuityIntent("What's missing?"),"next");
 assert.equal(parseCampaignContinuityIntent("Cosa manca e invia RFQ?"),null);
 const ui=read("../components/super-ai1-campaign-workspace.tsx");
 const source=ui.slice(ui.indexOf("async function submit(raw:"),ui.indexOf("return <CampaignUiContext.Provider"));
 const handler=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
 const continuity=ts.transpileModule(read("../lib/super-ai1-commercial-continuity.ts"),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
 const {answerCampaignConversation}=await import("data:text/javascript;base64,"+Buffer.from(continuity).toString("base64"));
 const props={binding:{rfqId:"demo"},summary:{phase:"suppliers",selectedNames:[]},document:{materials:[{}],draftMessage:"Draft",recipients:[]}};
 const calls=[],messages=[],panels=[],previewKeys=[];
 const ctx={...commands,props,locale:"it",it:true,tr:a=>a,answerCampaignConversation,
   context:{append:(_b,_l,_t,a)=>{messages.push(a);ctx.lastId+=2;}},sameScope:()=>true,
   decisionRef:{current:{...snapshot,savedAt:Date.now()}},previewOfferRef:{current:null},contactOfferRef:{current:null},
   lastId:10,documentKey:"draft",producerContextKey:"scope",producerContextRef:{current:"scope"},
   producerLock:{current:false},producerAlive:{current:true},producerEnabled:true,
   coverageRef:{current:{decisionVersion:()=>2,observedCompanies:()=>companies}},producerDialog:null,
   lastMissingContact:{current:null},currentMissingContact:()=>ctx.lastMissingContact.current,
   currentSearchHint:()=>null,rememberSearchHint(){},supplierDocument:null,dispatchDocument:null,
   handler:{current:(c,receive)=>{calls.push(c);if(c.kind==="search")receive(c.networkCompanyId===companies[0].companyId?{status:"ready",count:1,canSelect:true}:{status:"ready",count:0});return true;}},
   window:{setTimeout,clearTimeout},setValue(){},setContactFeedback(){},setProducerPending(){},setContactPending(){},
   follow:{current:false},showPanel:p=>panels.push(p),setFullPreviewKey:k=>previewKeys.push(k)};
 // A completed lookup with one or several contacts is not an untried producer.
 for(const count of [1,2]){
  const checked=[],answers=[];
  const mixed={...ctx,decisionRef:{current:{...snapshot,savedAt:Date.now()}},contactOfferRef:{current:null},
   lastMissingContact:{current:null},currentMissingContact:()=>mixed.lastMissingContact.current,
   context:{append:(_b,_l,_t,a)=>{answers.push(a);mixed.lastId+=2;}},
   handler:{current:(c,receive)=>{
    assert.equal(c.kind,"search");
    checked.push(c.networkCompanyId);
    receive(checked.length===1?{status:"ready",count,canSelect:count===1}:{status:"ready",count:0});
    return true;
   }}};
  const turn=runInNewContext(handler+"\nsubmit",mixed);
  await turn("Verifica il primo");
  assert.equal(mixed.decisionRef.current.allowAffirmation,false);
  await turn("Verifica il successivo");
  assert.match(answers.at(-1),/Posso verificare ora il recapito di Demo C\?/);
  assert.deepEqual(checked,companies.slice(0,2).map(c=>c.companyId));
  await turn("Sì");
  assert.deepEqual(checked,companies.map(c=>c.companyId));
  assert.match(answers.at(-1),/esaurito le verifiche/);
  await turn("Sì");
  assert.equal(checked.length,3);
  await turn("Verifica il successivo");
  assert.equal(checked.length,3);
 }
 const submit=runInNewContext(handler+"\nsubmit",ctx);
 await submit("Seleziona Demo B");
 assert.equal(calls.length,1);assert.equal(calls[0].networkCompanyId,companies[1].companyId);
 assert.match(messages.at(-1),/Posso verificare ora il recapito di Demo A\?/);
 await submit("Cosa manca?");
 assert.equal(calls.length,1);assert.match(messages.at(-1),/Demo A\?/);
 await submit("Sì, procediamo.");
 assert.equal(calls.length,2);assert.equal(calls[1].networkCompanyId,companies[0].companyId);
 assert.match(messages.at(-1),/Vuoi che spunti questo recapito/);
 await submit("Sì");
 assert.equal(calls.length,3);assert.equal(calls[2].kind,"select_contact");
 assert.match(messages.at(-1),/Non ho ancora aggiunto destinatari né inviato nulla/);
 // Emulate the separate canonical Add button's successful readback.
 props.document.recipients=[{id:"synthetic",name:"Demo A",email:"qa@example.invalid"}];
 props.summary.selectedNames=["Demo A"];ctx.documentKey="new-draft";
 await submit("Cosa manca?");
 assert.match(messages.at(-1),/Vuoi vedere l'anteprima\?/);
 await submit("Sì");
 assert.equal(calls.length,3);assert.equal(previewKeys.at(-1),"new-draft");
 assert.equal(panels.at(-1),"summary");
});
