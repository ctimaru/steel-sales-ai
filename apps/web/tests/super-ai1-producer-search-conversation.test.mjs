import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const js=ts.transpileModule(read("../lib/super-ai1-producer-search-conversation.ts"),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {producerSearchConversation:reply}=await import("data:text/javascript;base64,"+Buffer.from(js).toString("base64"));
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
 assert.match(message,/Demo A e Demo C/);
 assert.equal((message.match(/Demo A/g)||[]).length,1);
 assert.doesNotMatch(message,/Demo B/);
 assert.match(message,/compatibilità completa e disponibilità restano da confermare/);
 assert.match(message,/ricerca è parziale/);
 assert.doesNotMatch(message,/aggiunto|inviato|disponibilità confermata/);
});
test("directory-only and out-of-range names are not recommended as matches",()=>{
 const message=explore([line([p("A","Demo A","directory_only"),p("B","Demo B","outside_observed_range")])]);
 assert.match(message,/2 produttori da valutare/);
 assert.match(message,/Demo A e Demo B/);
 assert.match(message,/Non ho però elementi sufficienti/);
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
 assert.match(panel,/producerSearchConversation\(\{kind:"exploratory",result:answer\.result\},requestedCountry,locale\)/);
 assert.match(panel,/producerSearchConversation\(\{kind:"documented",result:answer\.result\},requestedCountry,locale\)/);
 assert.match(hook,/if\(currentRevision\.current!==revision\|\|outcome==="stale"\)/);
 assert.match(hook,/if\(typeof outcome==="object"&&outcome\.status==="ready"\)return outcome\.reply/);
 assert.doesNotMatch(read("../lib/super-ai1-producer-search-conversation.ts"),/fetch\(|localStorage|sessionStorage|launchBuyerRfq|addSupplierToBuyerRfq/);
});
