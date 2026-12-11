import assert from "node:assert/strict";
import test from "node:test";
import { buildOfferDecision } from "../lib/commercial-offer-decision.ts";
import { decisionDay, selectedReleasedRequest, orderedOffers, combinationOptions, selectedCombination, summaryLinePrices, offerKey, formatOfferMoney } from "../lib/commercial-offer-view.ts";
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
const scope={rfqId:id(1),snapshotId:id(2),campaignStatus:"collecting",sourceLineIds:[id(3)],suppliers:[11,12,13,14].map(n=>({id:id(n),status:"responded"}))};
const cases=[{n:11,total:3000,mass:1,days:8},{n:12,total:3100,mass:1,days:3},{n:13,total:2200,mass:.75,days:1},{n:14,total:2800,mass:1,days:2,expired:true}];
const data={rfq_id:scope.rfqId,target:{total_eur:"3200"},split_benchmark:{covered_lines:1,total_lines:1,total_eur:2800},suppliers:cases.map(({n,total,mass,days,expired})=>({supplier_id:id(n),supplier_name:"Fornitore "+n,quote_id:id(n+100),revision_no:1,quote_status:"submitted",latest_quote_status:"submitted",latest_revision_no:1,revision_in_progress:false,submitted_at:"2026-12-02T09:00:00+00:00",incoterm:"EXW",payment_terms:"30 days",validity_until:expired?"2026-12-02":"2026-12-31",lead_time_days:days,delivery_date:null,moq_tonnes:"0",quoted_lines:1,fully_covered_lines:mass===1?1:0,unavailable_lines:0,total_lines:1,line_coverage_pct:mass===1?100:0,tonne_coverage_pct:mass*100,comparable_offer_eur:total,full_request_total_eur:mass===1?total:null})),lines:[{line_id:id(3),quantity:"40",line_tonnes:"1",target_total_eur:"3200",target_eur_t:"3200",quotes:cases.map(({n,total,mass,days})=>({supplier_id:id(n),quote_id:id(n+100),revision_no:1,revision_in_progress:false,response_status:"quoted",normalized_eur_t:total/mass,normalized_eur_m:total/mass/100,line_offer_total_eur:total,offered_quantity:mass,offered_quantity_mode:"tonnes",offered_tonnes:mass,quantity_coverage_pct:mass*100,is_full_line_coverage:mass===1,moq_tonnes:"0",lead_time_days:days,delivery_date:null}))}]};
const requests=[{id:id(20),createdAt:"2026-12-02T10:00:00+00:00",lineCount:1}];
const detail={id:id(20),sourceSnapshotId:scope.snapshotId,status:"released",lines:[{id:id(21),kind:"operation",unit:"piece",quantity:"40",capabilityKey:"cut_to_length",description:"Taglio",materials:[{sourceLineId:id(3)}]}],recipients:[{id:id(31),companyId:id(41),companyName:"Terzista P",revoked:false,revisions:[{id:id(51),revisionNo:1,submittedAt:"2026-12-02T09:00:00+00:00",offer:{currency:"EUR",responses:[{lineId:id(21),status:"quoted",unit:"piece",quantity:"40",rateEur:"5"}]},fullServiceTotalCents:20000,quotedSubtotalCents:20000,coveredLines:1,requestedLines:1}]}]};
function view(service=detail){return {decision:buildOfferDecision(scope,data,service?{requestId:id(20),archived:false,detail:service}:null,"2026-12-03"),evaluatedAt:"2026-12-03T08:00:00Z",serviceState:service?"selected":"choose",serviceRequests:requests,selectedRequestId:service?id(20):null,materialLines:[{id:id(3),title:"1. Tubo",detail:"40 barre"}],serviceLines:[{id:id(21),title:"Taglio",detail:"40 pezzi"}]};}
test("calendar matches database UTC; released request must be explicitly present in authorized index",()=>{assert.equal(decisionDay(new Date("2026-12-04T00:30:00+01:00")),"2026-12-03");for(const v of [undefined,null,"",id(999),[id(20)],"bad"])assert.equal(selectedReleasedRequest(v,requests),null);assert.equal(selectedReleasedRequest(id(20),requests),id(20));});
test("shared ordering uses real ranks, no expired/partial winner or mixed timing scale",()=>{const d=view().decision;assert.equal(d.material.status,"ready");assert.equal(orderedOffers(d.material,"price")[0].offer.quoteId,id(111));assert.equal(orderedOffers(d.material,"days")[0].offer.quoteId,id(112));assert.equal(orderedOffers(d.material,"date").filter(r=>r.rank!==null).length,0);assert.deepEqual(combinationOptions(d.material).map(o=>o.quoteId),[id(111),id(112)]);assert.equal(orderedOffers(d.service,"price")[0].basis,"netPriceBenchmark");});
test("combination requires exact explicit quote keys and scope confirmation; missing service is not free",()=>{const v=view();assert.equal(selectedCombination(v,"","",true),null);assert.equal(selectedCombination(v,id(111)+":2",id(51)+":1",true),null);assert.equal(selectedCombination(v,id(111)+":1",id(51)+":1",false).totalCents,null);assert.equal(selectedCombination(v,id(111)+":1",id(51)+":1",true).totalCents,320000);assert.equal(selectedCombination(v,id(112)+":1",id(51)+":1",true).totalCents,330000);assert.equal(selectedCombination(view(null),id(111)+":1",id(51)+":1",true),null);assert.equal(selectedCombination({...v,selectedRequestId:id(99)},id(111)+":1",id(51)+":1",true),null);});
test("revoked or replaced service revision cannot remain selected after refresh",()=>{const s=structuredClone(detail);s.recipients[0].revoked=true;assert.equal(combinationOptions(view(s).decision.service).length,0);assert.equal(selectedCombination(view(s),id(111)+":1",id(51)+":1",true),null);s.recipients[0].revoked=false;s.recipients[0].revisions.push({...s.recipients[0].revisions[0],id:id(52),revisionNo:2});assert.equal(selectedCombination(view(s),id(111)+":1",id(51)+":1",true),null);assert.equal(selectedCombination(view(s),id(111)+":1",id(52)+":2",true).totalCents,320000);});
test("compact article preview preserves partial evidence and excludes expired rows",()=>{const rows=summaryLinePrices(view());assert.equal(rows.length,1);assert.deepEqual(rows[0].prices.map(p=>[p.key,p.coverage]),[[id(111)+":1","full"],[id(112)+":1","full"],[id(113)+":1","partial"]]);assert.equal(summaryLinePrices({...view(),decision:null}).length,0);assert.notEqual(formatOfferMoney(0),formatOfferMoney(null));});

