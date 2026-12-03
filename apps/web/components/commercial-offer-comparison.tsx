"use client";

import { useEffect, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { DecisionSide, OfferFact, Reason } from "@/lib/commercial-offer-decision";
import { combinationOptions, formatOfferMoney as money, offerKey, offerLabel, orderedOffers, rankBasis, selectedCombination, summaryLinePrices, type CommercialOfferView, type DecisionLineLabel, type OfferObjective } from "@/lib/commercial-offer-view";

const button = "min-h-11 rounded-lg border border-[#c6d5cd] px-3 py-2 text-xs font-semibold text-[#214f3e] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#21634e] disabled:opacity-50";
const field = "mt-1 min-h-11 w-full min-w-0 rounded-lg border border-[#c6d5cd] bg-white px-2 py-2 text-sm text-[#203c30] focus-visible:outline-2 focus-visible:outline-[#21634e]";
const reasonLabels: Record<Reason,string> = {
  partial_coverage:"Quantità o operazioni parziali", no_coverage:"Nessuna copertura", missing_price:"Prezzo mancante", invalid_data:"Dati non coerenti", missing_response:"Risposta mancante", expired:"Validità scaduta", validity_unknown:"Validità non documentata", revision_pending:"Nuova revisione in corso", historical:"Revisione storica", declined:"Offerta declinata", revoked:"Accesso revocato", lead_unknown:"Tempi non completamente documentati", delivery_date_past:"Data di consegna trascorsa", terms_missing:"Condizioni da verificare", moq_unknown:"Minimo d'ordine non documentato", moq_unmet:"Minimo d'ordine non soddisfatto", target_incomplete:"Target incompleto", service_terms_unavailable:"Condizioni lavorazioni non documentate"
};
const rankLabels = {currentNetPrice:"Prezzo netto con validità documentata",netPriceBenchmark:"Benchmark netto condizionato",leadDays:"Giorni dichiarati per tutte le righe",deliveryDate:"Data dichiarata per tutte le righe",coverage:"Copertura della richiesta"} as const;
const objectives: readonly {id:OfferObjective;label:string}[] = [{id:"price",label:"Prezzo"},{id:"days",label:"Giorni"},{id:"date",label:"Data"},{id:"coverage",label:"Copertura"}];
const tabs = [{id:"material",label:"Materiali"},{id:"service",label:"Lavorazioni"},{id:"combined",label:"Combinazione"}] as const;
type Tab = typeof tabs[number]["id"];
const coverageLabels = {full:"Completa",partial:"Parziale",none:"Non disponibile",unknown:"Non verificata"} as const;
const lifecycleLabels = {current:"Ultima revisione",revision_pending:"Revisione in corso",historical:"Storico",declined:"Declinata",revoked:"Revocata",invalid:"Dati non coerenti"} as const;
function day(value:string|null) { return value ? value.slice(0,10).split("-").reverse().join("/") : "Non documentata"; }
function numeric(value:number|string|null) { return value === null || value === "" || !Number.isFinite(Number(value)) ? "Non disponibile" : Number(value).toLocaleString("it-IT",{maximumFractionDigits:4}); }
function coverage(o:OfferFact) {
  if (o.coveragePct === null) return "Copertura non verificata";
  if (o.coverageBasis === "complete_operations") return o.fullLines+"/"+o.requestedLines+" operazioni complete";
  return (o.coverage === "partial" && o.coveragePct >= 99.995 ? "<100" : o.coveragePct.toLocaleString("it-IT",{maximumFractionDigits:2}))+"% t · "+o.fullLines+"/"+o.requestedLines+" righe complete";
}
function serviceMessage(view:CommercialOfferView) {
  switch(view.serviceState) {
    case "disabled": return "Lavorazioni non disponibili in questo ambiente. Il confronto materiali resta disponibile.";
    case "unavailable": return "Richiesta lavorazioni non disponibile o non verificabile. Scegli una richiesta autorizzata o aggiorna.";
    case "empty": return "Nessuna richiesta lavorazioni condivisa per questa Distinta.";
    case "choose": return "Seleziona esplicitamente una richiesta lavorazioni condivisa.";
    default: return null;
  }
}
function SideMessage({side}:{side:DecisionSide}) {
  const message = side.status === "empty" ? "In attesa di offerte confrontabili." : side.status === "scope_mismatch" || side.status === "invalid_data" ? "Dati non coerenti con la richiesta. Aggiorna il confronto; nessun risultato stimato." : "Confronto non disponibile. Verifica accesso e stato della richiesta.";
  return <p className="rounded-lg border border-[#e1e9e3] bg-[#f7faf8] p-3 text-xs leading-5 text-[#51685a]">{message}</p>;
}

/** Compact companion to the one full panel. Both consume the same authorized facts. */
export function CommercialOfferDecisionSummary({view}:{view:CommercialOfferView}) {
  const d=view.decision;
  const rows=d?orderedOffers(d.material,"price"):[];
  const best=rows.filter(r=>r.rank===1);
  const fast=d?orderedOffers(d.material,"days").filter(r=>r.rank===1):[];
  const linePrices=summaryLinePrices(view);
  return <div className="min-w-0 space-y-3" data-testid="commercial-offer-summary">
    <h2 className="text-sm font-bold text-[#1c4232]">Confronto offerte</h2>
    {!d?<p className="text-xs text-[#51685a]">Confronto non disponibile.</p>:d.material.status!=="ready"?<SideMessage side={d.material}/>:<>
      <p className="text-xs text-[#51685a]">{d.material.offers.length} offerte materiali · {d.material.rankings.currentNetPrice.length} complete con validità documentata</p>
      {best.length?<div className="rounded-lg border border-[#dce9df] bg-[#f4faf5] p-2.5"><p className="text-[11px] font-medium text-[#365c49]">{rankLabels[best[0].basis]}</p><p className="mt-1 break-words text-sm font-bold tabular-nums text-[#173f35]">{money(best[0].offer.fullTotalCents)}</p><p className="break-words text-xs text-[#51685a]">{best.slice(0,2).map(r=>offerLabel(r.offer)).join(" · ")}{best.length>2?" +"+(best.length-2):""}{best.length>1?" · pari merito":""}</p></div>:<p className="text-xs text-[#51685a]">Nessun totale completo attuale confrontabile.</p>}
      {fast.length>0&&<p className="break-words text-xs text-[#315844]">Tempi dichiarati: <strong>{fast[0].offer.leadDays} gg</strong> · {fast.length===1?offerLabel(fast[0].offer):fast.length+" offerte a pari merito"}</p>}
      {linePrices.length>0&&<details open data-testid="commercial-offer-line-prices" className="rounded-lg border border-[#e2eae4] p-2"><summary className="min-h-10 cursor-pointer py-2 text-xs font-semibold text-[#214f3e]">Prezzi per articolo</summary>{linePrices.map(({label,prices,remaining})=><div key={label.id} className="border-t border-[#e3ebe5] py-2"><p className="break-words text-xs font-semibold text-[#405e4b]">{label.title}</p>{prices.length?prices.map(p=><div key={p.key} className="mt-1 flex flex-wrap justify-between gap-x-2 gap-y-0.5 text-[11px] text-[#51685a]"><span className="min-w-0 break-words">{p.name}{p.coverage==="partial"?" · parziale":""}{p.validity==="unknown"?" · validità da verificare":""}</span><strong className="tabular-nums">{numeric(p.eurT)} EUR/t</strong></div>):<p className="text-xs text-[#51685a]">Nessun prezzo attuale.</p>}{remaining>0&&<p className="text-[11px] text-[#51685a]">Altre {remaining} offerte nel dettaglio.</p>}</div>)}</details>}
    </>}
    <a className={button+" flex items-center justify-center bg-white"} href="#commercial-offer-decision">Apri confronto completo</a>
  </div>;
}

function OfferRow({offer:o,rank,labels}:{offer:OfferFact;rank:number|null;labels:readonly DecisionLineLabel[]}) {
  const historical=o.lifecycle!=="current" || o.validity==="expired";
  const amount=o.fullTotalCents??o.subtotalCents;
  const amountLabel=o.fullTotalCents!==null?"Totale netto quotato":o.subtotalCents!==null?"Subtotale coperto":"Importo";
  return <article data-testid="commercial-offer-row" className="min-w-0 rounded-lg border border-[#dce6df] bg-white p-3">
    <div className="grid min-w-0 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,auto)] sm:items-start">
      <div className="min-w-0"><div className="flex flex-wrap items-baseline gap-2"><h3 className="min-w-0 break-words text-sm font-semibold text-[#173f35]">{offerLabel(o)}</h3>{rank!==null&&<span className="text-xs font-semibold text-[#315e49]">Pos. {rank}</span>}</div><p className="text-xs text-[#51685a]">Rev. {o.revisionNo} · {day(o.submittedAt)} · {lifecycleLabels[o.lifecycle]}</p></div>
      <div className="min-w-0 sm:text-right"><p className="break-words text-base font-bold tabular-nums text-[#173f35]">{money(amount)}</p><p className="text-[11px] text-[#51685a]">{amountLabel}</p></div>
    </div>
    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#405e4b]"><strong>{coverageLabels[o.coverage]} · {coverage(o)}</strong><span>{o.validity==="expired"?"Scaduta":o.validity==="current"?"Valida fino al "+day(o.validityUntil):"Validità da verificare"}</span>{o.leadDays!==null&&<span>{o.leadDays} gg dichiarati</span>}{o.deliveryDate!==null&&<span>Data {day(o.deliveryDate)}</span>}</div>
    {o.coveragePct!==null&&<div aria-hidden="true" className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#e6ede8]"><div className={"h-full rounded-full "+(o.coverage==="full"&&!historical?"bg-[#21634e]":"bg-[#a38a59]")} style={{width:Math.max(0,Math.min(100,o.coveragePct))+"%"}}/></div>}
    <p className="mt-2 text-xs font-medium text-[#405e4b]">{o.advisory==="excluded"?"Non selezionabile":o.advisory==="conditional"?"Da verificare":"Candidata · verifica finale necessaria"}{o.reasons.length?" · "+o.reasons.slice(0,2).map(r=>reasonLabels[r]).join(" · "):""}</p>
    <details className="mt-2 border-t border-[#e6ede8]"><summary className="min-h-11 cursor-pointer py-3 text-xs font-semibold text-[#214f3e]">Articoli, condizioni e motivazioni</summary>
      <dl className="grid gap-2 text-xs text-[#405e4b] sm:grid-cols-2"><div><dt className="font-semibold">Resa</dt><dd className="break-words">{o.incoterm??"Non documentata"}</dd></div><div><dt className="font-semibold">Pagamento</dt><dd className="break-words">{o.paymentTerms??"Non documentato"}</dd></div><div><dt className="font-semibold">Minimo d'ordine</dt><dd>{o.moq==="met"?"Soddisfatto":o.moq==="unmet"?"Non soddisfatto":"Non documentato"}</dd></div><div><dt className="font-semibold">Delta target completo</dt><dd>{money(o.targetDeltaCents)}</dd></div></dl>
      {o.reasons.length>0&&<p className="mt-2 break-words text-xs text-[#51685a]">{o.reasons.map(r=>reasonLabels[r]).join(" · ")}</p>}
      <div className="mt-2 divide-y divide-[#e3ebe5]">{o.lines.map((l,i)=>{const label=labels.find(x=>x.id===l.id);return <div key={l.id} className="grid min-w-0 gap-1 py-2 text-xs sm:grid-cols-[minmax(0,1fr)_auto]"><div className="min-w-0"><p className="break-words font-semibold text-[#304c3b]">{label?.title??"Riga "+(i+1)}</p><p className="break-words text-[#51685a]">{label?.detail} · {coverageLabels[l.coverage]}</p>{l.normalizedEurT!==null&&<p className="text-[#51685a]">{numeric(l.normalizedEurT)} EUR/t · {numeric(l.normalizedEurM)} EUR/m</p>}</div><span className="break-words font-semibold tabular-nums text-[#304c3b]">{money(l.amountCents)}</span></div>;})}</div>
    </details>
  </article>;
}
function OfferList({side,objective,labels}:{side:DecisionSide;objective:OfferObjective;labels:readonly DecisionLineLabel[]}) {
  if(side.status!=="ready")return <SideMessage side={side}/>;
  const rows=orderedOffers(side,objective);
  const current=rows.filter(({offer:o})=>["current","revision_pending"].includes(o.lifecycle)&&o.validity!=="expired");
  const history=rows.filter(r=>!current.includes(r));
  const terms=side.termsComparison;
  return <div className="min-w-0 space-y-2">
    <p className="text-xs leading-5 text-[#51685a]">{rankLabels[rankBasis(side,objective)]}. {rows.some(r=>r.rank!==null)?"Pari merito mantenuti; nessuna aggiudicazione automatica.":"Nessuna offerta classificabile per questo criterio."}</p>
    {terms!=="not_applicable"&&<p className="rounded-lg bg-[#f3f6f3] p-2 text-xs leading-5 text-[#405e4b]">{terms==="different"?"Rese o pagamenti dichiarati differenti.":terms==="unknown"?"Alcune condizioni commerciali non sono documentate.":"Rese e pagamenti dichiarati uguali, da verificare."} Il prezzo netto non attesta il costo consegnato.</p>}
    {!current.length&&<p className="text-xs text-[#51685a]">Nessuna offerta attuale confrontabile.</p>}
    {current.map(r=><OfferRow key={offerKey(r.offer)} offer={r.offer} rank={r.rank} labels={labels}/>)}
    {history.length>0&&<details className="rounded-lg border border-[#dce6df] p-2"><summary className="min-h-11 cursor-pointer py-3 text-xs font-semibold text-[#214f3e]">Storico e offerte escluse ({history.length})</summary><div className="space-y-2">{history.map(r=><OfferRow key={offerKey(r.offer)} offer={r.offer} rank={null} labels={labels}/>)}</div></details>}
  </div>;
}
function RequestPicker({view,pending,onOpen}:{view:CommercialOfferView;pending:boolean;onOpen:(id:string)=>void}) {
  const [selected,setSelected]=useState(view.selectedRequestId??"");
  const message=serviceMessage(view);
  return <div className="space-y-2 rounded-lg border border-[#dce6df] bg-[#f7faf8] p-3">
    {view.serviceRequests.length>0&&<form className="flex min-w-0 flex-wrap items-end gap-2" onSubmit={(e:FormEvent<HTMLFormElement>)=>{e.preventDefault();onOpen(selected);}}><label className="min-w-0 flex-1 text-xs font-semibold text-[#405e4b]">Richiesta lavorazioni condivisa<select aria-label="Richiesta lavorazioni condivisa" className={field} disabled={pending} value={selected} onChange={e=>setSelected(e.target.value)}><option value="">Seleziona una richiesta</option>{view.serviceRequests.map((r,i)=><option key={r.id} value={r.id}>{day(r.createdAt)} · {r.lineCount} operazioni · {i+1}</option>)}</select></label><button className={button+" bg-white"} disabled={pending||selected===(view.selectedRequestId??"")} type="submit">Apri</button></form>}
    {message&&<p className="text-xs leading-5 text-[#51685a]">{message}</p>}
    {view.selectedRequestId&&<p className="text-xs text-[#405e4b]">Richiesta aperta: {view.serviceLines.length} operazioni. Nessun dato di consegna o pagamento dedotto.</p>}
  </div>;
}
function Combined({view}:{view:CommercialOfferView}) {
  const [material,setMaterial]=useState("");const [service,setService]=useState("");const [confirmed,setConfirmed]=useState(false);
  const d=view.decision;
  const m=d?combinationOptions(d.material):[],s=d?combinationOptions(d.service):[];
  const pair=selectedCombination(view,material,service,confirmed);
  if(view.serviceState!=="selected"||!m.length||!s.length)return <p className="text-xs leading-5 text-[#51685a]">Per calcolare una combinazione servono un'offerta materiali completa e una revisione lavorazioni completa, entrambe selezionabili sulla stessa Distinta. Un dato mancante non equivale a zero.</p>;
  return <div className="min-w-0 space-y-3">
    <div className="grid min-w-0 gap-3 sm:grid-cols-2"><label className="min-w-0 text-xs font-semibold text-[#405e4b]">Offerta materiali<select aria-label="Offerta materiali" className={field} value={material} onChange={e=>{setMaterial(e.target.value);setConfirmed(false);}}><option value="">Seleziona revisione</option>{m.map(o=><option key={offerKey(o)} value={offerKey(o)}>{offerLabel(o)} · rev. {o.revisionNo} · {money(o.fullTotalCents)}</option>)}</select>{m.filter(o=>offerKey(o)===material).map(o=><span key={offerKey(o)} data-testid="combined-material-selected-label" className="mt-1 block break-words [overflow-wrap:anywhere] text-xs leading-5 text-[#405e4b]">{offerLabel(o)} · Rev. {o.revisionNo} · {money(o.fullTotalCents)}</span>)}</label><label className="min-w-0 text-xs font-semibold text-[#405e4b]">Offerta lavorazioni<select aria-label="Offerta lavorazioni" className={field} value={service} onChange={e=>{setService(e.target.value);setConfirmed(false);}}><option value="">Seleziona revisione</option>{s.map(o=><option key={offerKey(o)} value={offerKey(o)}>{offerLabel(o)} · rev. {o.revisionNo} · {money(o.fullTotalCents)}</option>)}</select>{s.filter(o=>offerKey(o)===service).map(o=><span key={offerKey(o)} data-testid="combined-service-selected-label" className="mt-1 block break-words [overflow-wrap:anywhere] text-xs leading-5 text-[#405e4b]">{offerLabel(o)} · Rev. {o.revisionNo} · {money(o.fullTotalCents)}</span>)}</label></div>
    <label className="flex min-h-11 items-start gap-2 text-xs leading-5 text-[#405e4b]"><input className="mt-1 h-4 w-4 shrink-0" type="checkbox" checked={confirmed} disabled={!m.some(o=>offerKey(o)===material)||!s.some(o=>offerKey(o)===service)} onChange={e=>setConfirmed(e.target.checked)}/>Confermo che la richiesta lavorazioni selezionata comprende tutte le operazioni necessarie per questa combinazione.</label>
    {pair?.status==="conditional"&&pair.totalCents!==null?<div className="rounded-lg border border-[#c9ddcf] bg-[#f1f8f3] p-3" aria-live="polite" data-testid="commercial-offer-combined-total"><dl className="space-y-2 text-sm text-[#304c3b]"><div className="flex flex-wrap justify-between gap-2"><dt>Materiali</dt><dd className="font-semibold tabular-nums">{money(pair.materialCents)}</dd></div><div className="flex flex-wrap justify-between gap-2"><dt>Lavorazioni</dt><dd className="font-semibold tabular-nums">{money(pair.serviceCents)}</dd></div><div className="flex flex-wrap justify-between gap-2 border-t border-[#c9ddcf] pt-2"><dt className="font-semibold">Totale netto condizionato</dt><dd className="font-bold tabular-nums text-[#173f35]">{money(pair.totalCents)}</dd></div></dl><p className="mt-2 text-xs leading-5 text-[#405e4b]">IVA, trasporto e altri oneri esclusi. Tempi complessivi e condizioni da verificare. Non costituisce ordine o aggiudicazione.</p></div>:<p className="text-xs text-[#51685a]" aria-live="polite">{confirmed?"Combinazione non disponibile. Aggiorna le offerte e verifica le revisioni.":"Seleziona le due revisioni e conferma il perimetro per visualizzare il totale."}</p>}
  </div>;
}

export function CommercialOfferDecisionPanel({view}:{view:CommercialOfferView}) {
  const router=useRouter();const [pending,start]=useTransition();
  const [ready,setReady]=useState(false);
  useEffect(()=>{setReady(true);},[]);
  const [tab,setTab]=useState<Tab>(view.selectedRequestId?"service":"material");const [objective,setObjective]=useState<OfferObjective>("price");
  const d=view.decision;
  const open=(requestId:string)=>{if(!ready||pending||requestId&&!view.serviceRequests.some(r=>r.id===requestId))return;const params=new URLSearchParams(window.location.search);if(requestId)params.set("lavorazioni",requestId);else params.delete("lavorazioni");const search=params.toString();start(()=>router.replace(window.location.pathname+(search?"?"+search:"")+"#commercial-offer-decision",{scroll:false}));};
  return <section id="commercial-offer-decision" aria-labelledby="commercial-offer-decision-heading" aria-busy={!ready||pending} data-testid="commercial-offer-decision" data-decision-ready={ready?"true":"false"} className="min-w-0 scroll-mt-20 rounded-xl border border-[#ccdcd1] bg-white p-3 sm:p-4">
    <div className="flex flex-wrap items-center justify-between gap-2"><div className="min-w-0"><h2 id="commercial-offer-decision-heading" className="text-base font-bold text-[#173f35]">Confronto decisionale</h2><p className="text-xs text-[#51685a]">Evidenze delle offerte · nessuna azione automatica</p></div><button type="button" className={button+" bg-white"} disabled={!ready||pending} onClick={()=>start(()=>router.refresh())}>Aggiorna</button></div>
    <div role="group" aria-label="Ambito confronto" className="mt-3 flex flex-wrap gap-1.5">{tabs.map(t=><button type="button" key={t.id} aria-pressed={tab===t.id} className={button+(tab===t.id?" bg-[#e4f0e8] border-[#699a7e]":" bg-white")} onClick={()=>setTab(t.id)} disabled={!ready||pending}>{t.label}</button>)}</div>
    {pending?<p role="status" className="mt-3 text-xs text-[#51685a]">Aggiornamento delle offerte autorizzate...</p>:<div className="mt-3 min-w-0 space-y-3">
      {!d?<p className="text-xs text-[#51685a]">Confronto non disponibile per questa richiesta.</p>:<>
        {tab!=="material"&&<RequestPicker key={view.evaluatedAt} view={view} pending={!ready||pending} onOpen={open}/>}
        {tab!=="combined"&&(tab==="material"||view.serviceState==="selected")&&<div role="group" aria-label="Criterio confronto" className="flex flex-wrap gap-1.5">{objectives.map(o=><button type="button" key={o.id} aria-pressed={objective===o.id} className={button+(objective===o.id?" bg-[#e4f0e8] border-[#699a7e]":" bg-white")} disabled={!ready||pending} onClick={()=>setObjective(o.id)}>{o.label}</button>)}</div>}
        {tab==="material"&&<>{d.targetCents!==null&&<p className="text-xs text-[#405e4b]">Target completo: <strong>{money(d.targetCents)}</strong></p>}<OfferList side={d.material} objective={objective} labels={view.materialLines}/>{d.splitBenchmark&&<details className="rounded-lg border border-[#dce6df] p-2"><summary className="min-h-11 cursor-pointer py-3 text-xs font-semibold text-[#214f3e]">Benchmark split teorico</summary><p className="text-xs leading-5 text-[#51685a]">{money(d.splitBenchmark.totalCents)} · riferimento RFQH5 non filtrato per condizioni e validità. Non costituisce una combinazione eseguibile o un'assegnazione.</p></details>}</>}
        {tab==="service"&&view.serviceState==="selected"&&<OfferList side={d.service} objective={objective} labels={view.serviceLines}/>}
        {tab==="combined"&&<Combined key={view.evaluatedAt+":"+(view.selectedRequestId??"")} view={view}/>}
        <p className="text-[11px] text-[#51685a]">Validità valutata al {day(d.asOfDate)} (UTC). Le azioni commerciali rimangono nei flussi autorizzati.</p>
      </>}
    </div>}
  </section>;
}
