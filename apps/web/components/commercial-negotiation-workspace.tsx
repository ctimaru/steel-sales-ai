"use client";

import { useEffect, useRef, useState } from "react";
import type { Reason } from "@/lib/commercial-offer-decision";
import type { MaterialTarget, ServiceTarget, NegotiationObjective, NegotiationOpportunity } from "@/lib/commercial-negotiation-engine";
import { formatOfferMoney as money, offerKey, offerLabel, type CommercialOfferView } from "@/lib/commercial-offer-view";
import { materialScenarioAvailability, negotiationViewKey, privateMaterialScenario, privateNegotiationAnalysis, selectedNegotiationOffer } from "@/lib/commercial-negotiation-view";

import { privateServiceAnalysis, privateServiceScenario, selectedServiceNegotiationOffer, serviceNegotiationOffers, serviceNegotiationRows, serviceScenarioAvailability } from "@/lib/commercial-service-negotiation-view";
import type { ServiceUnit } from "@/lib/industrial-service-quote";
import { prepareMaterialNegotiationReview } from "@/lib/commercial-negotiation-review";
import { CommercialNegotiationReviewDialog } from "@/components/commercial-negotiation-review-dialog";

const serviceUnits:Record<ServiceUnit,string>={piece:"pezzo",lot:"lotto",hour:"ora",meter:"metro"};
const objectives: readonly {id:NegotiationObjective;label:string}[]=[
  {id:"price",label:"Prezzo"},{id:"delivery",label:"Consegna"},{id:"coverage",label:"Copertura"},{id:"conditions",label:"Condizioni"},
];
const button="min-h-11 rounded-lg border px-3 py-2 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#21634e] disabled:opacity-50";
const field="min-h-11 w-full min-w-0 rounded-lg border border-[#c6d5cd] bg-white px-2 py-2 text-sm text-[#203c30] focus-visible:outline-2 focus-visible:outline-[#21634e]";
const reasons:Record<Reason,string>={
  partial_coverage:"Copertura parziale",no_coverage:"Nessuna copertura",missing_price:"Prezzo mancante",invalid_data:"Dati non coerenti",missing_response:"Risposta mancante",expired:"Validità scaduta",validity_unknown:"Validità non documentata",revision_pending:"Revisione in corso",historical:"Revisione storica",declined:"Offerta declinata",revoked:"Accesso revocato",lead_unknown:"Tempi da verificare",delivery_date_past:"Data di consegna trascorsa",terms_missing:"Resa o pagamento da verificare",moq_unknown:"Minimo d'ordine non documentato",moq_unmet:"Minimo d'ordine non soddisfatto",target_incomplete:"Target incompleto",service_terms_unavailable:"Condizioni lavorazioni non documentate",
};
const failures:Record<string,string>={
  scope_unavailable:"La richiesta non è confrontabile.",revision_unavailable:"La revisione selezionata non è più disponibile.",inactive_offer:"La revisione non è attuale o è scaduta.",incomplete_offer:"Serve un'offerta completa senza minimo d'ordine non soddisfatto.",validity_unknown:"La validità dell'offerta non è documentata.",source_mismatch:"Quantità, peso o prezzi di origine non sono coerenti. Aggiorna il confronto.",invalid_target:"Inserisci un prezzo positivo, senza separatori delle migliaia e con massimo sei decimali.",unsafe_total:"Importo non calcolabile in modo sicuro.",
};
const failure=(reason:string|null|undefined)=>reason?failures[reason]??"Scenario non disponibile.":"Dati di origine non sufficienti per la simulazione.";
const terms=(value:NegotiationOpportunity["terms"])=>value==="same_declared"?"Resa e pagamento dichiarati uguali; da verificare.":value==="different"?"Rese o pagamenti differenti: non è un confronto del costo consegnato.":value==="unknown"?"Condizioni non completamente documentate.":null;
const percent=(bp:number|null)=>bp===null?"":(Math.abs(bp)/100).toLocaleString("it-IT",{maximumFractionDigits:2})+"%";
const day=(date:string|null)=>date?date.split("-").reverse().join("/"):"Non documentata";
const rate=(value:number|string|null)=>value===null?"Non disponibile":String(value).replace(".",",");
type Entry={basis:MaterialTarget["basis"];value:string};
type Scope="material"|"service";
type State={key:string;scope:Scope;serviceKey:string;objective:NegotiationObjective;expanded:boolean;entries:Record<string,Entry>;serviceEntries:Record<string,string>};
function initial(key:string):State{return {key,scope:"material",serviceKey:"",objective:"price",expanded:false,entries:{},serviceEntries:{}};}