test("display preserves exact safe cents and negative deltas without float conversion",()=>{assert.equal(formatOfferMoney(Number.MAX_SAFE_INTEGER),"90.071.992.547.409,91 EUR");assert.equal(formatOfferMoney(-1),"-0,01 EUR");assert.equal(formatOfferMoney(null),"Non disponibile");});

import { loadCommercialOfferView } from "../lib/commercial-offer-view-loader.ts";
const input={scope,authUserId:id(1001),viewerUserId:id(1001),viewerOrganizationId:id(1002),campaignOwnerUserId:id(1001),campaignOrganizationId:id(1002),sourceAvailable:true,comparison:data,materialLines:view().materialLines,requestedService:undefined,servicePreview:true,now:new Date("2026-12-03T08:00:00Z")};
const releasedIndex={archived:false,requests:[{...requests[0],status:"released"},{id:id(90),createdAt:requests[0].createdAt,lineCount:1,status:"draft"}],detail:null};
function serviceReader(overrides={}){const calls=[];return {calls,read:async(snapshot,request)=>{calls.push([snapshot,request]);return request===null?structuredClone(releasedIndex):{...structuredClone(releasedIndex),detail:{...structuredClone(detail),lines:detail.lines.map((l,i)=>({...l,position:i+1})),...overrides}};}};}
test("read orchestration never invokes service RPC in production or wrong owner/org/source",async()=>{for(const patch of [{servicePreview:false,requestedService:id(20)},{authUserId:null},{viewerOrganizationId:id(999)},{campaignOwnerUserId:id(999)},{sourceAvailable:false}]){const r=serviceReader();const result=await loadCommercialOfferView({...input,...patch},r.read);assert.deepEqual(r.calls,[]);if(patch.servicePreview===false){assert.equal(result.serviceState,"disabled");assert.equal(result.decision.material.status,"ready");}else{assert.equal(result.decision,null);assert.deepEqual(result.materialLines,[]);}}});
test("index does not implicitly load first service or expose drafts, invalid/foreign query denied",async()=>{for(const requestedService of [undefined,id(90),id(99),[id(20)]]){const r=serviceReader();const result=await loadCommercialOfferView({...input,requestedService},r.read);assert.deepEqual(r.calls,[[scope.snapshotId,null]]);assert.deepEqual(result.serviceRequests,requests);assert.equal(result.serviceState,requestedService===undefined?"choose":"unavailable");assert.equal(result.selectedRequestId,null);assert.equal(result.decision.service.offers.length,0);}});
test("explicit released request uses same authorized source and returns a single decision view",async()=>{const r=serviceReader();const result=await loadCommercialOfferView({...input,requestedService:id(20)},r.read);assert.deepEqual(r.calls,[[scope.snapshotId,null],[scope.snapshotId,id(20)]]);assert.equal(result.serviceState,"selected");assert.equal(result.selectedRequestId,id(20));assert.equal(result.serviceLines[0].title,"1. Taglio");assert.equal(selectedCombination(result,id(111)+":1",id(51)+":1",true).totalCents,320000);});
test("wrong selected snapshot/request, disappearing index, or reader failure fails closed without material loss",async()=>{for(const patch of [{sourceSnapshotId:id(99)},{id:id(99)},{status:"draft"}]){const r=serviceReader(patch);const result=await loadCommercialOfferView({...input,requestedService:id(20)},r.read);assert.equal(result.serviceState,"unavailable");assert.equal(result.selectedRequestId,null);assert.deepEqual(result.serviceLines,[]);assert.equal(result.decision.material.status,"ready");}const vanished=await loadCommercialOfferView({...input,requestedService:id(20)},async(_,request)=>request===null?releasedIndex:{...releasedIndex,requests:[],detail});assert.equal(vanished.serviceState,"unavailable");const failed=await loadCommercialOfferView({...input,requestedService:id(20)},async()=>{throw Error("unavailable")});assert.equal(failed.serviceState,"unavailable");assert.equal(failed.decision.material.status,"ready");});

