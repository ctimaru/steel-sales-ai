/** G1: pure evidence specialists. No provider, network, tools, persistence or execution.
 * All inputs are server-side decoded F1/F2/F3 projections, never raw web content.
 * Thresholds are triage heuristics, not authorization or AI confidence scores.
 */
import type { EuMonitor } from "./net-eu-engine1-monitor";
import type { OperationalIntelligence,NativeMetrics } from "./net-eu-engine1-intelligence";
import type { OperationsState } from "./net-eu-engine1-operations";

export const ADVISORY_VERSION="net-eu-specialists-v1" as const;
export const TRIAGE=Object.freeze({freshMs:5*60_000,skewMs:60_000,minQualitySamples:20,lowSupportPercent:50,highFailurePercent:30,lowQueueFraction:0.1,backlogPercent:90});
type Source="F1"|"F2"|"F3";
export type Agent="discovery"|"quality"|"capacity";
type Country="IT"|"RO"|"DE"|"EU";
type Priority="P0"|"P1"|"P2";
type Scalar=number|string|boolean;
type InputStatus="fresh"|"missing"|"stale"|"future"|"invalid";
export type Evidence={source:Source;observedAt:string;metric:string;label:string;value:Scalar};
export type Finding={id:string;agent:Agent;country:Country;priority:Priority;title:string;reason:string;recommendation:string;evidence:Evidence[];target:"intelligence"|"operations"|"monitor"|"italy";};
export type AgentReport={agent:Agent;status:"evaluated"|"partial"|"unavailable";findings:Finding[];omitted:number;limitations:string[]};
export type AdvisoryReport={version:typeof ADVISORY_VERSION;mode:"shadow_rules";evaluatedAt:string;sources:Record<Source,{status:InputStatus;observedAt:string|null}>;agents:AgentReport[];totalFindings:number};
export type AdvisoryInputs={monitor:EuMonitor|null;operations:OperationsState|null;intelligence:OperationalIntelligence|null};
const countryNames={RO:"Romania",DE:"Germania"};
const rank:Record<Priority,number>={P0:0,P1:1,P2:2};
const sourceInfo=(v:{observed_at:string}|null,now:number):AdvisoryReport["sources"][Source]=>{
 if(!v)return {status:"missing",observedAt:null};
 const t=Date.parse(v.observed_at);
 if(!Number.isFinite(t))return {status:"invalid",observedAt:null};
 return {status:t>now?"future":now-t>TRIAGE.freshMs?"stale":"fresh",observedAt:v.observed_at};
};
const ev=(source:Source,observedAt:string,metric:string,label:string,value:Scalar):Evidence=>({source,observedAt,metric,label,value});
const rate=(n:number,d:number)=>Math.round(n/d*1000)/10;
const finding=(agent:Agent,country:Country,id:string,priority:Priority,title:string,reason:string,recommendation:string,evidence:Evidence[],target:Finding["target"]):Finding=>({id,agent,country,priority,title,reason,recommendation,evidence,target});
const gates=(m:EuMonitor["markets"][number])=>m.activation_ready&&m.route_active&&m.handoff_active&&m.native_active;
const comparable=(m:EuMonitor,o:OperationsState)=>Math.abs(Date.parse(m.observed_at)-Date.parse(o.observed_at))<=TRIAGE.skewMs;
const policyDrift=(m:EuMonitor,o:OperationsState)=>m.periodic.cycle_cap!==o.cycle_cap||
  m.markets.some(x=>o.markets.find(y=>y.country===x.country)?.weight!==x.weight)||
  (m.periodic.state==="live"||m.periodic.state==="shadow")&&!o.periodic_enabled||
  m.periodic.state==="disabled"&&o.periodic_enabled;
