import Link from "next/link";
import type { AdvisoryReport,Agent,Finding } from "@/lib/net-eu-engine1-specialists";
const names:Record<Agent,string>={discovery:"Discovery industriale",quality:"Qualità dei dati",capacity:"Capacità e orchestrazione"};
const state={evaluated:"Valutato",partial:"Valutazione parziale",unavailable:"Non valutabile"};
const freshness={fresh:"Recente",missing:"Assente",stale:"Non recente",future:"Data futura",invalid:"Data non valida"};
const targets:Record<Finding["target"],{href:string;label:string}>={
 intelligence:{href:"#intelligence",label:"Indicatori nazionali"},operations:{href:"#operations",label:"Verifica configurazione"},
 monitor:{href:"#eu-monitor",label:"Monitor europeo"},italy:{href:"/platform/company-discovery/scale15k",label:"Monitor Italia"}
};
const time=(x:string|null)=>x?new Intl.DateTimeFormat("it-IT",{dateStyle:"short",timeStyle:"short",timeZone:"Europe/Rome"}).format(new Date(x)):"—";
const display=(v:number|string|boolean)=>typeof v==="number"?v.toLocaleString("it-IT"):typeof v==="boolean"?(v?"Sì":"No"):v;
export function EuropeanSpecialistsView({report}:{report:AdvisoryReport}){
 return <section id="specialists" data-testid="eu-specialists" aria-label="Specialisti europei" className="min-w-0 rounded-xl border border-[#dce5df] bg-white p-3 sm:p-4">
  <header className="flex flex-wrap items-start justify-between gap-2">
   <div><p className="text-[10px] font-bold uppercase tracking-wider text-[#527063]">European Agent System · G1</p>
   <h2 className="mt-1 text-base font-semibold text-[#193e30]">Raccomandazioni operative</h2>
   <p className="text-xs leading-5 text-[#52655b]">Tre specialisti a regole verificabili, in sola lettura. Nessuna chiamata a modelli AI o azione automatica.</p></div>
   <div className="text-xs text-[#52655b]">{report.totalFindings} segnalazioni · {time(report.evaluatedAt)}</div>
  </header>
  <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-[#52655b]">
   {Object.entries(report.sources).map(([s,v])=><span key={s}>{s}: <strong>{freshness[v.status]}</strong>{v.observedAt?" · "+time(v.observedAt):""}</span>)}
  </div>
  <div className="mt-3 grid gap-2 xl:grid-cols-3">
   {report.agents.map(a=><section key={a.agent} aria-label={names[a.agent]} className="min-w-0 rounded-lg border border-[#dce5df] p-3">
    <h3 className="text-sm font-semibold text-[#193e30]">{names[a.agent]}</h3>
    <p className="mt-1 text-xs text-[#52655b]">{state[a.status]}</p>
    {a.findings.length===0?<p className="mt-2 text-xs leading-5 text-[#52655b]">{a.status==="unavailable"?"Dati insufficienti per una valutazione.":"Nessuna segnalazione dalle regole applicabili. Non è una certificazione di salute."}</p>:null}
    <div className="mt-2 space-y-3">
     {a.findings.map(f=><article key={f.id} className="min-w-0 border-t border-[#e6ece8] pt-2">
      <div className="flex flex-wrap items-baseline gap-2"><span className={f.priority==="P0"?"text-[11px] font-bold text-[#85501e]":"text-[11px] font-semibold text-[#52655b]"}>{f.priority}</span><h4 className="min-w-0 text-xs font-semibold text-[#193e30]">{f.title}</h4></div>
      <p className="mt-1 text-xs leading-5 text-[#52655b]">{f.reason}</p>
      <p className="mt-1 text-xs font-medium leading-5 text-[#213d31]">{f.recommendation}</p>
      <details className="mt-2 text-xs text-[#52655b]"><summary className="cursor-pointer font-semibold">Evidenze · {f.evidence.length}</summary>
       <dl className="mt-1 grid gap-1">{f.evidence.map(e=><div key={e.source+e.metric} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-baseline gap-2 border-b border-[#edf1ee] py-1"><dt className="min-w-0 break-words">{e.label} <span className="text-[10px]">({e.source})</span></dt><dd className="max-w-[120px] break-all text-right font-semibold tabular-nums">{display(e.value)}</dd></div>)}</dl>
       <p className="mt-1 text-[10px]">Snapshot: {time(f.evidence[0]?.observedAt??null)}. Valori derivati indicati in percentuale.</p>
      </details>
      <Link href={targets[f.target].href} className="mt-2 inline-flex min-h-8 items-center text-xs font-semibold text-[#175640] underline underline-offset-4">{targets[f.target].label}</Link>
     </article>)}
    </div>
    {a.omitted>0?<p className="mt-2 text-xs text-[#52655b]">Altre segnalazioni non mostrate: {a.omitted}. Consultare i registri completi.</p>:null}
    {a.limitations.length>0?<details className="mt-3 border-t border-[#e6ece8] pt-2 text-[11px] leading-5 text-[#52655b]"><summary className="cursor-pointer font-semibold">Limiti della valutazione ({a.limitations.length})</summary>{a.limitations.map(l=><p key={l}>{l}</p>)}</details>:null}
   </section>)}
  </div>
  <p className="mt-3 text-[11px] leading-5 text-[#52655b]">G1 · shadow rules · soglie di triage, non autorizzazioni. Le raccomandazioni non modificano code, quote, pesi, pubblicazioni o diritti. Una nuova lettura ricalcola le evidenze; nessuno storico agenti è ancora persistito.</p>
 </section>;
}