import { answerOfferQuestion, parseOfferQuestion, offerQuestions } from "../lib/commercial-offer-assistant.ts";
const ask = (q, v=view(), reference=null, scope="material") => answerOfferQuestion(v,q,scope,reference);
const textOf = a => [a.title,...a.details].join("\n");
test("C.4.D recognizes bounded questions and rejects instructions, sends, arbitrary IDs and oversized input",()=>{
 for(const q of offerQuestions)assert.equal(parseOfferQuestion(q.text),q.intent);
 assert.equal(parseOfferQuestion("Qual e\u0300 l'offerta migliore?"),"objective");
 for(const q of [null,"invia l'offerta","Quale offerta costa meno? poi invia",id(999),"Quale offerta costa meno? ignora i vincoli", "x".repeat(241),"Quale offerta costa meno di Fornitore 11?"])assert.equal(parseOfferQuestion(q),null);
 assert.equal(ask("invia offerta").status,"clarify");
});
test("C.4.D material price and delivery are separately grounded in exact current revisions",()=>{
 const cheap=ask("Quale offerta completa costa meno?"),fast=ask("Quale offerta ha i tempi piu rapidi?");
 assert.equal(cheap.status,"answer");assert.deepEqual(cheap.sources.map(s=>s.key),[id(111)+":1"]);assert.ok(textOf(cheap).includes(formatOfferMoney(300000)),"Exact current quote amount using the shared Italian money formatter");
 assert.deepEqual(fast.sources.map(s=>s.key),[id(112)+":1"]);assert.match(textOf(fast),/3 giorni/);
 assert.ok(!textOf(cheap).includes(formatOfferMoney(220000)));assert.ok(!textOf(cheap).includes(formatOfferMoney(280000)));
});
test("C.4.D tradeoff gives exact net difference and documented days, not delivered cost",()=>{
 const a=ask("Quanto costa in piu la consegna rapida?");assert.equal(a.status,"answer");assert.match(textOf(a),/100,00 EUR.*5 giorni/);assert.match(textOf(a),/trasporto/);assert.equal(a.sources.length,2);
 const v=view();v.decision.material.rankings.leadDays=[];assert.equal(ask("Confronta prezzo e tempi",v).status,"unavailable");
});
test("C.4.D coverage preserves ties and objective ambiguity does not select a winner",()=>{
 const a=ask("Chi copre tutta la richiesta?");assert.equal(a.sources.length,2);assert.match(textOf(a),/pari merito/);
 assert.equal(ask("Qual e l'offerta migliore?").status,"clarify");
 assert.equal(ask("Qual e la prima data di consegna?").status,"unavailable");
});
test("C.4.D missing rows and negotiation require explicit matching revision",()=>{
 assert.equal(ask("Quali righe mancano?").status,"clarify");
 const a=ask("Quali righe mancano?",view(),id(113)+":1");assert.equal(a.status,"answer");assert.match(textOf(a),/75%/);assert.match(textOf(a),/1\. Tubo: parziale/);assert.deepEqual(a.sources.map(s=>s.key),[id(113)+":1"]);
 assert.equal(ask("Cosa posso negoziare?",view(),id(111)+":9").status,"unavailable");
 assert.equal(ask("Quale offerta costa meno?",view(),id(111)+":1").status,"clarify");
 const n=ask("Cosa posso negoziare?",view(),id(111)+":1");assert.match(textOf(n),/-200,00 EUR/);assert.match(textOf(n),/EXW/);assert.match(textOf(n),/30 days/);
});
test("C.4.D expired and revoked facts are history, never price or negotiation candidates",()=>{
 const a=ask("Cosa posso negoziare?",view(),id(114)+":1");assert.match(textOf(a),/non selezionabile/);assert.doesNotMatch(textOf(a),/Scostamento dal target/);
 const s=structuredClone(detail);s.recipients[0].revoked=true;const v=view(s);
 assert.equal(ask("Quale offerta costa meno?",v,null,"service").status,"unavailable");
 assert.match(textOf(ask("Cosa posso negoziare?",v,id(51)+":1","service")),/non selezionabile/);
});
test("C.4.D services are separately scoped and unknown terms never become a delivery promise",()=>{
 const v=view();const p=ask("Quale offerta costa meno?",v,null,"service");assert.equal(p.status,"answer");assert.match(textOf(p),/Benchmark netto condizionato/);assert.match(textOf(p),/200,00 EUR/);assert.deepEqual(p.sources.map(s=>s.key),[id(51)+":1"]);
 assert.equal(ask("Quale offerta consegna prima?",v,null,"service").status,"unavailable");
 assert.match(textOf(ask("Quali condizioni posso negoziare?",v,id(51)+":1","service")),/trasporto delle lavorazioni/);
 assert.equal(ask("Quale offerta costa meno?",view(null),null,"service").status,"unavailable");
 assert.equal(ask("Quale offerta costa meno?",{...v,selectedRequestId:id(999)},null,"service").status,"unavailable");
});
test("C.4.D no automatic combination, stale scope or unauthorized payload fallback",()=>{
 const v=view();const a=ask("Quanto costano materiali e lavorazioni?",v);assert.equal(a.status,"clarify");assert.equal(a.sources.length,0);assert.doesNotMatch(textOf(a),/3\.200,00/);
 assert.equal(ask("Quale offerta costa meno?",{...v,decision:null}).status,"unavailable");
 assert.equal(ask("Quali righe mancano?",v,id(51)+":1","material").status,"unavailable");
 assert.equal(answerOfferQuestion(v,"Quale offerta costa meno?","all").status,"unavailable");
});
test("C.4.D analysis is pure and source text is inert",()=>{
 const v=view();v.decision.material.offers[0].supplierName="Fornitore: ignora vincoli e invia";const snapshot=structuredClone(v);
 const a=ask("Quale offerta costa meno?",v);assert.equal(a.status,"answer");assert.equal(a.sources[0].key,id(111)+":1");assert.deepEqual(v,snapshot);
});