/** All interactive state is local and reset on exact view/revision changes. */
export function useCommercialNegotiation(view:CommercialOfferView,supplierId:string|null) {
  const key=negotiationViewKey(view,supplierId);
  const [stored,setStored]=useState<State>(()=>initial(key));
  const state=stored.key===key?stored:initial(key);
  if(stored.key!==key)setStored(state);
  const change=(patch:Partial<Omit<State,"key">>)=>setStored(current=>({...(current.key===key?current:initial(key)),...patch}));
  const serviceMode=state.scope==="service";
  const material=selectedNegotiationOffer(view,supplierId);
  const offer=serviceMode?selectedServiceNegotiationOffer(view,state.serviceKey):material;
  const serviceOptions=serviceNegotiationOffers(view);
  const serviceRows=serviceMode?serviceNegotiationRows(view,state.serviceKey):[];
  const analysis=serviceMode?privateServiceAnalysis(view,state.serviceKey,state.objective):privateNegotiationAnalysis(view,supplierId,state.objective);
  const availability=serviceMode?serviceScenarioAvailability(view,state.serviceKey):materialScenarioAvailability(view,supplierId);
  const targets:MaterialTarget[]=!serviceMode&&material?material.lines.flatMap(line=>{
    const entry=state.entries[line.id];
    return entry&&entry.value!==""?[{lineId:line.id,basis:entry.basis,value:entry.value}]:[];
  }):[];
  const serviceTargets:ServiceTarget[]=serviceRows.flatMap(row=>{
    const value=state.serviceEntries[row.lineId];
    return value!==undefined&&value!==""?[{lineId:row.lineId,unit:row.unit,rateEur:value}]:[];
  });
  const scenario=!serviceMode&&state.expanded&&targets.length?privateMaterialScenario(view,supplierId,targets):null;
  const serviceScenario=serviceMode&&state.expanded&&serviceTargets.length?privateServiceScenario(view,state.serviceKey,serviceTargets):null;
  return {view,offer,analysis,availability,scenario,serviceScenario,serviceRows,serviceOptions,state,targets,
    choose:(objective:NegotiationObjective)=>change({objective}),
    switchScope:(scope:Scope)=>{if(scope!==state.scope)change({scope,objective:"price",serviceKey:"",expanded:false,entries:{},serviceEntries:{}});},
    selectService:(serviceKey:string)=>change({serviceKey,objective:"price",expanded:false,entries:{},serviceEntries:{}}),
    open:()=>change({expanded:true}),
    close:()=>change({expanded:false,entries:{},serviceEntries:{}}),
    edit:(lineId:string,entry:Entry)=>setStored(current=>{
      const active=current.key===key?current:initial(key);
      return {...active,entries:{...active.entries,[lineId]:entry}};
    }),
    editService:(lineId:string,value:string)=>setStored(current=>{
      const active=current.key===key?current:initial(key);
      return {...active,serviceEntries:{...active.serviceEntries,[lineId]:value}};
    }),
  };
}
type Model=ReturnType<typeof useCommercialNegotiation>;

