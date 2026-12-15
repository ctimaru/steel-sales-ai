"use client";

import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import type { BuyerDistintaDraftLine } from "@/lib/buyer-distinta";
import { EUROPE_NETWORK_COUNTRIES } from "@/lib/network-eu-countries";
import { projectCoverageDraft, type CoverageDraftInput, type CoverageLocale } from "@/lib/super-ai1-chat-coverage-input";
import type { IntegratedCoverageResult } from "@/lib/super-ai1-integrated-coverage";
import type { ChatCoverageReply, ExploratoryChatReply } from "@/lib/super-ai1-chat-coverage-server";
import type { ExploratorySearchResult } from "@/lib/super-ai1-knowledge-retrieval";
import {producerSearchConversation,commercialContactRank,exploratoryTechnicalRank,documentedTechnicalRank,type ProducerConversationReply} from "@/lib/super-ai1-producer-search-conversation";
import {excludedProducerIds,type ObservedProducer,type CompanyContactHints,type ProducerDecisionList} from "@/lib/super-ai1-campaign-document";
import type {CampaignSearchHint} from "@/lib/super-ai1-campaign-search-checkpoint";

type Result = NonNullable<IntegratedCoverageResult["reasoning"]>;
type Coverage = Result["supplierCoverage"][number];
const copy = {
  it: {
    title:"Intelligenza industriale", subtitle:"Analizza la distinta e confronta le evidenze dei produttori nel Network.",
    country:"Paese dei produttori", choose:"Seleziona un Paese", analyze:"Analizza distinta", busy:"Sto verificando le evidenze…",
    rows:"articoli", noRows:"Aggiungi e verifica gli articoli nella distinta.", limit:"Il pilot analizza da 1 a 12 articoli. Nessuna riga viene esclusa in automatico.",
    disclaimer:"Ricerca indicativa, non conferma di disponibilità. Lunghezze commerciali, finiture, certificazioni e condizioni vanno verificate con il fornitore.",
    stale:"Distinta o territorio modificati. Esegui una nuova analisi.", clear:"Cancella analisi", review:"Verifica le righe", invalid:"Usa una misura esplicita, norma EN 10219/10210, grado completo e quantità valida. Specifica il diametro per i tondi.",
    disabled:"Assistente industriale non attivo.", locked:"Accesso non disponibile per questo profilo o territorio. Verifica l'accesso Produttori PRO.",
    unavailable:"Non riesco a verificare le evidenze in questo momento. Riprova.", cooldown:"Una ricerca è già in corso o è appena terminata. Riprova tra qualche secondo.",
    result:"Evidenze industriali", observed:"Produttori osservati", candidate:"Con indizi su tutte le righe", exact:"Copertura esatta documentata",
    bounds:"Solo le prime pagine autorizzate per misura, massimo quattro ricerche distinte. Altri produttori possono esistere.",
    atomic:"Le osservazioni separate e i link ai cataloghi non dimostrano una combinazione completa di norma, grado e misura.",
    noMatches:"Nessun produttore osservato nelle pagine disponibili; non significa che il mercato sia privo di fornitori.",
    searchState:"Stato ricerca per articolo", ready:"Pagina consultata", notSearched:"Non cercato: limite missione", notApplicable:"Da completare", notAvailable:"Lettura non disponibile",
    allExact:"Tutte le righe documentate", allRange:"Tutte le righe esatte o in gamma", allAtomic:"Indizi su tutte le righe", partial:"Indizi parziali", none:"Nessuna evidenza pertinente", conflict:"Evidenze in conflitto",
    lineExact:"Esatta documentata", lineRange:"Gamma compatibile", lineCandidate:"Candidato da verificare", undocumented:"Non documentato", notObserved:"Non osservato", source:"Fonte", links:"Cataloghi ufficiali · solo link", linkNotice:"Non verificano la misura né lo stock.", more:"Mostra altri produttori", fewer:"Mostra meno", next:"Dopo la verifica usa «Scegli i fornitori» nella distinta. L’analisi non seleziona destinatari e non invia RFQ.",
    unnamed:"Nome non coerente", of:"di", evidence:"Evidenze", theoretical:"I pesi della distinta restano invariati."
  },
  en: {
    title:"Industrial intelligence", subtitle:"Analyse the bill of materials and compare producer evidence in the Network.",
    country:"Producer country", choose:"Select a country", analyze:"Analyse bill of materials", busy:"Checking industrial evidence…",
    rows:"items", noRows:"Add and review your items in the bill of materials.", limit:"The pilot analyses 1–12 items. No rows are silently excluded.",
    disclaimer:"Indicative search, not confirmation of availability. Commercial lengths, finishes, certificates and terms must be checked with the supplier.",
    stale:"The bill or territory has changed. Run a new analysis.", clear:"Clear analysis", review:"Review rows", invalid:"Use an explicit size, EN 10219/10210, full grade and valid quantity. Specify diameter for round tubes.",
    disabled:"Industrial assistant is not enabled.", locked:"Access is unavailable for this profile or territory. Check Producer PRO access.",
    unavailable:"Industrial evidence could not be verified now. Try again.", cooldown:"A search is running or has just finished. Try again shortly.",
    result:"Industrial evidence", observed:"Observed producers", candidate:"Evidence clues on all lines", exact:"Exact documented coverage",
    bounds:"Only the first authorised page per size, at most four distinct searches. Other producers may exist.",
    atomic:"Separate observations and catalogue links do not establish a complete standard, grade and size combination.",
    noMatches:"No producers observed in the available pages; this does not mean there are no suppliers.",
    searchState:"Search status by item", ready:"Page consulted", notSearched:"Not searched: mission limit", notApplicable:"Needs review", notAvailable:"Read unavailable",
    allExact:"All lines documented", allRange:"All lines exact or range compatible", allAtomic:"Evidence clues on all lines", partial:"Partial evidence", none:"No relevant evidence", conflict:"Conflicting evidence",
    lineExact:"Exact documented", lineRange:"Compatible range", lineCandidate:"Candidate to verify", undocumented:"Not documented", notObserved:"Not observed", source:"Source", links:"Official catalogues · links only", linkNotice:"Not confirmation of size or stock.", more:"Show more producers", fewer:"Show fewer", next:"After review use “Choose suppliers” in the bill. This analysis does not select recipients or send RFQs.",
    unnamed:"Inconsistent name", of:"of", evidence:"Evidence", theoretical:"Bill weights remain unchanged."
  }
} as const;

