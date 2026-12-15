import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const js=ts.transpileModule(read("../lib/super-ai1-producer-search-conversation.ts"),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {producerSearchConversation:respond}=await import("data:text/javascript;base64,"+Buffer.from(js).toString("base64"));
const reply=(...args)=>respond(...args).reply;
const p=(companyId,name,level)=>({companyId,name,level});
const line=(producers=[],patch={})=>({producers,totalDirectoryCandidates:producers.length,hasMore:false,claimsAtLimit:false,catalogsAtLimit:false,...patch});
const explore=(lines,locale="it")=>reply({kind:"exploratory",result:{lines}},"IT",locale);
test("live zero-result shape answers directly, never declares absence from the market",()=>{
 const message=explore([line()]);
 assert.match(message,/Non ho trovato produttori nei risultati consultati in Italia/);
 assert.match(message,/non significa che non ce ne siano/);
 assert.doesNotMatch(message,/Ho trovato [1-9]|compatibili|evidenze|esito nel documento/);
 assert.match(explore([line()],"en"),/couldn't find producers in the results I checked in Italy/);
});
test("named leads come from the same authorized search, deduplicated and ranked without inferred compatibility",()=>{
 const message=explore([line([p("A","Demo A","range_axes_observed"),p("B","Demo B","directory_only")]),line([p("A","Demo A","dimension_observed"),p("C","Demo C","technical_clues")],{hasMore:true})]);
 assert.match(message,/3 produttori da valutare in Italia/);
 assert.match(message,/Demo A \(misura riportata separatamente\) e Demo C \(alcuni dati tecnici pertinenti\)/);
 assert.equal((message.match(/Demo A/g)||[]).length,1);
 assert.doesNotMatch(message,/Demo B/);
 assert.match(message,/compatibilità completa e la disponibilità restano da confermare/);
 assert.match(message,/ricerca è parziale/);
 assert.doesNotMatch(message,/aggiunto|inviato|disponibilità confermata/);
});
test("directory-only and out-of-range names are not recommended as matches",()=>{
 const message=explore([line([p("A","Demo A","directory_only"),p("B","Demo B","outside_observed_range")])]);
 assert.match(message,/2 produttori in Italia/);
 assert.doesNotMatch(message,/Demo A|Demo B/);
 assert.match(message,/non ho riscontri sufficienti/);
 assert.doesNotMatch(message,/Inizierei a verificare/);
});
test("positive directory total without observed names is not reported as zero",()=>{
 const message=explore([line([],{totalDirectoryCandidates:5,hasMore:true})]);
 assert.match(message,/non ho informazioni sufficienti/);
 assert.doesNotMatch(message,/Non ho trovato produttori|5 produttori/);
});
test("documented search separates useful technical results and conflicting or missing evidence",()=>{
 const result={lookups:[{status:"ready",totalDirectoryCandidates:3,hasMore:false},{status:"unavailable"}],
 reasoning:{supplierCoverage:[{companyId:"A",name:"Demo A"},{companyId:"B",name:"Demo B"},{companyId:"C",name:"Demo C"}],search:{unavailable:1,notSearchedBudget:0}},
 assessments:[{companyId:"A",status:"all_lines_exact_or_range"},{companyId:"B",status:"conflicting"},{companyId:"C",status:"no_matching_evidence"}]};
 const message=reply({kind:"documented",result},"IT","it");
 assert.match(message,/3 produttori da valutare/);
 assert.match(message,/Inizierei a verificare Demo A/);
 assert.doesNotMatch(message,/Demo B|Demo C/);
 assert.match(message,/ricerca è parziale/);
 assert.match(message,/disponibilità restano da confermare/);
});
test("the chat uses the current accepted result instead of a generic plan message, with existing request guards",()=>{
 const panel=read("../components/super-ai1-industrial-coverage-panel.tsx");
 const hook=read("../components/use-super-ai1-industrial-conversation.ts");
 assert.match(panel,/if\(current!==requestId\.current\)return "stale";/);
 assert.match(panel,/producerSearchConversation\(\{kind:"exploratory",result:answer\.result\},requestedCountry,locale,campaign&&Boolean\(analyzeCandidates\)&&lines\.length<=4,undefined,commercialRef\.current\)/);
 assert.match(panel,/producerSearchConversation\(\{kind:"documented",result:answer\.result\},requestedCountry,locale,campaign&&Boolean\(analyzeCandidates\)&&lines\.length<=4,undefined,commercialRef\.current\)/);
 assert.match(hook,/if\(currentRevision\.current!==revision\|\|outcome==="stale"\)/);
 assert.match(hook,/if\(typeof outcome==="object"&&outcome\.status==="ready"\)\{/);
 assert.match(hook,/outcome\.offerBroaderSearch/);
 assert.match(hook,/return outcome\.reply/);
 assert.doesNotMatch(read("../lib/super-ai1-producer-search-conversation.ts"),/fetch\(|localStorage|sessionStorage|launchBuyerRfq|addSupplierToBuyerRfq/);
});

test("offer a broader Italy search only for an accepted complete first result without useful leads",()=>{
 const zero={kind:"exploratory",result:{lines:[line()]}};
 assert.equal(respond(zero,"IT","it",true).offerBroaderSearch,true);
 assert.match(respond(zero,"IT","it",true).reply,/allarghi la ricerca.*senza cambiare la Distinta/);
 assert.equal(respond(zero,"IT","it").offerBroaderSearch,false);
 assert.equal(respond(zero,"RO","it",true).offerBroaderSearch,false);
 assert.equal(respond({kind:"exploratory",result:{lines:[line([],{hasMore:true})]}},"IT","it",true).offerBroaderSearch,false);
 assert.equal(respond({kind:"exploratory",result:{discoveryScope:"broader",lines:[line()]}},"IT","it",true).offerBroaderSearch,false);
 const partial={kind:"documented",result:{lookups:[{status:"unavailable"}],reasoning:null,assessments:[]}};
 assert.equal(respond(partial,"IT","it",true).offerBroaderSearch,false);
});
test("broader search distinguishes potential producers from directory-only and incompatible results",()=>{
 const r=respond({kind:"exploratory",result:{discoveryScope:"broader",lines:[line([p("A","Demo A","range_axes_observed"),p("B","Demo B","directory_only"),p("C","Demo C","outside_observed_range")])]}},"IT","it",true);
 assert.equal(r.offerBroaderSearch,false);
 assert.match(r.reply,/1 produttore presenta indicazioni utili, su 3 consultati/);
 assert.match(r.reply,/Demo A \(dimensioni e spessore nelle gamme pubblicate\)/);
 assert.match(r.reply,/norma e il grado richiesti non sono stati modificati/);
 assert.doesNotMatch(r.reply,/Demo B|Demo C/);
});


test("A.6.14 alternatives exclude the previously checked producer and do not promote directory-only names",()=>{
 const result={kind:"exploratory",result:{lines:[line([p("A","Demo A","range_axes_observed"),p("B","Demo B","directory_only"),p("C","Demo C","technical_clues")])]}};
 const answer=respond(result,"IT","it",false,{excludeCompanyIds:["A"]});
 assert.equal(answer.offerBroaderSearch,false);
 assert.match(answer.reply,/Demo C \(alcuni dati tecnici pertinenti\)/);
 assert.doesNotMatch(answer.reply,/Demo A|Demo B/);
 assert.match(answer.reply,/compatibilità completa, la disponibilità e i contatti restano da verificare/);
 const empty=respond(result,"IT","it",false,{excludeCompanyIds:["A","C"]});
 assert.match(empty.reply,/Non ho altri produttori da suggerire/);
 assert.doesNotMatch(empty.reply,/Demo A|Demo B|Demo C/);
});

test("A.6.15 refreshed alternatives are explicit, bounded and do not resurrect excluded or directory-only companies",()=>{
 const result={kind:"exploratory",result:{discoveryScope:"broader",lines:[line([p("A","Demo A","range_axes_observed"),p("B","Demo B","directory_only"),p("C","Demo C","technical_clues")])]}};
 const answer=respond(result,"IT","it",false,{excludeCompanyIds:["A"],fresh:true});
 assert.match(answer.reply,/Ho aggiornato la ricerca in Italia, mantenendo la ricerca più ampia/);
 assert.match(answer.reply,/Demo C \(alcuni dati tecnici pertinenti\)/);
 assert.doesNotMatch(answer.reply,/Demo A|Demo B/);
 assert.equal(answer.offerBroaderSearch,false);
 const zero=respond({kind:"exploratory",result:{lines:[line()]}},"IT","it",false,{excludeCompanyIds:[],fresh:true});
 assert.match(zero.reply,/Ho aggiornato la ricerca in Italia/);
 assert.match(zero.reply,/Puoi chiedermi di ampliare la ricerca/);
 assert.equal(zero.offerBroaderSearch,false);
});


test("A.6.15.B technical strength wins; known contacts break technical ties only",()=>{
 const result={kind:"exploratory",result:{lines:[line([p("A","Demo A","range_axes_observed"),p("B","Demo B","range_axes_observed"),p("C","Demo C","dimension_observed"),p("D","Demo D","directory_only"),p("E","Demo E","outside_observed_range")])]}};
 const hints={selectableCompanyIds:["B","D","E"],privateContactCompanyIds:["B","D","E"]};
 const r=respond(result,"IT","it",false,undefined,hints).reply;
 assert.ok(r.indexOf("Demo C")<r.indexOf("Demo B"));assert.ok(r.indexOf("Demo B")<r.indexOf("Demo A"));
 assert.match(r,/Demo B \(dimensioni e spessore nelle gamme pubblicate; contatto già presente tra i tuoi contatti\)/);
 assert.match(r,/Demo C \(misura riportata separatamente; recapito da verificare\)/);
 assert.doesNotMatch(r,/Demo D|Demo E/);
 assert.match(r,/compatibilità completa e la disponibilità restano da confermare/);
 assert.match(r,/Come prossimo passo verificherei il recapito del primo produttore/);
});
test("A.6.15.B multi-line support is explicit, never fabricated into whole-bill compatibility",()=>{
 const result={kind:"exploratory",result:{lines:[line([p("A","Demo A","range_axes_observed"),p("B","Demo B","range_axes_observed")]),line([p("B","Demo B","technical_clues"),p("B","Demo B","technical_clues")])]}};
 const r=respond(result,"IT","it",false,undefined,{selectableCompanyIds:["A"],privateContactCompanyIds:["A"]}).reply;
 assert.ok(r.indexOf("Demo B")<r.indexOf("Demo A"));
 assert.match(r,/Demo B \(dimensioni e spessore nelle gamme pubblicate; riscontri su 2\/2 righe; recapito da verificare\)/);
 assert.match(r,/Demo A \(dimensioni e spessore nelle gamme pubblicate; riscontri su 1\/2 righe; contatto già presente/);
 assert.doesNotMatch(r,/compatibilità confermata|disponibilità confermata/);
});
test("A.6.15.B exact identity, unknown contact and conflicting evidence remain distinct",()=>{
 const result={kind:"documented",result:{lookups:[{status:"ready",totalDirectoryCandidates:3,hasMore:false}],reasoning:{items:[{}],supplierCoverage:[{companyId:"A",name:"Demo A"},{companyId:"B",name:"Demo B"},{companyId:"C",name:"Demo C"}]},assessments:[{companyId:"A",status:"all_lines_exact_or_range",supportedOriginalLines:1},{companyId:"B",status:"all_lines_exact_or_range",supportedOriginalLines:1},{companyId:"C",status:"conflicting",supportedOriginalLines:1}]}};
 const r=respond(result,"IT","en",false,undefined,{selectableCompanyIds:["B","C"],privateContactCompanyIds:["C","A"]}).reply;
 assert.ok(r.indexOf("Demo B")<r.indexOf("Demo A"));
 assert.match(r,/Demo B \(documented or in-range sizes; contact in loaded picker results\)/);
 assert.match(r,/Demo A \(documented or in-range sizes; contact to check\)/);
 assert.doesNotMatch(r,/Demo C|contact in your existing contacts/);
 const unavailable=respond(result,"IT","it",false,undefined,null).reply;
 assert.match(unavailable,/recapito da verificare/);assert.doesNotMatch(unavailable,/contatto già presente|recapito presente nei risultati/);
});
test("A.6.15.B document and chat share the technical ordering and exact-ID hints",()=>{
 const panel=read("../components/super-ai1-industrial-coverage-panel.tsx");
 assert.match(panel,/commercialRef.current=commercial/);
 assert.match(panel,/orderProducers\(line.producers\)\.slice/);
 assert.match(panel,/exploratoryTechnicalRank\[b.level\]-exploratoryTechnicalRank\[a.level\]/);
 assert.match(panel,/commercialContactRank\(b.companyId,commercial\)-commercialContactRank\(a.companyId,commercial\)/);
 assert.match(panel,/documentedTechnicalRank\[b.assessment.status\]/);
 assert.match(panel,/producerSearchConversation\(\{kind:"exploratory",result:candidate\},country,locale,false,\{excludeCompanyIds\},commercialRef.current\)/);
});

test("A.6.15.B.4 short-reply list contains exactly the presented order, not the directory or a later ranking",()=>{
 const result={kind:"exploratory",result:{lines:[line([p("A","Demo A","range_axes_observed"),p("B","Demo B","range_axes_observed"),p("C","Demo C","dimension_observed"),p("D","Demo D","technical_clues"),p("E","Demo E","directory_only")])]}};
 const commercial={selectableCompanyIds:["B"],privateContactCompanyIds:["B"]};
 const first=respond(result,"IT","it",false,undefined,commercial);
 assert.deepEqual(first.recommendedCompanies,[{companyId:"C",name:"Demo C"},{companyId:"B",name:"Demo B"},{companyId:"A",name:"Demo A"}]);
 assert.match(first.reply,/Vuoi che lo verifichi/);
 const other=respond(result,"IT","en",false,{excludeCompanyIds:["C","B"]},commercial);
 assert.deepEqual(other.recommendedCompanies,[{companyId:"A",name:"Demo A"},{companyId:"D",name:"Demo D"}]);
 assert.equal(respond(result,"IT","it").recommendedCompanies,undefined);
 assert.equal(respond({kind:"exploratory",result:{lines:[line([p("E","Demo E","directory_only")]) ]}},"IT","it",true,undefined,commercial).recommendedCompanies,undefined);
});