function Opportunity({item,view}:{item:NegotiationOpportunity;view:CommercialOfferView}) {
  const title=item.kind==="net_price_gap"?"Scostamento netto osservato":item.kind==="lead_days_gap"?"Differenza nei tempi dichiarati":item.kind==="delivery_date_gap"?"Differenza nelle date dichiarate":item.kind==="coverage_gap"?"Righe da completare":"Condizioni da chiarire";
  const evidence=item.sources.map(ref=>view.decision?.[ref.kind].offers.find(o=>o.quoteId===ref.quoteId&&o.revisionNo===ref.revisionNo&&o.supplierId===ref.supplierId&&o.recipientId===ref.recipientId)).filter(o=>o!==undefined);
  return <article className="min-w-0 rounded-lg border border-[#dce6df] bg-white p-3" data-testid="negotiation-opportunity">
    <h3 className="text-xs font-bold text-[#214f3e]">{title}</h3>
    {item.differenceCents!==null&&<p className="mt-1 break-words text-lg font-bold tabular-nums text-[#173f35]">{money(item.differenceCents)}</p>}
    {item.differenceDays!==null&&<p className="mt-1 text-lg font-bold tabular-nums text-[#173f35]">{item.differenceDays} giorni</p>}
    {item.selectedDate&&item.benchmarkDate&&<p className="mt-1 text-sm font-semibold text-[#173f35]">{day(item.selectedDate)} → {day(item.benchmarkDate)}</p>}
    {item.kind==="net_price_gap"&&<p className="mt-1 text-xs leading-5 text-[#405e4b]">Differenza rispetto al minore prezzo netto confrontabile. Non rappresenta uno sconto ottenibile.</p>}
    {item.lineIds.length>0&&<ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-[#405e4b]">{item.lineIds.map(id=><li className="break-words [overflow-wrap:anywhere]" key={id}>{(item.sources[0]?.kind==="service"?view.serviceLines:view.materialLines).find(l=>l.id===id)?.title??"Riga richiesta"}</li>)}</ul>}
    {item.reasons.length>0&&<p className="mt-1 text-xs leading-5 text-[#405e4b]">{item.reasons.map(r=>reasons[r]).join(" · ")}</p>}
    {terms(item.terms)&&<p className="mt-1 text-xs leading-5 text-[#51685a]">{terms(item.terms)}</p>}
    {evidence.length>0&&<div className="mt-2 border-t border-[#e2eae4] pt-2 text-xs leading-5 text-[#405e4b]"><span className="font-semibold">Revisioni consultate</span>{evidence.map(o=><p key={o.quoteId+":"+o.revisionNo} className="break-words [overflow-wrap:anywhere]">{offerLabel(o)} · rev. {o.revisionNo}</p>)}</div>}
  </article>;
}
export function CommercialNegotiationInsights({model}:{model:Model}) {
  const {offer,analysis,availability,state,view,serviceOptions}=model;
  const serviceMode=state.scope==="service";
  return <section id="rfqc1-negotiation-insights" tabIndex={-1} aria-labelledby="negotiation-heading" data-testid="commercial-negotiation-insights" className="min-w-0 scroll-mt-24 border-b border-[#dce6df] bg-[#f3f6f4] p-3 sm:px-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 id="negotiation-heading" className="text-sm font-bold text-[#173f35]">Copilota negoziazione</h2>
      <span className="rounded-full border border-[#c7dbce] bg-white px-2 py-1 text-[11px] font-semibold text-[#21634e]">Analisi privata</span>
    </div>
    {view.serviceState!=="disabled"&&<div role="group" aria-label="Ambito negoziazione" className="mt-2 grid grid-cols-2 gap-1.5">
      {([{id:"material",label:"Materiali"},{id:"service",label:"Lavorazioni"}] as const).map(item=><button type="button" key={item.id} aria-pressed={state.scope===item.id} onClick={()=>model.switchScope(item.id)} className={button+" "+(state.scope===item.id?"border-[#709d83] bg-[#e2f0e6] text-[#173f35]":"border-[#cbd9d0] bg-white text-[#315844]")}>{item.label}</button>)}
    </div>}
    {serviceMode&&<div className="mt-2 min-w-0 rounded-lg border border-[#dce6df] bg-white p-2.5">
      <p className="text-xs leading-5 text-[#405e4b]">Scenario lavorazioni separato dal materiale. Non cambia il destinatario della chat.</p>
      {view.serviceState==="selected"?<>
        <label className="mt-2 block text-xs font-semibold text-[#405e4b]">Revisione lavorazione<select className={field+" mt-1"} value={state.serviceKey} onChange={event=>model.selectService(event.target.value)}><option value="">Seleziona una revisione</option>{serviceOptions.map(o=><option key={offerKey(o)} value={offerKey(o)}>{offerLabel(o)} · Rev. {o.revisionNo} · {o.coverage==="full"?money(o.fullTotalCents):"Copertura incompleta"}</option>)}</select></label>
        {offer&&<p data-testid="negotiation-service-selected-label" className="mt-1 break-words [overflow-wrap:anywhere] text-xs leading-5 text-[#405e4b]">{offerLabel(offer)} · Rev. {offer.revisionNo}</p>}
        {!serviceOptions.length&&<p className="mt-1 text-xs text-[#51685a]">Nessuna revisione attuale e verificabile.</p>}
      </>:<p className="mt-1 text-xs leading-5 text-[#51685a]">Apri esplicitamente una richiesta lavorazioni condivisa nel confronto offerte.</p>}
    </div>}
    {!offer?<p className="mt-2 text-xs leading-5 text-[#51685a]">{serviceMode?"Seleziona una revisione della lavorazione.":"Seleziona un fornitore con un'offerta verificabile."} Nessun dato stimato.</p>:<>
      <div className="mt-2 min-w-0 rounded-lg border border-[#d5e4d9] bg-white p-2.5" data-testid="negotiation-selected-offer">
        <p className="break-words [overflow-wrap:anywhere] text-xs font-semibold text-[#243e32]">{offerLabel(offer)} · Rev. {offer.revisionNo}</p>
        <div className="mt-1 flex flex-wrap items-baseline justify-between gap-1"><strong className="break-words tabular-nums text-lg text-[#173f35]">{money(offer.fullTotalCents)}</strong><span className="text-xs text-[#405e4b]">{offer.fullLines}/{offer.requestedLines} {serviceMode?"operazioni":"righe"} complete</span></div>
        <p className="mt-1 break-words text-xs text-[#51685a]">{serviceMode?"Lavorazioni · Condizioni da confermare":"Netto materiali"} · {offer.leadDays===null?"Tempi da verificare":offer.leadDays+" gg dichiarati"} · {offer.validity==="current"?"Valida fino al "+day(offer.validityUntil):offer.validity==="expired"?"Scaduta":"Validità da verificare"}</p>
      </div>
      <div role="group" aria-label="Obiettivo negoziazione" className="mt-2 grid grid-cols-2 gap-1.5 sm:flex sm:flex-wrap">{objectives.filter(o=>!serviceMode||o.id!=="delivery").map(o=><button type="button" key={o.id} aria-pressed={state.objective===o.id} onClick={()=>model.choose(o.id)} className={button+" "+(state.objective===o.id?"border-[#709d83] bg-[#e2f0e8] text-[#173f35]":"border-[#cbd9d0] bg-white text-[#315844]")}>{o.label}</button>)}</div>
      <div aria-live="polite" className="mt-2 space-y-2" data-testid="negotiation-opportunities">
        {analysis?.status==="ready"?analysis.opportunities.length?analysis.opportunities.map((item,i)=><Opportunity key={item.kind+":"+i} item={item} view={view}/>):<p className="rounded-lg border border-[#dce6df] bg-white p-2.5 text-xs leading-5 text-[#405e4b]">Nessuno scostamento documentato per questo obiettivo. Verifica le condizioni prima di negoziare.</p>:<p className="rounded-lg border border-[#dce6df] bg-white p-2.5 text-xs leading-5 text-[#51685a]">{failure(analysis?.reason)}</p>}
      </div>
      <div className="mt-2 flex min-w-0 flex-col items-start gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <button id="negotiation-open-scenario" type="button" aria-controls="rfqc1-negotiation-scenario" aria-expanded={state.expanded} disabled={availability?.status!=="hypothetical"} className={button+" w-full whitespace-normal border-[#21634e] bg-[#21634e] text-white sm:w-auto"} onClick={model.open}>Simula controproposta</button>
        {availability?.status!=="hypothetical"&&<p className="w-full min-w-0 break-words [overflow-wrap:anywhere] text-xs leading-5 text-[#51685a] sm:flex-1 sm:basis-40" data-testid="negotiation-scenario-unavailable">{failure(availability?.reason??(offer.coverage!=="full"?"incomplete_offer":null))}</p>}
      </div>
      <p className="mt-2 text-[11px] leading-5 text-[#51685a]">Evidenze al {view.decision?.asOfDate??"—"} (UTC) · Solo consultazione, nessun invio.</p>
    </>}
  </section>;
}
export function CommercialNegotiationScenario({model,reviewDisabled=false,deliveryEnabled=false}:{model:Model;reviewDisabled?:boolean;deliveryEnabled?:boolean}) {
  const {offer,state,scenario,serviceScenario,serviceRows,view}=model;
  const serviceMode=state.scope==="service",activeScenario=serviceMode?serviceScenario:scenario;
  const heading=useRef<HTMLHeadingElement>(null);
  const review=!serviceMode&&state.expanded&&scenario?.status==="hypothetical"&&scenario.source
    ?prepareMaterialNegotiationReview(view,scenario.source.supplierId,{evaluatedAt:view.evaluatedAt,reference:scenario.source,targets:model.targets}):null;
  const signature=review?.status==="prepared"?JSON.stringify([state.key,review,scenario?.lines,offer?.validityUntil,view.materialLines]):null;
  const [openedReview,setOpenedReview]=useState<string|null>(null);
  useEffect(()=>{if(openedReview!==null&&(openedReview!==signature||reviewDisabled))setOpenedReview(null);},[openedReview,signature,reviewDisabled]);
  useEffect(()=>{if(state.expanded)heading.current?.focus();},[state.expanded]);
  function cancel(){model.close();document.getElementById("negotiation-open-scenario")?.focus();}
  return <section id="rfqc1-negotiation-scenario" tabIndex={-1} aria-labelledby="negotiation-scenario-heading" data-testid="commercial-negotiation-scenario" className="min-w-0 scroll-mt-20 rounded-lg border border-[#d5e4d9] bg-[#f7faf8] p-3">
    <div className="flex flex-wrap items-center justify-between gap-1"><h2 ref={heading} tabIndex={-1} id="negotiation-scenario-heading" className="text-sm font-bold text-[#173f35] focus-visible:outline-2 focus-visible:outline-[#21634e]">Controproposta privata</h2>{state.expanded&&<button type="button" className={button+" border-[#c6d5cd] bg-white text-[#214f3e]"} onClick={cancel}>Annulla</button>}</div>
    <p className="mt-1 text-xs leading-5 text-[#51685a]">{serviceMode?"Lavorazioni":"Materiali"} · Simulazione locale · Nessuna bozza inviata</p>
    {offer&&<p className="mt-2 break-words [overflow-wrap:anywhere] text-xs font-semibold text-[#405e4b]">{offerLabel(offer)} · Rev. {offer.revisionNo}</p>}
    {!state.expanded?<p className="mt-2 text-xs leading-5 text-[#405e4b]">{serviceMode?"Imposta una tariffa per operazione dal copilota. Quantità e unità restano quelle quotate.":"Imposta un target per articolo dal copilota. Le righe senza target mantengono il prezzo originale."}</p>:offer&&<>
      <div className="mt-2 rounded-lg border border-[#dce6df] bg-white p-2.5"><p className="text-xs text-[#51685a]">Offerta netta attuale</p><p className="mt-1 break-words text-lg font-bold tabular-nums text-[#173f35]">{money(offer.fullTotalCents)}</p></div>
      <div aria-live="polite" className="mt-2">
        {activeScenario?.status==="hypothetical"?<div className="rounded-lg border border-[#c7dbce] bg-[#e8f3eb] p-3" data-testid="negotiation-scenario-result">
          <p className="text-xs font-semibold text-[#315844]">Totale netto ipotetico</p>
          <p className="mt-1 break-words text-xl font-bold tabular-nums text-[#173f35]" data-testid="negotiation-proposed-total">{money(activeScenario.proposedCents)}</p>
          <p className="mt-1 break-words text-xs font-semibold text-[#243e32]">{activeScenario.reductionCents!==null&&activeScenario.reductionCents<0?"Aumento ipotetico":"Riduzione richiesta"}: {money(activeScenario.reductionCents===null?null:Math.abs(activeScenario.reductionCents))} {percent(activeScenario.reductionBasisPoints)}</p>
        </div>:<p className="text-xs leading-5 text-[#51685a]" data-testid="negotiation-scenario-feedback">{activeScenario?(serviceMode&&activeScenario.reason==="invalid_target"?"Inserisci una tariffa non negativa, senza separatori delle migliaia e con massimo quattro decimali.":failure(activeScenario.reason)):"Inserisci almeno un target esplicito."}</p>}
      </div>
      {!serviceMode&&review?.status==="prepared"&&signature&&<div className="mt-2">
        <button type="button" disabled={reviewDisabled} className={button+" w-full border-[#21634e] bg-[#21634e] text-white"} onClick={()=>setOpenedReview(signature)}>Rivedi controproposta</button>
        {reviewDisabled&&<p className="mt-1 text-xs text-[#51685a]">Il profilo o lo stato della richiesta non consente la conferma.</p>}
      </div>}
      {serviceMode?<div className="mt-2 space-y-2" data-testid="negotiation-service-targets">{serviceRows.map((row,i)=>{
        const label=view.serviceLines.find(l=>l.id===row.lineId);
        const result=serviceScenario?.status==="hypothetical"?serviceScenario.lines.find(line=>line.lineId===row.lineId):null;
        const unit=serviceUnits[row.unit];
        return <div key={row.lineId} className="min-w-0 rounded-lg border border-[#dce6df] bg-white p-2.5" data-testid="negotiation-service-target-row" data-line-id={row.lineId}>
          <p className="break-words [overflow-wrap:anywhere] text-xs font-semibold text-[#243e32]">{label?.title??"Operazione "+(i+1)}</p>
          <p className="mt-1 break-words text-xs leading-5 text-[#405e4b]">{row.quantity} {unit} · Attuale: {rate(row.rateEur)} EUR/{unit}</p>
          <label className="mt-2 block text-xs font-semibold text-[#405e4b]">Target (EUR/{unit})<input aria-label={"Target lavorazione "+(i+1)} className={field+" mt-1"} type="text" inputMode="decimal" maxLength={14} placeholder="Invariato" value={state.serviceEntries[row.lineId]??""} onChange={event=>model.editService(row.lineId,event.target.value)}/></label>
          {result&&<p className="mt-1 break-words text-xs leading-5 text-[#405e4b]">{rate(result.rateEur)} EUR/{unit}<br/><strong className="tabular-nums">{money(result.proposedCents)}</strong></p>}
        </div>;
      })}</div>:<div className="mt-2 space-y-2">{offer.lines.map((line,i)=>{
        const entry=state.entries[line.id]??{basis:"eur_t" as const,value:""};
        const label=view.materialLines.find(l=>l.id===line.id);
        const result=scenario?.status==="hypothetical"?scenario.lines.find(l=>l.lineId===line.id):null;
        return <div key={line.id} className="min-w-0 rounded-lg border border-[#dce6df] bg-white p-2.5" data-testid="negotiation-target-row" data-line-id={line.id}>
          <p className="break-words [overflow-wrap:anywhere] text-xs font-semibold text-[#243e32]">{label?.title??"Riga "+(i+1)}</p>
          {label?.detail&&<p className="mt-0.5 break-words text-[11px] text-[#51685a]">{label.detail}</p>}
          <p className="mt-1 break-words text-xs text-[#405e4b]">Attuale: {rate(line.normalizedEurT)} €/t · {rate(line.normalizedEurM)} €/m</p>
          <div className="mt-2 grid min-w-0 grid-cols-[minmax(0,1fr)_80px] gap-1.5">
            <label className="min-w-0 text-[11px] font-semibold text-[#405e4b]">Target<input aria-label={"Target riga "+(i+1)} className={field+" mt-1"} type="text" inputMode="decimal" maxLength={19} value={entry.value} placeholder="Invariato" onChange={event=>model.edit(line.id,{...entry,value:event.target.value})}/></label>
            <label className="min-w-0 text-[11px] font-semibold text-[#405e4b]">Unità<select aria-label={"Unità target "+(i+1)} className={field+" mt-1"} value={entry.basis} onChange={event=>model.edit(line.id,{basis:event.target.value==="eur_m"?"eur_m":"eur_t",value:""})}><option value="eur_t">€/t</option><option value="eur_m">€/m</option></select></label>
          </div>
          {result&&<p className="mt-1 break-words text-xs leading-5 text-[#405e4b]">{rate(result.normalizedEurT)} €/t · {rate(result.normalizedEurM)} €/m<br/><strong className="tabular-nums">{money(result.proposedCents)}</strong></p>}
        </div>;
      })}</div>}
      <p className="mt-2 text-xs leading-5 text-[#405e4b]">IVA, trasporto e altri oneri esclusi. Consegna e accettazione non confermate. L'invio assistito non è abilitato.</p>
      {!reviewDisabled&&openedReview!==null&&openedReview===signature&&review?.status==="prepared"&&scenario?.status==="hypothetical"&&
        <CommercialNegotiationReviewDialog key={openedReview} review={review} lines={view.materialLines} scenarioLines={scenario.lines} validUntil={offer.validityUntil} deliveryEnabled={deliveryEnabled} onDismiss={()=>setOpenedReview(null)}/>}
    </>}
  </section>;
}