export type IndustrialSearchOutcome = {status:"ready";reply:string;offerBroaderSearch:boolean;recommendation?:ProducerDecisionList} | "stale" | "unavailable" | "busy" | Extract<ChatCoverageReply,{ok:false}>["reason"];
export type IndustrialCoverageHandle = {
  country: () => string;
  search: (country: string,broaden?:boolean) => Promise<IndustrialSearchOutcome>;
  searchAlternatives: (country:string,broaden:boolean,previous:{companyId?:string;name:string}|null)=>Promise<IndustrialSearchOutcome>;
  revealSources: () => boolean;
  observedCompanies: () => readonly ObservedProducer[];
  alternativeReply: (excludeCompanyIds:readonly string[]) => Extract<IndustrialSearchOutcome,{status:"ready"}>|null;
  decisionVersion: () => number|null;
  showReviewedCoverage: (country:string,result:IntegratedCoverageResult)=>boolean;
};

function readyOutcome(answer:ProducerConversationReply,version:number):Extract<IndustrialSearchOutcome,{status:"ready"}>{
  return {status:"ready",reply:answer.reply,offerBroaderSearch:answer.offerBroaderSearch,
    ...(answer.recommendedCompanies?.length?{recommendation:{version,companies:answer.recommendedCompanies}}:{})};
}