function discovery(m:EuMonitor|null,o:OperationsState|null,i:OperationalIntelligence|null,clock:number):Finding[]{
 const out:Finding[]=[];
 const q=i?.italy.queue;
 if(q&&i&&q.policy_active&&q.expires_at&&Date.parse(q.expires_at)>clock){
  const remaining=Math.max(0,q.daily_cap-q.claimed_domains_today);
  const proof=[ev("F3",i.observed_at,"italy.queue.waiting","Domini in attesa",q.waiting),ev("F3",i.observed_at,"italy.queue.claimed","Domini in lavorazione",q.claimed),ev("F3",i.observed_at,"italy.queue.daily_cap","Limite giornaliero Roma",q.daily_cap),ev("F3",i.observed_at,"italy.queue.claimed_domains_today","Domini con ultima presa in carico oggi",q.claimed_domains_today)];
  if(remaining>0&&q.waiting===0&&q.claimed===0)out.push(finding("discovery","IT","it-queue-empty","P0","Italia · alimentazione esaurita","La coda è vuota, nessun dominio in lavorazione e il limite giornaliero non è esaurito.","Verificare il prossimo refill delle fonti già autorizzate e i suoi esiti. Non rilanciare scansioni duplicate.",proof,"italy"));
  else if(remaining>0&&q.waiting<Math.max(1,Math.ceil(remaining*TRIAGE.lowQueueFraction)))out.push(finding("discovery","IT","it-queue-low","P1","Italia · riserva ridotta","I domini in attesa sono inferiori al 10% della capacità indicativa residua. Le prese in carico sono conteggi per dominio, non tentativi.","Controllare la disponibilità delle fonti e la prossima raccolta, mantenendo le quote attuali.",proof,"italy"));
 }
 if(m&&o&&comparable(m,o)&&!policyDrift(m,o)&&o.periodic_enabled)for(const x of m.markets){
  // Do not suggest extra discovery when gate, global policy or downstream
  // capacity is unavailable. F1 ready is structural, not rights clearance.
  if(m.periodic.state!=="live"||m.cron?.state!=="scheduled"||!m.periodic.expires_at||Date.parse(m.periodic.expires_at)<=clock||!m.periodic.global_enabled||m.periodic.global_route_remaining===0||!gates(x)||!x.route_remaining||!x.handoff_remaining||!x.shared_intake_remaining||!x.crawl_remaining||x.backlog>=x.backlog_cap||x.inflight>=x.inflight_cap)continue;
  if(x.ready===0)out.push(finding("discovery",x.country,x.country.toLowerCase()+"-ready-empty","P1",countryNames[x.country]+" · nessun puntatore pronto","La coda strutturale è vuota mentre le quote e i gate risultano disponibili nello snapshot.","Verificare finestre e checkpoint della discovery autorizzata; non creare un nuovo job.",[
   ev("F1",m.observed_at,"markets."+x.country+".ready","Puntatori pronti",x.ready),
   ev("F1",m.observed_at,"markets."+x.country+".held","Puntatori trattenuti",x.held),
   ev("F1",m.observed_at,"markets."+x.country+".backlog","Arretrato nazionale",x.backlog),
   ev("F1",m.observed_at,"markets."+x.country+".backlog_cap","Limite arretrato",x.backlog_cap),
   ev("F1",m.observed_at,"markets."+x.country+".crawl_remaining","Verifiche residue UTC",x.crawl_remaining),
   ev("F1",m.observed_at,"periodic.global_enabled","Routing autorizzato",m.periodic.global_enabled),ev("F2",o.observed_at,"periodic_enabled","Policy periodica abilitata",o.periodic_enabled),ev("F1",m.observed_at,"cron.state","Registrazione cron",m.cron.state)],"monitor"));
 }
 return out;
}
function quality(i:OperationalIntelligence|null):Finding[]{
 if(!i)return [];
 const out:Finding[]=[];
 const v=i.italy.reviews;
 if(v&&v.reviews_24h>=TRIAGE.minQualitySamples&&v.supported_24h/v.reviews_24h*100<TRIAGE.lowSupportPercent)
  out.push(finding("quality","IT","it-low-identity-support","P1","Italia · identità da approfondire","La quota di revisioni con identità supportata è sotto il 50%, su almeno 20 record. Non è un tasso di pubblicazione.","Esaminare un campione delle motivazioni AUTO2 e la qualità delle fonti. Conservare tutti i controlli di identità e diritti.",[
   ev("F3",i.observed_at,"italy.reviews.reviews_24h","Revisioni 24h",v.reviews_24h),ev("F3",i.observed_at,"italy.reviews.supported_24h","Identità supportata",v.supported_24h),ev("F3",i.observed_at,"derived.italy.identity_support_percent","Quota esiti supportati (%)",rate(v.supported_24h,v.reviews_24h))],"intelligence"));
 if(v&&v.blocked_24h>0)out.push(finding("quality","IT","it-blocked-reviews","P2","Italia · esiti bloccati","AUTO2 ha registrato esiti bloccati nelle ultime 24 ore.","Conservare il blocco e consultare le motivazioni nel percorso autorizzato; non trasformare i record in pubblicazioni.",[
  ev("F3",i.observed_at,"italy.reviews.blocked_24h","Revisioni bloccate 24h",v.blocked_24h),ev("F3",i.observed_at,"italy.reviews.reviews_24h","Revisioni 24h",v.reviews_24h)],"intelligence"));
 const native=(c:"RO"|"DE",n:NativeMetrics|null)=>{
  if(!n||n.finished_24h<TRIAGE.minQualitySamples)return;
  const path=c==="RO"?"romania.native":"germany.native";
  const evidence=[ev("F3",i.observed_at,path+".finished_24h","Esiti registrati 24h",n.finished_24h),ev("F3",i.observed_at,path+".supported_24h","Evidenze supportate",n.supported_24h),ev("F3",i.observed_at,path+".failures_24h","Fonti irraggiungibili / lease scadute",n.failures_24h)];
  if(n.failures_24h/n.finished_24h*100>=TRIAGE.highFailurePercent)
   out.push(finding("quality",c,c.toLowerCase()+"-native-failures","P1",countryNames[c]+" · esiti tecnici negativi","Almeno il 30% degli esiti registrati riguarda fonti irraggiungibili o lease scadute, su almeno 20 esiti.","Verificare le cause nei log autorizzati e i backoff prima di nuovi tentativi.",[...evidence,ev("F3",i.observed_at,"derived."+path+".failure_percent","Quota errori tecnici (%)",rate(n.failures_24h,n.finished_24h))],"intelligence"));
  else if(n.supported_24h/n.finished_24h*100<TRIAGE.lowSupportPercent)
   out.push(finding("quality",c,c.toLowerCase()+"-native-low-support","P1",countryNames[c]+" · rendimento verifiche ridotto","Meno del 50% degli esiti supporta l'evidenza, su almeno 20 esiti. Identità e diritti restano distinti.","Rivedere la qualità dei campioni nazionali e delle fonti, senza allentare i gate.",[...evidence,ev("F3",i.observed_at,"derived."+path+".support_percent","Quota evidenze supportate (%)",rate(n.supported_24h,n.finished_24h))],"intelligence"));
 };
 native("RO",i.romania.native);native("DE",i.germany.native);
 return out;
}
function capacity(m:EuMonitor|null,o:OperationsState|null,i:OperationalIntelligence|null,clock:number):Finding[]{
 const out:Finding[]=[];
 if(m){
  const p=m.periodic;
  if(p.state==="circuit_open"||m.cron?.state==="configuration_conflict")
   out.push(finding("capacity","EU","eu-safety-gate","P0","Europa · protezione operativa","Circuit breaker aperto o configurazione cron in conflitto.","Mantenere la protezione; consultare i registri e risolvere la causa tramite manutenzione protetta. Non riattivare automaticamente.",[
    ev("F1",m.observed_at,"periodic.state","Stato periodico",p.state),ev("F1",m.observed_at,"periodic.consecutive_errors","Errori consecutivi",p.consecutive_errors),ev("F1",m.observed_at,"cron.state","Stato cron",m.cron?.state??"non disponibile")],"monitor"));
  else if(p.state==="expired"||(p.expires_at!==null&&Date.parse(p.expires_at)<=clock&&(p.state==="live"||p.state==="shadow")))out.push(finding("capacity","EU","eu-policy-expired","P1","Europa · autorizzazione scaduta","L'orchestratore riporta una policy scaduta.","Verificare la scadenza con il proprietario nel percorso di manutenzione. Nessuna estensione automatica.",[
   ev("F1",m.observed_at,"periodic.state","Stato periodico",p.state),ev("F1",m.observed_at,"periodic.expires_at","Scadenza",p.expires_at??"non disponibile")],"monitor"));
  if(p.state==="live"&&m.cron?.state==="scheduled"&&p.expires_at&&Date.parse(p.expires_at)>clock&&p.global_enabled)for(const x of m.markets){
   if(!gates(x))out.push(finding("capacity",x.country,x.country.toLowerCase()+"-gate-closed","P1",countryNames[x.country]+" · gate non pronti","Almeno una delle autorizzazioni nazionali richieste non è attiva.","Completare l'accettazione prevista; nessuna consegna prima dei gate.",[
    ev("F1",m.observed_at,"markets."+x.country+".activation_ready","Canary attestato",x.activation_ready),ev("F1",m.observed_at,"markets."+x.country+".route_active","Routing attivo",x.route_active),ev("F1",m.observed_at,"markets."+x.country+".handoff_active","Trasferimento attivo",x.handoff_active),ev("F1",m.observed_at,"markets."+x.country+".native_active","Policy nazionale attiva",x.native_active)],"monitor"));
   else if(x.backlog_cap>0&&x.backlog/x.backlog_cap*100>=TRIAGE.backlogPercent)
    out.push(finding("capacity",x.country,x.country.toLowerCase()+"-backlog-pressure","P1",countryNames[x.country]+" · arretrato vicino al limite","L'arretrato ha raggiunto almeno il 90% del limite configurato.","Controllare il drenaggio nazionale prima di alimentare la coda. Non aumentare il limite.",[
     ev("F1",m.observed_at,"markets."+x.country+".backlog","Arretrato nazionale",x.backlog),ev("F1",m.observed_at,"markets."+x.country+".backlog_cap","Limite arretrato",x.backlog_cap)],"monitor"));
   else if(x.ready>0&&(p.global_route_remaining===0||x.route_remaining===0||x.handoff_remaining===0||x.shared_intake_remaining===0||x.crawl_remaining===0))
    out.push(finding("capacity",x.country,x.country.toLowerCase()+"-quota-bound","P2",countryNames[x.country]+" · quota vincolante","Sono presenti puntatori strutturalmente pronti, ma almeno una quota residua è zero.","Rispettare la finestra UTC e verificare la quota vincolante; non aumentare i massimali.",[
     ev("F1",m.observed_at,"markets."+x.country+".ready","Puntatori pronti",x.ready),ev("F1",m.observed_at,"periodic.global_route_remaining","Routing globale residuo",p.global_route_remaining),ev("F1",m.observed_at,"markets."+x.country+".route_remaining","Routing residuo",x.route_remaining),ev("F1",m.observed_at,"markets."+x.country+".handoff_remaining","Trasferimenti residui",x.handoff_remaining),ev("F1",m.observed_at,"markets."+x.country+".shared_intake_remaining","Ingressi residui",x.shared_intake_remaining),ev("F1",m.observed_at,"markets."+x.country+".crawl_remaining","Verifiche residue",x.crawl_remaining)],"monitor"));
  }
 }
 if(m&&o&&comparable(m,o)&&policyDrift(m,o))
  out.push(finding("capacity","EU","eu-config-drift","P1","Europa · snapshot di policy discordanti","Le letture F1 e F2, ravvicinate ma non atomiche, riportano configurazioni diverse.","Aggiornare i dati prima di qualsiasi decisione sulla capacità. Non interpretare la differenza come modifica autorizzata.",[
   ev("F1",m.observed_at,"periodic.cycle_cap","Limite F1",m.periodic.cycle_cap),ev("F2",o.observed_at,"cycle_cap","Limite F2",o.cycle_cap),ev("F1",m.observed_at,"periodic.state","Stato F1",m.periodic.state),ev("F2",o.observed_at,"periodic_enabled","Policy F2 abilitata",o.periodic_enabled),
   ...m.markets.flatMap(x=>[ev("F1",m.observed_at,"markets."+x.country+".weight","Peso F1 "+x.country,x.weight),ev("F2",o.observed_at,"markets."+x.country+".weight","Peso F2 "+x.country,o.markets.find(y=>y.country===x.country)?.weight??"non disponibile")])],"operations"));
 if(i?.italy.publications?.auto3_policy_active&&i.italy.publications.auto3_expires_at&&Date.parse(i.italy.publications.auto3_expires_at)>clock){
  const p=i.italy.publications;
  if(p.auto3_daily_cap>0&&p.auto3_today_receipts>=p.auto3_daily_cap)out.push(finding("capacity","IT","it-auto3-cap","P2","Italia · quota AUTO3 raggiunta","Il registro delle ricevute del giorno Roma ha raggiunto il limite autorizzato.","Attendere il normale rinnovo della finestra giornaliera; nessun aumento automatico.",[
   ev("F3",i.observed_at,"italy.publications.auto3_today_receipts","Ricevute AUTO3 oggi",p.auto3_today_receipts),ev("F3",i.observed_at,"italy.publications.auto3_daily_cap","Cap AUTO3 giornaliero",p.auto3_daily_cap)],"italy"));
 }
 return out;
}
export function evaluateSpecialists(input:AdvisoryInputs,now:Date):AdvisoryReport{
 const clock=now.getTime();
 if(!Number.isFinite(clock))throw new Error("Invalid evaluation clock");
 const sources={F1:sourceInfo(input.monitor,clock),F2:sourceInfo(input.operations,clock),F3:sourceInfo(input.intelligence,clock)};
 const m=sources.F1.status==="fresh"?input.monitor:null;
 const o=sources.F2.status==="fresh"?input.operations:null;
 const i=sources.F3.status==="fresh"?input.intelligence:null;
 const reports:AgentReport[]=[];
 function report(agent:Agent,items:Finding[],available:boolean,limitations:string[]){
  const sorted=[...items].sort((a,b)=>rank[a.priority]-rank[b.priority]||a.id.localeCompare(b.id,"en"));
  reports.push({agent,status:!available?"unavailable":limitations.length?"partial":"evaluated",findings:sorted.slice(0,3),omitted:Math.max(0,sorted.length-3),limitations});
 }
 const dlimits:string[]=[];
 if(!m)dlimits.push("F1 non disponibile o non recente.");
 if(!i?.italy.queue)dlimits.push("Registro SEED1 non disponibile o non recente.");
 else if(!i.italy.queue.policy_active||!i.italy.queue.expires_at||Date.parse(i.italy.queue.expires_at)<=clock)dlimits.push("Policy SEED1 non attiva o scaduta; nessuna proposta di refill.");
 if(m&&(m.periodic.state!=="live"||m.cron?.state!=="scheduled"||!m.periodic.expires_at||Date.parse(m.periodic.expires_at)<=clock||!m.periodic.global_enabled))dlimits.push("Routing europeo non operativo nello snapshot; nessuna proposta di alimentazione EU.");
 if(!o||m&&(!comparable(m,o)||policyDrift(m,o)))dlimits.push("Policy F2 non verificabile o discordante; nessuna proposta di alimentazione EU.");
 report("discovery",discovery(m,o,i,clock),!!(m||i?.italy.queue),dlimits);
 const qlimits:string[]=[];
 for(const [label,n] of [["AUTO2 Italia",i?.italy.reviews?.reviews_24h],["Romania",i?.romania.native?.finished_24h],["Germania",i?.germany.native?.finished_24h]] as const){
  if(n===undefined)qlimits.push(label+": registro non disponibile.");
  else if(n<TRIAGE.minQualitySamples)qlimits.push(label+": campione sotto 20; nessuna conclusione sul rendimento.");
 }
 report("quality",quality(i),!!(i?.italy.reviews||i?.romania.native||i?.germany.native),qlimits);
 const climits:string[]=[];
 if(!m)climits.push("F1 non disponibile o non recente.");
 if(!o)climits.push("F2 non disponibile o non recente.");
 if(m&&o&&Math.abs(Date.parse(m.observed_at)-Date.parse(o.observed_at))>TRIAGE.skewMs)climits.push("F1/F2 distanti oltre 60 secondi: confronto sospeso.");
 if(!i?.italy.publications)climits.push("Quote AUTO3 non disponibili.");
 climits.push("Costi attribuibili e salute provider non disponibili; nessuna ottimizzazione economica.");
 report("capacity",capacity(m,o,i,clock),!!(m||i?.italy.publications),climits);
 return {version:ADVISORY_VERSION,mode:"shadow_rules",evaluatedAt:now.toISOString(),sources,agents:reports,totalFindings:reports.reduce((a,r)=>a+r.findings.length+r.omitted,0)};
}