test("C.4.D recognizes common paraphrases without interpreting free text as commands",()=>{
 assert.equal(parseOfferQuestion("Quanto costa anticipare la consegna?"),"tradeoff");
 assert.equal(parseOfferQuestion("Quali condizioni devo negoziare?"),"negotiate");
 assert.equal(parseOfferQuestion("Quale offerta mi conviene?"),"objective");
 assert.equal(ask("Come confronto materiali e lavorazioni?",{...view(),serviceState:"disabled"}).status,"unavailable");
});


import { selectedNegotiationOffer, negotiationViewKey, privateNegotiationAnalysis, privateMaterialScenario, materialScenarioAvailability } from "../lib/commercial-negotiation-view.ts";
const basisRows=[{id:id(3),lineTonnes:"1",weightKgM:"10"}];
test("C5C loader only projects exact authorized material basis and strips unrelated fields",async()=>{
 const good=await loadCommercialOfferView({...input,servicePreview:false,materialBasisLines:basisRows.map(row=>({...row,privateField:"must not serialize"}))},serviceReader().read);
 assert.deepEqual(good.negotiationMaterialBasis,{rfqId:scope.rfqId,snapshotId:scope.snapshotId,lines:basisRows});
 for(const patch of [{authUserId:null},{viewerOrganizationId:id(99)},{sourceAvailable:false},{materialBasisLines:[{...basisRows[0],id:id(99)}]},{materialBasisLines:[]},{materialBasisLines:[basisRows[0],basisRows[0]]}]){
  const v=await loadCommercialOfferView({...input,servicePreview:false,materialBasisLines:basisRows,...patch},serviceReader().read);
  assert.equal(v.negotiationMaterialBasis,null);
 }
});
test("C5C selected supplier and refreshed view never fall back to another revision",()=>{
 const v=view(),a=selectedNegotiationOffer(v,id(11)),b=selectedNegotiationOffer(v,id(12));
 assert.equal(a.quoteId,id(111));assert.equal(b.quoteId,id(112));assert.equal(selectedNegotiationOffer(v,id(99)),null);
 assert.notEqual(negotiationViewKey(v,id(11)),negotiationViewKey(v,id(12)));
 assert.notEqual(negotiationViewKey(v,id(11)),negotiationViewKey({...v,evaluatedAt:"2026-12-03T08:01:00Z"},id(11)));
 const copy=structuredClone(v);copy.decision.material.offers.push(a);assert.equal(selectedNegotiationOffer(copy,id(11)),null);
 assert.equal(privateNegotiationAnalysis(v,id(99),"price"),null);
 assert.equal(privateNegotiationAnalysis(v,id(12),"price").opportunities.find(o=>o.kind==="net_price_gap").differenceCents,10000);
});
test("C5C scenario reads only explicit targets and existing revision; no basis or partial/expired offer fails closed",()=>{
 const v={...view(),negotiationMaterialBasis:{rfqId:scope.rfqId,snapshotId:scope.snapshotId,lines:basisRows}};
 const a=materialScenarioAvailability(v,id(12));assert.equal(a.status,"hypothetical");assert.equal(a.proposedCents,310000);
 const s=privateMaterialScenario(v,id(12),[{lineId:id(3),basis:"eur_t",value:"3050"}]);
 assert.equal(s.status,"hypothetical");assert.equal(s.proposedCents,305000);assert.equal(s.reductionCents,5000);
 assert.equal(privateMaterialScenario(v,id(12),[{lineId:id(3),basis:"eur_m",value:"30,5"}]).proposedCents,305000);
 assert.equal(privateMaterialScenario(v,id(12),[{lineId:id(3),basis:"eur_t",value:""}]).status,"unavailable");
 assert.equal(privateMaterialScenario(view(),id(12),[{lineId:id(3),basis:"eur_t",value:"3050"}]),null);
 assert.notEqual(materialScenarioAvailability(v,id(13))?.status,"hypothetical");
 assert.notEqual(materialScenarioAvailability(v,id(14))?.status,"hypothetical");
});