export function IndustrialCoveragePanel({lines,locale,ready,analyze,ref,onReveal,campaign=false,analyzeCandidates,commercialCompanyIds,companyHints,onCheckContact,onSearchAccepted}: {
  lines: readonly BuyerDistintaDraftLine[]; locale: CoverageLocale; ready: boolean;
  analyze: (input: CoverageDraftInput) => Promise<ChatCoverageReply>;
  ref?: Ref<IndustrialCoverageHandle>;
  /** Local presentation callback only; it never grants access or starts a search. */
  onReveal?: () => void;
  campaign?: boolean;
  analyzeCandidates?: (input:CoverageDraftInput,mode?:"broader")=>Promise<ExploratoryChatReply>;
  commercialCompanyIds?: readonly string[];
  companyHints?:CompanyContactHints|null;
  onCheckContact?: (company:{companyId:string;name:string})=>void;
  onSearchAccepted?: (hint:CampaignSearchHint)=>void;
}) {
  const t=copy[locale];
  const [country,setCountry]=useState("");
  const [pending,setPending]=useState(false);
  const [response,setResponse]=useState<{key:string;reply?:ChatCoverageReply;candidate?:ExploratorySearchResult}|null>(null);
  const [changed,setChanged]=useState(false);
  const [expanded,setExpanded]=useState(false);
  const inFlight=useRef(false);
  const requestId=useRef(0);
  const hasSearched=useRef(false);
  const headingRef=useRef<HTMLHeadingElement>(null);
  // Only transient UI state; no result/sessionStorage/localStorage persistence.
  // Any row edit (also non-matching fields) or territory change clears evidence.
  const key=JSON.stringify([country,locale,lines]);
  const lastKey=useRef(key);
  useEffect(()=>{
    if(lastKey.current===key)return;
    lastKey.current=key;
    const hadRequest=hasSearched.current;
    if(hadRequest)requestId.current++;
    setResponse(null);setExpanded(false);setChanged(hadRequest);
  },[key]);
  useEffect(()=>{
    if(!response)return;
    const timeout=setTimeout(()=>{setResponse(null);setChanged(true);},120000);
    return ()=>clearTimeout(timeout);
  },[response]);
  useEffect(()=>()=>{requestId.current++;},[]);
  const reply=response?.key===key?response.reply:null;
  const candidate=response?.key===key?response.candidate:null;
  const exploratory=Boolean(analyzeCandidates&&lines.some(l=>/^S(?:235|275|355|420|460)$/i.test(l.grade.trim())));
  const it=locale==="it";
  const result=reply?.ok?reply.result:null;
  const reasoning=result?.reasoning??null;
  const observed=reasoning?.supplierCoverage.length??0;
  const assessments=result?.assessments??[];
  const commercial=campaign?companyHints??null:undefined;
  const commercialRef=useRef(commercial);commercialRef.current=commercial;
  const suppliers=(reasoning?.supplierCoverage??[]).map(company=>({company,assessment:assessments.find(a=>a.companyId===company.companyId)}))
    .sort((a,b)=>(a.assessment?.status==="conflicting"?1:0)-(b.assessment?.status==="conflicting"?1:0)||
      (campaign?(b.assessment?documentedTechnicalRank[b.assessment.status]:0)-(a.assessment?documentedTechnicalRank[a.assessment.status]:0):0)||
      (b.assessment?.supportedOriginalLines??0)-(a.assessment?.supportedOriginalLines??0)||
      (campaign&&a.assessment&&b.assessment&&documentedTechnicalRank[a.assessment.status]>0&&documentedTechnicalRank[b.assessment.status]>0?commercialContactRank(b.company.companyId,commercial)-commercialContactRank(a.company.companyId,commercial):0)||a.company.companyId.localeCompare(b.company.companyId));

  async function submit(requestedCountry=country,broaden=false,alternatives?:{previous:{companyId?:string;name:string}|null}):Promise<IndustrialSearchOutcome>{
    if(inFlight.current)return "busy";
    if(broaden&&(!campaign||!analyzeCandidates||requestedCountry!=="IT"))return "invalid_input";
    if(!ready||!EUROPE_NETWORK_COUNTRIES.some(c=>c.code===requestedCountry)||lines.length<1||lines.length>12)return "invalid_input";
    onReveal?.();
    const current=++requestId.current;
    const requestedKey=JSON.stringify([requestedCountry,locale,lines]);
    // The explicit chat search and manual button share the same one-shot
    // action. A country change initiated by this request belongs to it.
    lastKey.current=requestedKey;
    setCountry(requestedCountry);
    hasSearched.current=true;inFlight.current=true;setPending(true);setChanged(false);setResponse(null);setExpanded(false);
    try{
      if(analyzeCandidates&&(exploratory||broaden)){
        const answer=broaden?await analyzeCandidates(projectCoverageDraft(lines,requestedCountry,locale),"broader"):await analyzeCandidates(projectCoverageDraft(lines,requestedCountry,locale));
        if(current!==requestId.current)return "stale";
        if(!answer.ok){setResponse({key:requestedKey,reply:answer});return answer.reason;}
        setResponse({key:requestedKey,candidate:answer.result});
        if(alternatives){
          const observed=answer.result.lines.flatMap(line=>line.producers.map(p=>({companyId:p.companyId,name:p.name})));
          const previousId=alternatives.previous?.companyId;
          if(campaign)onSearchAccepted?.({country:requestedCountry,mode:broaden?"broader":"standard",...(previousId&&observed.some(p=>p.companyId===previousId)?{lastCheckedProducerId:previousId}:{})});
          return readyOutcome(producerSearchConversation({kind:"exploratory",result:answer.result},requestedCountry,locale,false,{excludeCompanyIds:excludedProducerIds(alternatives.previous,observed),fresh:true},commercialRef.current),current);
        }
        if(campaign)onSearchAccepted?.({country:requestedCountry,mode:broaden?"broader":"standard"});
        return readyOutcome(producerSearchConversation({kind:"exploratory",result:answer.result},requestedCountry,locale,campaign&&Boolean(analyzeCandidates)&&lines.length<=4,undefined,commercialRef.current),current);
      }
      const answer=await analyze(projectCoverageDraft(lines,requestedCountry,locale));
      if(current!==requestId.current)return "stale";
      setResponse({key:requestedKey,reply:answer});
      if(!answer.ok)return answer.reason;
      if(!answer.result.lookups.some(l=>l.status==="ready"))return "unavailable";
      if(alternatives){
        const observed=(answer.result.reasoning?.supplierCoverage??[]).flatMap(p=>p.name?[{companyId:p.companyId,name:p.name}]:[]);
        const previousId=alternatives.previous?.companyId;
        if(campaign)onSearchAccepted?.({country:requestedCountry,mode:"standard",...(previousId&&observed.some(p=>p.companyId===previousId)?{lastCheckedProducerId:previousId}:{})});
        return readyOutcome(producerSearchConversation({kind:"documented",result:answer.result},requestedCountry,locale,false,{excludeCompanyIds:excludedProducerIds(alternatives.previous,observed),fresh:true},commercialRef.current),current);
      }
      if(campaign)onSearchAccepted?.({country:requestedCountry,mode:"standard"});
      return readyOutcome(producerSearchConversation({kind:"documented",result:answer.result},requestedCountry,locale,campaign&&Boolean(analyzeCandidates)&&lines.length<=4,undefined,commercialRef.current),current);
    }catch{
      if(current!==requestId.current)return "stale";
      setResponse({key:requestedKey,reply:{ok:false,reason:"unavailable",rows:[]}});
      return "unavailable";
    }finally{inFlight.current=false;setPending(false);}
  }
  useImperativeHandle(ref,()=>({
    country:()=>country,
    search:submit,
    searchAlternatives:(requestedCountry,broaden,previous)=>campaign?submit(requestedCountry,broaden,{previous}):Promise.resolve("invalid_input" as const),
    observedCompanies:()=>{
      if(!ready||inFlight.current||response?.key!==key)return [];
      if(candidate)return candidate.lines.flatMap(line=>line.producers.map(p=>({companyId:p.companyId,name:p.name})));
      return (reasoning?.supplierCoverage??[]).flatMap(p=>p.name?[{companyId:p.companyId,name:p.name}]:[]);
    },
    alternativeReply:(excludeCompanyIds)=>{
      if(!ready||inFlight.current||response?.key!==key)return null;
      if(candidate)return readyOutcome(producerSearchConversation({kind:"exploratory",result:candidate},country,locale,false,{excludeCompanyIds},commercialRef.current),requestId.current);
      if(result&&result.lookups.some(l=>l.status==="ready"))return readyOutcome(producerSearchConversation({kind:"documented",result},country,locale,false,{excludeCompanyIds},commercialRef.current),requestId.current);
      return null;
    },
    decisionVersion:()=>ready&&!inFlight.current&&response?.key===key&&
      (candidate||result?.lookups.some(l=>l.status==="ready"))?requestId.current:null,
    showReviewedCoverage:(requestedCountry,value)=>{
      if(!ready||inFlight.current||requestedCountry!==country||value.status!=="ready_for_review"||!value.reasoning||
        value.reasoning.items.length!==lines.length||!value.reasoning.items.every((item,i)=>item.id===lines[i].id)||
        value.lookups.some(l=>l.country!==country))return false;
      requestId.current++;lastKey.current=key;hasSearched.current=true;
      onReveal?.();setResponse({key,reply:{ok:true,result:value}});setExpanded(false);setChanged(false);return true;
    },
    revealSources:()=>{
      const hasCandidateSources=candidate?.lines.some(l=>l.producers.some(p=>p.observations.length||p.catalogs.length||p.otherCatalogs.length));
      if(!hasCandidateSources&&(!result||!reasoning||!observed||!(reasoning.items.some(i=>Boolean(i.original.evidence?.sources.length))||result.lookups.some(l=>l.status==="ready"&&l.catalogs.length>0))))return false;
      setExpanded(true);
      if(onReveal){onReveal();window.requestAnimationFrame(()=>headingRef.current?.focus());}else headingRef.current?.focus();
      return true;
    },
  }));
  function lineStatus(c:Coverage,id:string){
    if(c.conflictingLineIds.includes(id))return t.conflict;
    if(c.exactLineIds.includes(id))return t.lineExact;
    if(c.rangeLineIds.includes(id))return t.lineRange;
    if(c.candidateLineIds.includes(id))return t.lineCandidate;
    if(c.undocumentedLineIds.includes(id))return t.undocumented;
    const v=reasoning?.items.find(i=>i.id===id)?.original.evidenceState;
    return v==="not_searched_budget"?t.notSearched:v==="unavailable"?t.notAvailable:v==="not_applicable"?t.notApplicable:t.notObserved;
  }
  const statusText=(s:string|undefined)=>s==="all_lines_exact_documented"?t.allExact:s==="all_lines_exact_or_range"?t.allRange:
    s==="all_lines_candidate_evidence"?t.allAtomic:s==="partial_evidence"?t.partial:s==="conflicting"?t.conflict:t.none;
  const exploratoryLimit=it?"La ricerca esplorativa valuta fino a quattro articoli. Nessuna riga viene esclusa.":"Exploratory search reviews up to four items. No row is omitted.";
  const exploratoryInvalid=it?"Indica misura esplicita, norma EN 10219/10210 e almeno una classe di resistenza S235–S460 senza variante.":"Enter explicit dimensions, EN 10219/10210 and at least one strength class S235–S460 without a subgrade.";
  const failureText=reply&&!reply.ok?(reply.reason==="disabled"?t.disabled:reply.reason==="locked"?t.locked:
    reply.reason==="busy"?t.cooldown:reply.reason==="line_limit"?(exploratory?exploratoryLimit:t.limit):reply.reason==="review_lines"?t.review+": "+reply.rows.join(", ")+". "+(exploratory?exploratoryInvalid:t.invalid):
    reply.reason==="invalid_input"?(exploratory?exploratoryInvalid:t.invalid):t.unavailable):null;
  const contactText=(companyId:string)=>commercialContactRank(companyId,commercial)===2
    ?(it?"Contatto già presente tra i tuoi contatti · verifica prima di aggiungere.":"Contact in your existing contacts · verify before adding.")
    :commercialCompanyIds?.includes(companyId)
    ?(it?"Recapito presente nei risultati del selettore · verifica prima di aggiungere.":"Contact in loaded picker results · verify before adding.")
    :(it?"Recapito da verificare nel selettore RFQ.":"Contact to check in RFQ picker.");
  const orderProducers=(rows:ExploratorySearchResult["lines"][number]["producers"])=>campaign?[...rows].sort((a,b)=>
    exploratoryTechnicalRank[b.level]-exploratoryTechnicalRank[a.level]||
    (exploratoryTechnicalRank[a.level]>0&&exploratoryTechnicalRank[b.level]>0?commercialContactRank(b.companyId,commercial)-commercialContactRank(a.companyId,commercial):0)):rows;
  const levelText=(level:string)=>level==="dimension_observed"?(it?"Dimensione osservata separatamente":"Independently observed dimension"):
    level==="range_axes_observed"?(it?"Dimensioni e spessore nelle gamme dichiarate":"Dimensions and thickness within reported ranges"):
    level==="range_outer_observed"?(it?"Dimensioni esterne nella gamma · spessore da verificare":"Outer dimensions within reported range · verify wall thickness"):
    level==="outside_observed_range"?(it?"Fuori dalle gamme osservate · verifica altre gamme":"Outside observed ranges · check other ranges"):
    level==="technical_clues"?(it?"Indizi tecnici · candidato da verificare":"Technical clues · candidate to verify"):(it?"Presente in directory · evidenza non sufficiente":"Directory entry · insufficient evidence");
  const dimensionText=(status:string)=>status==="within_outer_and_wall_ranges"?(it?"Assi nelle gamme riportate, combinazione non confermata":"Axes within reported ranges, combination unconfirmed"):
    status==="within_outer_range_only"?(it?"Dimensioni esterne in gamma, spessore non documentato qui":"Outer dimensions within range, thickness not documented here"):
    status==="outside_reported_range"?(it?"Fuori da questa gamma documentata":"Outside this reported range"):
    (it?"Misura osservata separatamente":"Independently observed dimension");
  function contactAction(company:{companyId:string;name:string}){
    return campaign&&onCheckContact?<button type="button" className="ui-action ui-action-secondary mt-2 min-h-11 rounded-lg px-3 text-xs font-semibold" onClick={()=>onCheckContact(company)}>{it?"Verifica contatto nel selettore RFQ":"Check contact in RFQ picker"}</button>:null;
  }
  const kindText=(kind:string)=>({technical_standard:it?"Norma osservata":"Observed standard",steel_grade:it?"Grado osservato":"Observed grade",section_shape:it?"Sezione osservata":"Observed section",dimension_range:it?"Misura osservata":"Observed dimensions"} as Record<string,string>)[kind]??(it?"Osservazione":"Observation");
  const fmtCountry=(c:{code:string;name:string})=>locale==="it"?c.name:(new Intl.DisplayNames(["en"],{type:"region"}).of(c.code)??c.code);
  return (
    <section aria-labelledby="industrial-coverage-title" data-testid="industrial-coverage-panel"
      className="min-w-0 overflow-hidden rounded-2xl border border-[#bfd0c5] bg-white">
      <header className="border-b border-[#d3e0d7] bg-[#f2f8f4] px-4 py-4">
        <p className="text-[11px] font-semibold tracking-wider text-[#315c49]">SUPER-AI1 · PILOT</p>
        <h2 id="industrial-coverage-title" ref={headingRef} tabIndex={-1} className="mt-1 text-base font-bold tracking-tight text-[#0f2e23]">{t.title}</h2>
        <p className="mt-1 text-sm leading-5 text-[#3f564a]">{t.subtitle}</p>
      </header>
      <div className="space-y-3 px-4 py-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <label className="min-w-0 flex-1 text-xs font-semibold text-[#3f564a]">
            {t.country}
            <select value={country} onChange={e=>{requestId.current++;setResponse(null);setExpanded(false);setChanged(hasSearched.current);setCountry(e.target.value);}} className="mt-1 block min-h-11 w-full rounded-lg border border-[#8da99a] bg-white px-2 text-sm text-[#173f35] focus-visible:outline-2 focus-visible:outline-[#175640]">
              <option value="">{t.choose}</option>
              {EUROPE_NETWORK_COUNTRIES.map(c=><option key={c.code} value={c.code}>{fmtCountry(c)}</option>)}
            </select>
          </label>
          <button type="button" onClick={()=>void submit()} disabled={!ready||!country||lines.length<1||lines.length>12||pending}
            className="min-h-11 shrink-0 rounded-lg bg-[#175640] px-4 text-sm font-semibold text-white hover:bg-[#0f3f2e] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#175640] disabled:cursor-not-allowed disabled:opacity-50">
            {pending?t.busy:exploratory?(it?"Cerca candidati":"Find candidates"):t.analyze}
          </button>
        </div>
        <p className="text-xs leading-5 text-[#52645a]">{lines.length} {t.rows}. {lines.length===0?t.noRows:exploratory?(lines.length>4?exploratoryLimit:(it?"Ricerca esplorativa per classe di resistenza: nessuna variante viene attribuita automaticamente.":"Exploratory strength-class search: no subgrade is inferred.")):lines.length>12?t.limit:t.disclaimer}</p>
        <div aria-live="polite" aria-atomic="true">
          {pending?<p role="status" className="text-sm text-[#315c49]">{t.busy}</p>:null}
          {!pending&&changed&&!reply&&!candidate?<p role="status" className="text-sm text-[#78531d]">{t.stale}</p>:null}
          {failureText?<p role="alert" className="rounded-lg border border-[#dfc6a0] bg-[#fffbf2] p-3 text-sm text-[#684615]">{failureText}</p>:null}
        </div>
        {candidate?<div className="space-y-4 border-t border-[#d3e0d7] pt-3" data-testid="industrial-candidate-result">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#173f35]">{candidate.discoveryScope==="broader"?(it?"Altri produttori da verificare":"Additional producers to check"):(it?"Candidati industriali · ricerca esplorativa":"Industrial candidates · exploratory search")}</h3>
            <button type="button" onClick={()=>{requestId.current++;setResponse(null);setChanged(false);}} className="min-h-10 rounded-md px-2 text-xs font-semibold text-[#175640] underline focus-visible:outline-2">{t.clear}</button>
          </div>
          {candidate.discoveryScope==="broader"?<p className="text-xs leading-5 text-[#52645a]">{it?"Ricerca più ampia: norma e grado non sono filtri di ingresso. Le specifiche originali restano obbligatorie nella Distinta e vanno verificate con il produttore.":"Broader discovery: standard and grade are not directory filters. Your original requirements remain in the bill and must be checked with the producer."}</p>:null}
          <p className="text-xs leading-5 text-[#52645a]">{it?"Nessuna combinazione esatta o disponibilità confermata. Misure, norme e gradi sono osservazioni indipendenti; le quantità della distinta restano invariate.":"No exact combination or availability confirmed. Dimensions, standards and grades are independent observations; bill quantities are unchanged."}</p>
          <p className="text-xs leading-5 text-[#52645a]">{it?"Le gamme sono limiti riportati dalle fonti, non un elenco di tutte le misure ordinabili. Una gamma fuori misura non esclude altri prodotti dello stesso produttore.":"Ranges are reported bounds, not a list of all orderable sizes. An out-of-range observation does not exclude other products from the same producer."} {t.bounds}</p>
          {candidate.lines.map((line,i)=><section key={line.lineId} className="space-y-2 rounded-xl border border-[#d3e0d7] p-3">
            <h4 className="break-words text-sm font-bold text-[#173f35]">{i+1}. {lines.find(l=>l.id===line.lineId)?.description??line.lineId}</h4>
            <p className="text-xs text-[#52645a]">{line.spec.standard} · {line.spec.grade} · {line.genericGrade?(it?"Variante non specificata":"Subgrade unspecified"):(it?"Grado indicato":"Grade specified")}</p>
            <p className="text-xs font-medium text-[#315c49]">{line.producers.length} {t.observed.toLowerCase()} / {line.totalDirectoryCandidates} {it?"nel risultato directory":"in the directory result"}</p>
            {line.hasMore||line.claimsAtLimit||line.catalogsAtLimit?<p className="text-xs text-[#78531d]">{it?"Risultato parziale: limite di consultazione raggiunto.":"Partial result: consultation limit reached."}</p>:null}
            {!line.producers.length?<p className="text-xs text-[#52645a]">{t.noMatches}</p>:null}
            <ul className="divide-y divide-[#d3e0d7]">
              {orderProducers(line.producers).slice(0,expanded?line.producers.length:6).map(p=><li key={p.companyId} className="py-2">
                <details open={expanded||undefined}>
                  <summary className="cursor-pointer rounded-md py-1 focus-visible:outline-2">
                    <span className="block break-words text-sm font-semibold text-[#173f35]">{p.name}</span>
                    <span className={"block text-xs leading-5 "+(p.level==="outside_observed_range"?"text-[#78531d]":"text-[#315c49]")}>{levelText(p.level)}</span>
                    {campaign?<span className="block text-xs leading-5 text-[#52645a]">{contactText(p.companyId)}</span>:null}
                  </summary>
                  <ul className="mt-2 space-y-2">
                    {p.observations.map(o=><li key={o.id} className="break-words rounded-lg bg-[#f6faf7] p-2 text-xs leading-5">
                      <p className="font-semibold text-[#173f35]">{kindText(o.kind)}: {o.value}</p>
                      <p className="text-[#52645a]">{it?"Ambito fonte":"Source scope"}: {o.productScope}</p>
                      {p.dimensions.filter(d=>d.sourceId===o.id).map(d=><p key={d.sourceId} className={d.status==="outside_reported_range"?"text-[#78531d]":"text-[#315c49]"}>{dimensionText(d.status)}</p>)}
                      <a className="font-semibold text-[#175640] underline" href={o.sourceUrl} target="_blank" rel="noopener noreferrer">{t.source}: {o.sourceTitle}</a>
                      <span className="text-[#52645a]"> · {o.observedAt.slice(0,10)}</span>
                    </li>)}
                  </ul>
                  {p.catalogs.length?<div className="mt-2 text-xs leading-5 text-[#52645a]"><p className="font-semibold">{it?"Documenti collegati alle evidenze o al tema tecnico":"Documents linked to evidence or technical topic"}</p><p>{it?"Selezione per fonte e titolo, non verifica del contenuto.":"Selected by source and title, not a content verification."} {t.linkNotice}</p>{p.catalogs.map(c=><a key={c.id} href={c.sourceUrl} target="_blank" rel="noopener noreferrer" className="block break-words font-semibold text-[#175640] underline">{c.title}</a>)}</div>:null}
                  {p.otherCatalogs.length?<details className="mt-2 rounded-lg border border-[#d3e0d7] p-2 text-xs leading-5 text-[#52645a]">
                    <summary className="cursor-pointer font-semibold text-[#315c49]">{it?"Altri documenti · pertinenza non verificata":"Other documents · relevance unverified"} ({p.otherCatalogs.length})</summary>
                    {p.otherCatalogs.map(c=><a key={c.id} href={c.sourceUrl} target="_blank" rel="noopener noreferrer" className="block break-words py-1 text-[#175640] underline">{c.title}</a>)}
                  </details>:null}
                  {contactAction(p)}
                </details>
              </li>)}
            </ul>
          </section>)}
          {candidate.lines.some(l=>l.producers.length>6)?<button type="button" onClick={()=>setExpanded(x=>!x)} aria-expanded={expanded} className="min-h-11 w-full rounded-lg border border-[#8da99a] px-3 text-sm font-semibold text-[#175640] focus-visible:outline-2">{expanded?t.fewer:t.more}</button>:null}
          <p className="text-xs leading-5 text-[#52645a]">{it?"Nessun candidato viene selezionato o contattato automaticamente.":"No candidate is selected or contacted automatically."}</p>
        </div>:null}
        {result&&reasoning?(
          <div className="space-y-3 border-t border-[#d3e0d7] pt-3" data-testid="industrial-coverage-result">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#173f35]">{t.result}</h3>
              <button type="button" onClick={()=>{requestId.current++;setResponse(null);setChanged(false);}} className="min-h-10 rounded-md px-2 text-xs font-semibold text-[#175640] underline focus-visible:outline-2">{t.clear}</button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {[[observed,t.observed],[assessments.filter(a=>a.status==="all_lines_candidate_evidence").length,t.candidate],[assessments.filter(a=>a.status==="all_lines_exact_documented").length,t.exact]].map(([n,label])=>
                <div key={String(label)} className="min-w-0 rounded-lg bg-[#f2f8f4] p-2">
                  <p className="text-lg font-bold tabular-nums text-[#173f35]">{n}</p>
                  <p className="break-words text-[11px] leading-4 text-[#3f564a]">{label}</p>
                </div>)}
            </div>
            <p className="text-xs leading-5 text-[#52645a]">{t.bounds} {t.atomic}</p>
            <details className="rounded-lg border border-[#d3e0d7] p-3">
              <summary className="cursor-pointer text-xs font-semibold text-[#175640] focus-visible:outline-2">{t.searchState}</summary>
              <ol className="mt-2 space-y-1 text-xs leading-5 text-[#3f564a]">
                {reasoning.items.map((item,i)=><li key={item.id}>{i+1}. {item.original.evidenceState==="ready"?t.ready:item.original.evidenceState==="not_searched_budget"?t.notSearched:item.original.evidenceState==="unavailable"?t.notAvailable:t.notApplicable}</li>)}
              </ol>
            </details>
            {!observed?<p className="rounded-lg bg-[#f6faf7] p-3 text-sm text-[#3f564a]">{result.lookups.some(l=>l.status==="ready")?t.noMatches:t.unavailable}</p>:null}
            <ul className="divide-y divide-[#d3e0d7]" aria-label={t.result}>
              {suppliers.slice(0,expanded?suppliers.length:8).map(({company,assessment})=>{
                const catalogs=result.lookups.flatMap(l=>l.status==="ready"?l.catalogs:[]).filter(l=>l.companyId===company.companyId);
                const links=Array.from(new Map(catalogs.map(l=>[l.id,l])).values());
                return <li key={company.companyId} className="py-2">
                  <details>
                    <summary className="cursor-pointer rounded-md px-1 py-2 focus-visible:outline-2">
                      <span className="block break-words text-sm font-semibold text-[#173f35]">{company.name??t.unnamed}</span>
                      <span className="mt-1 block text-xs text-[#52645a]">{statusText(assessment?.status)} · {assessment?.supportedOriginalLines??0} {t.of} {reasoning.items.length}</span>
                      {campaign?<span className="block text-xs leading-5 text-[#52645a]">{contactText(company.companyId)}</span>:null}
                    </summary>
                    <ol className="space-y-2 px-1 pb-2 pt-1">
                      {reasoning.items.map((item,i)=>{
                        const ev=item.original.evidence;
                        const match=ev?.matches.find(m=>m.companyId===company.companyId);
                        const sources=ev?.sources.filter(s=>s.companyId===company.companyId&&match?.sourceIds.includes(s.id))??[];
                        return <li key={item.id} className="rounded-lg bg-[#f6faf7] p-2 text-xs leading-5">
                          <p className="break-words font-semibold text-[#173f35]">{i+1}. {lines.find(l=>l.id===item.id)?.description??item.id}</p>
                          <p className="text-[#52645a]">{lineStatus(company,item.id)}</p>
                          {sources.map(s=><p key={s.id} className="break-words text-[#3f564a]"><a href={s.sourceUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#175640] underline">{t.source}: {s.sourceTitle}</a> · {s.observedAt.slice(0,10)}{"locator" in s?" · "+s.locator:""}</p>)}
                        </li>;
                      })}
                    </ol>
                    {links.length?<div className="px-1 pb-2 text-xs leading-5 text-[#52645a]"><p className="font-semibold text-[#173f35]">{t.links}</p><p>{t.linkNotice}</p>{links.map(l=><a key={l.id} href={l.sourceUrl} target="_blank" rel="noopener noreferrer" className="block break-words font-semibold text-[#175640] underline">{l.title}</a>)}</div>:null}
                    {company.name?contactAction({companyId:company.companyId,name:company.name}):null}
                  </details>
                </li>;
              })}
            </ul>
            {suppliers.length>8?<button type="button" onClick={()=>setExpanded(x=>!x)} aria-expanded={expanded} className="min-h-11 w-full rounded-lg border border-[#8da99a] px-3 text-sm font-semibold text-[#175640] focus-visible:outline-2">{expanded?t.fewer:t.more+" ("+suppliers.length+")"}</button>:null}
            <p className="text-xs leading-5 text-[#52645a]">{t.theoretical} {campaign?(locale==="it"?"I produttori osservati non diventano destinatari: usa la selezione commerciale della richiesta e verifica i contatti autorizzati.":"Observed producers do not become recipients: use the request supplier picker and verify authorised contacts."):t.next}</p>
          </div>
        ):null}
      </div>
    </section>
  );
}
