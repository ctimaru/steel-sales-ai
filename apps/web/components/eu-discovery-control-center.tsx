import Link from "next/link";
import type { ReactNode } from "react";
import type { EuMonitor } from "@/lib/net-eu-engine1-monitor";

const route="/platform/company-discovery/europe";
const number=(n:number|null)=>n===null?"—":n.toLocaleString("it-IT");
const time=(v:string|null)=>v?new Intl.DateTimeFormat("it-IT",{dateStyle:"short",timeStyle:"short",timeZone:"Europe/Rome"}).format(new Date(v)):"—";
const surface="rounded-xl border border-[#dce5df] bg-white";
const label="text-[11px] font-semibold text-[#52655b]";
const name={DE:"Germania",RO:"Romania"};
const stateLabel:Record<string,string>={disabled:"Disabilitato",expired:"Autorizzazione scaduta",shadow:"Simulazione",live:"Modalità live",
  circuit_open:"Pausa di sicurezza",not_scheduled:"Non pianificato",configuration_conflict:"Configurazione in conflitto",
  scheduled:"Pianificato",inactive:"Inattivo",settled:"Consegnato",no_capacity:"Nessuna capacità",error:"Errore"};
function Metric({title,value,note}:{title:string;value:number|null;note:string}){
  return <div className={surface+" p-3"}>
    <p className={label}>{title}</p><p className="mt-1 text-[25px] font-semibold leading-tight tabular-nums text-[#173c2d]">{number(value)}</p>
    <p className="mt-1 text-[11px] leading-4 text-[#607168]">{note}</p>
  </div>;
}
function MarketRow({m}:{m:EuMonitor["markets"][number]}){
  const gates=m.activation_ready&&m.route_active&&m.handoff_active&&m.native_active;
  const reasons=[!m.activation_ready?"Canary non attestato":null,!m.route_active?"Routing non autorizzato":null,!m.handoff_active?"Trasferimento non autorizzato":null,!m.native_active?"Policy nazionale inattiva":null].filter(Boolean);
  return <section className={surface+" min-w-0 p-4"} aria-label={name[m.country]}>
    <div className="flex items-start justify-between gap-3">
      <div><p className="text-[10px] font-bold uppercase tracking-wider text-[#587167]">{m.country} · Adattatore nazionale</p>
        <h3 className="mt-1 text-base font-semibold text-[#193e30]">{name[m.country]}</h3>
      </div>
      <span className={gates?"text-xs font-semibold text-[#1d6245]":"text-xs font-semibold text-[#85501e]"}>{gates?"Gate nazionali pronti":"Gate non pronti"}</span>
    </div>
    <div className="mt-3 grid grid-cols-3 gap-3 border-y border-[#e6ece8] py-3">
      <div><p className={label}>Pubblicate</p><p className="text-xl font-semibold tabular-nums">{number(m.published)}</p></div>
      <div><p className={label}>Pronte EU</p><p className="text-xl font-semibold tabular-nums">{number(m.ready)}</p></div>
      <div><p className={label}>Trattenute</p><p className="text-xl font-semibold tabular-nums">{number(m.held)}</p></div>
    </div>
    <div className="mt-3 flex justify-between gap-2 text-xs"><span>Arretrato nazionale</span><strong className="tabular-nums">{number(m.backlog)} / {number(m.backlog_cap)}</strong></div>
    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[#e7eee9]" aria-hidden="true"><div className="h-full rounded-full bg-[#347a57]" style={{width:Math.min(100,m.backlog_cap?m.backlog/m.backlog_cap*100:m.backlog?100:0)+"%"}}/></div>
    <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
      {[
        ["Peso priorità",m.weight],["Allocazione teorica",m.plan_allocation],
        ["Routing residuo UTC",m.route_remaining],["Trasferimenti residui UTC",m.handoff_remaining],
        ["Ingressi residui UTC",m.shared_intake_remaining],["Verifiche residue UTC",m.crawl_remaining],
        ["Prenotazioni attive",m.inflight+" / "+m.inflight_cap],["Tentativi nazionali 24h",m.crawl_attempts_24h],
        ["Record osservati 24h",m.observations_24h],["Puntatori fonte 24h",m.pointers_24h],
        ["Finestre registrate 24h",m.windows_24h],["Consegne EU 24h",m.handoffs_24h]
      ].map(([k,v])=><div key={k} className="flex flex-col gap-0.5 border-b border-[#edf1ee] pb-1.5"><dt className="text-[#52655b]">{k}</dt><dd className="font-semibold tabular-nums text-[#213d31]">{typeof v==="number"?number(v):v}</dd></div>)}
    </dl>
    {reasons.length>0?<p className="mt-3 text-xs leading-5 text-[#85501e]">{reasons.join(" · ")}</p>:null}
    <p className="mt-2 text-[11px] leading-4 text-[#607168]">Pronte EU = idoneità strutturale; diritti e identità vengono ricontrollati alla consegna.</p>
  </section>;
}
export function EuropeanDiscoveryControlCenterView({snapshot,operations,intelligence,specialists,reasoning}:{snapshot:EuMonitor|null;operations?:ReactNode;intelligence?:ReactNode;specialists?:ReactNode;reasoning?:ReactNode}){
  const total=snapshot?snapshot.markets.reduce((a,m)=>a+m.handoffs_24h,0):null;
  const ready=snapshot?snapshot.markets.reduce((a,m)=>a+m.ready,0):null;
  const max=snapshot?Math.max(1,...snapshot.history.map(d=>d.ro+d.de)):1;
  return <main id="eu-monitor" data-testid="eu-discovery-control-center" className="mx-auto w-full max-w-[1440px] min-w-0 space-y-4 text-[#263e33]">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <Link href="/platform/company-discovery" className="text-xs font-semibold text-[#175640] underline underline-offset-4">← Discovery aziende</Link>
        <p className="mt-3 text-[10px] font-bold uppercase tracking-[0.14em] text-[#527063]">Network intelligence · EU-ENGINE1</p>
        <h1 className="mt-1 text-xl font-semibold tracking-tight text-[#183e33] sm:text-2xl">European Discovery Control Center</h1>
        <p className="mt-1 max-w-3xl text-sm text-[#52635b]">Capacità, code e rendimento dei mercati. Monitoraggio amministrativo{operations?" e gestione operativa":" in sola lettura"}.</p>
      </div>
      <form method="get" action={route} className="flex items-center gap-2">
        <button type="submit" className="platform-secondary min-h-10 rounded-lg px-3 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2">Aggiorna dati</button>
      </form>
    </header>
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#dce5df] pb-2 text-xs text-[#52655b]">
      <span>Fonte: registri PostgreSQL dell&apos;ambiente corrente</span>
      <span>Rilevazione: {snapshot?time(snapshot.observed_at)+" (Roma)":"non disponibile"}</span>
    </div>
    {!snapshot?<section className={surface+" border-l-4 border-l-amber-500 p-4"} role="status">
      <h2 className="text-sm font-semibold">Telemetria europea non disponibile</h2>
      <p className="mt-1 text-sm leading-6 text-[#52655b]">Il backend F1 o i registri richiesti non sono ancora raggiungibili. I valori mancanti restano non disponibili, non zero. Verifica migrazioni e autorizzazioni prima dell&apos;attivazione.</p>
    </section>:null}
    <section className="grid grid-cols-2 gap-2 xl:grid-cols-4" aria-label="Indicatori principali">
      <Metric title="Network pubblicato" value={snapshot?.network.total_published??null} note="Profili pubblicati non archiviati"/>
      <Metric title="Candidature pronte EU" value={ready} note="Romania + Germania"/>
      <Metric title="Consegne EU · 24h" value={total} note="Ricevute nazionali, non pubblicazioni"/>
      <Metric title="Errori orchestratore · 24h" value={snapshot?.errors_24h??null} note="Registro E3; errori cron separati"/>
    </section>
    {reasoning}
    {specialists}
    {intelligence}
    {operations}
    {snapshot?<><section className={surface+" p-4"} aria-label="Orchestratore">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">Orchestratore europeo</h2>
        <span className={"text-xs font-semibold "+(snapshot.periodic.state==="live"&&snapshot.periodic.global_enabled?"text-[#175640]":snapshot.periodic.state==="expired"||snapshot.periodic.state==="circuit_open"?"text-[#85501e]":"text-[#52655b]")}>{stateLabel[snapshot.periodic.state]}</span>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-3 border-t border-[#e6ece8] pt-3 sm:grid-cols-3 xl:grid-cols-6 text-xs">
        {[
          ["Scheduler",snapshot.cron?stateLabel[snapshot.cron.state]:"Non osservabile"],
          ["Cadenza minima",snapshot.periodic.interval_seconds/60+" min"],
          ["Cap / ciclo",number(snapshot.periodic.cycle_cap)],
          ["Routing residuo UTC",number(snapshot.periodic.global_route_remaining)],
          ["Piano teorico",number(snapshot.periodic.plan_total)],
          ["Turno a parità",name[snapshot.periodic.next_country]]
        ].map(([k,v])=><div key={k}><dt className={label}>{k}</dt><dd className="mt-1 font-semibold">{v}</dd></div>)}
      </dl>
      <p className="mt-3 text-xs leading-5 text-[#52655b]">Routing globale: {snapshot.periodic.global_enabled?"autorizzato":"non autorizzato"} · Ultimo ciclo: {time(snapshot.periodic.last_completed_at)} · Scadenza: {time(snapshot.periodic.expires_at)} · Errori consecutivi: {snapshot.periodic.consecutive_errors}/{snapshot.periodic.max_consecutive_errors}.</p>
      <p className="text-xs leading-5 text-[#52655b]">Cron ultimo avvio: {time(snapshot.cron?.last_run_at??null)} · Errori cron 24h: {number(snapshot.cron?.failures_24h??null)}. Un job pianificato non prova che il crawler esterno sia attivo.</p>
      <p className="mt-2 text-[11px] text-[#52655b]">Il piano usa le policy attuali; non è una promessa di esecuzione. Attivazione, quote e priorità restano nel percorso protetto di manutenzione.</p>
    </section>
    <section aria-label="Mercati" className="space-y-2">
      <h2 className="text-sm font-semibold">Mercati collegati all&apos;orchestratore</h2>
      <div className="grid gap-3 xl:grid-cols-2">{snapshot.markets.map(m=><MarketRow key={m.country} m={m}/>)}</div>
      <div className={surface+" flex flex-wrap items-center justify-between gap-3 p-3"}>
        <div><p className="text-sm font-semibold">Italia · {number(snapshot.network.it_published)} {snapshot.network.it_published===1?"azienda pubblicata":"aziende pubblicate"}</p><p className="text-xs text-[#52655b]">Pipeline indipendente, non allocata da E2/E3.</p></div>
        <Link href="/platform/company-discovery/scale15k" className="text-xs font-semibold text-[#175640] underline underline-offset-4">Apri monitor Italia</Link>
      </div>
      <p className="text-xs text-[#52655b]">Altri mercati: {number(snapshot.network.other_published)} {snapshot.network.other_published===1?"profilo pubblicato":"profili pubblicati"}. Nessun adattatore attivato da questa pagina.</p>
    </section>
    <section className="grid min-w-0 gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
      <div className={surface+" min-w-0 p-4"}>
        <h2 className="text-sm font-semibold">Consegne alle code nazionali</h2>
        <p className="mt-1 text-xs text-[#52655b]">Ultimi 7 giorni UTC · oggi parziale</p>
        <div className="mt-3 space-y-2">{snapshot.history.map(d=><div key={d.day} className="grid grid-cols-[52px_minmax(0,1fr)_60px] items-center gap-2 text-xs">
          <span className="tabular-nums">{d.day.slice(8)}/{d.day.slice(5,7)}</span>
          <div className="flex h-2 overflow-hidden rounded-full bg-[#edf1ee]" aria-hidden="true"><div className="bg-[#1e6849]" style={{width:d.de/max*100+"%"}}/><div className="bg-[#8daaa0]" style={{width:d.ro/max*100+"%"}}/></div>
          <span className="text-right tabular-nums" aria-label={"Germania "+d.de+", Romania "+d.ro}>{d.de} / {d.ro}</span>
        </div>)}</div><p className="mt-3 text-xs text-[#52655b]">Germania / Romania · ricevute effettive</p>
      </div>
      <div className={surface+" min-w-0 p-4"}>
        <h2 className="text-sm font-semibold">Ultimi cicli</h2><p className="mt-1 text-xs text-[#52655b]">{number(snapshot.runs_24h)} cicli registrati nelle ultime 24 ore</p>
        {snapshot.runs.length===0?<p className="mt-4 text-sm text-[#52655b]">Nessun ciclo ancora registrato.</p>:
          <div className="mt-3 divide-y divide-[#e6ece8]">{snapshot.runs.map((r,i)=><div key={r.started_at+"-"+i} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-2 text-xs">
            <div className="min-w-0"><p className="font-semibold">{time(r.started_at)} · {stateLabel[r.status]}</p><p className="mt-0.5 text-[#52655b]">Piano RO {r.allocated_ro} · DE {r.allocated_de} · {Math.round((Date.parse(r.completed_at)-Date.parse(r.started_at))/1000)} s</p></div>
            <span className="font-semibold tabular-nums">{number(r.delivered)} {r.delivered===1?"consegna":"consegne"}</span>
          </div>)}</div>}
      </div>
    </section></>:null}
  </main>;
}