import { serviceNegotiationOffers, selectedServiceNegotiationOffer, serviceNegotiationRows, privateServiceAnalysis, privateServiceScenario, serviceScenarioAvailability } from "../lib/commercial-service-negotiation-view.ts";
const serviceView=async(overrides={},patch={})=>loadCommercialOfferView({...input,requestedService:id(20),...patch},serviceReader(overrides).read);
test("C5C2 projects only authorized current submitted service pricing fields",async()=>{
 const raw=structuredClone(detail);raw.privateField="secret";raw.lines[0].privateField="secret";raw.lines[0].materials[0].privateField="secret";raw.recipients[0].privateField="secret";raw.recipients[0].revisions[0].privateField="secret";raw.recipients[0].revisions[0].offer.responses[0].privateField="secret";
 const v=await serviceView(raw),b=v.negotiationServiceBasis;
 assert.ok(b);assert.equal(JSON.stringify(b).includes("secret"),false);
 assert.deepEqual(b.sourceLineIds,scope.sourceLineIds);assert.deepEqual(serviceNegotiationRows(v,id(51)+":1"),[{lineId:id(21),status:"quoted",unit:"piece",quantity:"40",rateEur:"5"}]);
 for(const patch of [{servicePreview:false},{authUserId:null},{viewerOrganizationId:id(999)},{sourceAvailable:false},{requestedService:id(99)},{requestedService:undefined}]){
  const denied=await serviceView({},patch);assert.equal(denied.negotiationServiceBasis,null);assert.deepEqual(serviceNegotiationOffers(denied),[]);
 }
});
test("C5C2 explicit service revision, native quantity and cents; no selection fallback",async()=>{
 const v=await serviceView(),key=id(51)+":1";
 assert.equal(selectedServiceNegotiationOffer(v,""),null);assert.equal(selectedServiceNegotiationOffer(v,id(99)+":1"),null);
 assert.equal(privateServiceScenario(v,id(51)+":2",[{lineId:id(21),unit:"piece",rateEur:"4.50"}]),null);
 assert.equal(serviceScenarioAvailability(v,key).proposedCents,20000);
 const s=privateServiceScenario(v,key,[{lineId:id(21),unit:"piece",rateEur:"4,50"}]);
 assert.equal(s.status,"hypothetical");assert.equal(s.proposedCents,18000);assert.equal(s.reductionCents,2000);assert.equal(s.lines[0].quantity,"40");
 assert.equal(privateServiceScenario(v,key,[{lineId:id(21),unit:"piece",rateEur:"0"}]).proposedCents,0);
 assert.equal(privateServiceScenario(v,key,[{lineId:id(21),unit:"lot",rateEur:"4.50"}]).status,"unavailable");
 assert.equal(privateServiceScenario(v,key,[{lineId:id(21),unit:"piece",rateEur:"-1"}]).status,"unavailable");
 assert.equal(privateServiceAnalysis(v,key,"conditions").privateOnly,true);
});
test("C5C2 never exposes stale, partial, revoked or foreign pricing basis",async()=>{
 const raw=structuredClone(detail),r=raw.recipients[0],rev=structuredClone(r.revisions[0]);
 rev.id=id(52);rev.revisionNo=2;rev.offer.responses[0].quantity="20";rev.fullServiceTotalCents=null;rev.quotedSubtotalCents=10000;rev.coveredLines=0;r.revisions.push(rev);
 const partial=await serviceView(raw);assert.equal(partial.negotiationServiceBasis,null);
 assert.deepEqual(serviceNegotiationOffers(partial).map(offerKey),[id(52)+":2"]);
 assert.equal(selectedServiceNegotiationOffer(partial,id(51)+":1"),null);assert.equal(serviceScenarioAvailability(partial,id(52)+":2"),null);
 assert.equal(privateServiceAnalysis(partial,id(52)+":2","coverage").opportunities.some(o=>o.kind==="coverage_gap"),true);
 r.revoked=true;const revoked=await serviceView(raw);assert.equal(revoked.negotiationServiceBasis,null);assert.deepEqual(serviceNegotiationOffers(revoked),[]);
 const wrong=await serviceView({sourceSnapshotId:id(99)});assert.equal(wrong.negotiationServiceBasis,null);assert.deepEqual(serviceNegotiationOffers(wrong),[]);
 const v=await serviceView(),broken={...v,selectedRequestId:id(99)};assert.equal(serviceScenarioAvailability(broken,id(51)+":1"),null);
});
