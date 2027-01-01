import {Fragment} from "react";
import {NetworkCountryFlag} from "@/components/network-country-flag";
import {NetworkCountryRegionFilters} from "@/components/network-country-region-filters";
import {networkCountryName} from "@/lib/network-eu-countries";
import {europeNutsRegionName} from "@/lib/network-eu-regions";
import type {EuropeRegionCoverage} from "@/lib/network-europe-regional";
import {NetworkLiveSearch} from "@/components/network-live-search";
import {NetworkAiSearchDock} from "@/components/network-ai-search-dock";
import {NetworkConversation} from "@/components/network-conversation";
import Link from "next/link";
import {NetworkProducersEntry} from "@/components/network-producers-entry";
import {getNetworkProAccess} from "@/lib/network-pro-coverage";
import {activeNetworkPersona,networkRoleLabels,networkRoleReason,networkRoleValue,suggestedNetworkRoles,validNetworkPersona} from "@/lib/network-role-discovery";
import {NETWORK_COMPANY_ROLES} from "@/lib/network-experience";
import {safeNetworkWebsiteUrl, type FreeCompany} from "@/lib/network-free";
import type {CompactNetworkFilters,CompactNetworkPage} from "@/lib/network-compact-directory";
import {NetworkEuropeanMap} from "@/components/network-europe-map";
import {NetworkCountryTicker} from "@/components/network-country-ticker";
import {getNetworkCountryStats} from "@/lib/network-country-stats";
import {getPublicNetworkCounts} from "@/lib/public-network-counts";
import {NetworkSpecPanel,SpecMatchLine} from "@/components/network-spec-filters";
import {NetworkAutoSubmitSelect} from "@/components/network-auto-submit-select";
import {NetworkFilterRouteForm} from "@/components/network-filter-route-form";
import {NetworkRfqSelectionBar} from "@/components/network-rfq-selection-bar";
import {NetworkFilterDrawer} from "@/components/network-filter-drawer";
import {NetworkSaveToggle} from "@/components/network-save-toggle";
import {isRfqReachable,networkRfqSelectionEnabled} from "@/lib/network-rfq-supplier-handoff";
import type {RecipientReadinessStatus} from "@/lib/network-recipient-readiness";
import {localizeTaxonomyOptions,networkLabelIt,networkNameIt} from "@/lib/network-taxonomy-it";
import type {SpecMatch} from "@/lib/network-spec-search";
import {NETWORK_SPEC_PARAMS,describeSpecFilters} from "@/lib/network-spec-filters";
import type {ItalyRegionCoverage,ItalyProvisionalGeoCoverage} from "@/lib/network-region-coverage";

type Props={
  accessMode:"free"|"pro"; directory:CompactNetworkPage; filters:CompactNetworkFilters;
  userId:string;organizationId:string;canCompose:boolean;
  coverage?:ItalyRegionCoverage|null; provisionalCoverage?:ItalyProvisionalGeoCoverage|null;
  europeCoverage?:EuropeRegionCoverage|null;
  capabilityLabels?:Record<string,string[]>; additionalFilters?:{
    products:{canonical_key:string;display_name:string}[];
    capabilities:{canonical_key:string;display_name:string}[];
    markets:{canonical_key:string;display_name:string}[];
  };
};
const roles=[
  {key:"",label:"Tutta la filiera"},
  {key:"producer",label:"Produttori"},
  {key:"trader_distributor",label:"Commercianti"},
  {key:"processor_service_provider",label:"Terzisti"},
  {key:"end_user",label:"Utilizzatori"},
] as const;
// One source of truth for widths: header and rows share the exact grid columns.
// NET-UX LOT1: Azienda · Ruolo · Località · Contatto. Products and capabilities
// move under the name (they rarely differ between rows and left columns empty).
const COMPANY_COLUMNS="lg:grid-cols-[minmax(240px,2.2fr)_minmax(120px,.8fr)_minmax(150px,1fr)_minmax(196px,1fr)]";
const keys:Record<string,string>={
  producer:"Produttore",trader_distributor:"Commerciante",
  processor_service_provider:"Terzista",end_user:"Utilizzatore",
};
// NET-UX-ROWS1: one tint per role (avatar + pill), all pairs ≥ 7:1 contrast.
const roleTone:Record<string,string>={
  producer:"bg-[#e8eefb] text-[#2f4b8f]",
  trader_distributor:"bg-[#e6f3ec] text-[#175640]",
  processor_service_provider:"bg-[#fdf1e1] text-[#7a4206]",
  end_user:"bg-[#f1eafa] text-[#5e3a8c]",
};
const neutralTone="bg-[#eef2f0] text-[#3f5248]";
function UserPlusIcon({className="h-4 w-4"}:{className?:string}){
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><path d="M19 8v6M16 11h6"/>
  </svg>;
}
function StarIcon({filled=false,className="h-4 w-4"}:{filled?:boolean;className?:string}){
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill={filled?"currentColor":"none"} stroke="currentColor" strokeWidth="2" strokeLinejoin="round" className={className}>
    <path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>
  </svg>;
}
function filterUrl(filters:CompactNetworkFilters,changes:Record<string,string|null>={},hash=""){
  const q=new URLSearchParams();
  for(const [key,value] of Object.entries(filters)){
    if(value && key!=="np")q.set(key,value);
  }
  for(const [key,value] of Object.entries(changes)){if(value)q.set(key,value);else q.delete(key);}
  const search=q.toString();
  return "/network"+(search?"?"+search:"")+hash;
}
function companyDomain(company:FreeCompany){
  if(company.website_url){
    try {
      const url=new URL(company.website_url);
      if(url.protocol==="https:"||url.protocol==="http:")return url.hostname.replace(/^www\./,"");
    } catch {}
  }
  return null;
}
function initialLetters(name:string){
  const words=name.trim().split(/\s+/).filter(Boolean);
  return (words.length>1?words.slice(0,2).map(x=>x[0]).join(""):name.slice(0,2)).toUpperCase();
}
// NET-CONTACT1: not active on the platform, but has a reviewed public company email.
const EMAIL_REACHABLE_LABEL="Contattabile via email";
// NET-UX LOT1: "Connetti" is the only relationship with a Network company.
// NET-CONN3: companies not yet active keep a visible but disabled Connetti, so the
// relationship is discoverable. Readiness stays SQL-bound: only "available" links.
const CONNECT_UNAVAILABLE_HINT="Connetti sarà disponibile quando l’azienda sarà attiva sulla piattaforma";
function DisabledConnect({name,emailReachable}:{name:string;emailReachable?:boolean}){
  return <span className="relative z-10 flex flex-col items-start gap-1" data-testid="network-row-connect-disabled">
    {emailReachable?<span className="text-[11px] font-semibold text-[#175640]" data-testid="network-email-reachable"
      title="Riceve la RFQ via email al contatto aziendale pubblico">{EMAIL_REACHABLE_LABEL}</span>:
      <span className="text-[11px] text-[#65746c]" title={CONNECT_UNAVAILABLE_HINT}
        aria-label={"Connessione con "+name+" non disponibile: azienda non ancora attiva"}>Non ancora attiva</span>}
  </span>;
}
function ContactCell({company,name,status,emailReachable,canAct}:{
  company:FreeCompany;name:string;status?:RecipientReadinessStatus;emailReachable?:boolean;canAct?:boolean;
}){
  // Unknown readiness (load failure) or non-canonical discovered records: say nothing rather than guess.
  if(status==="unavailable"&&canAct&&!company.discovery_status)return <DisabledConnect name={name} emailReachable={emailReachable}/>;
  if(status==="available")return <Link href={"/network/"+company.id+"/connect"} data-testid="network-row-connect"
    aria-label={"Connetti con "+name}
    className="ui-action ui-action-primary relative z-10 inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl px-3.5 text-xs font-bold shadow-sm">
    <UserPlusIcon/>Connetti
  </Link>;
  if(status==="connected")return <span className="relative z-10 inline-flex min-h-8 items-center rounded-full bg-[#e6f3ec] px-3 text-xs font-bold text-[#175640]" data-testid="network-recipient-status">✓ Connessa</span>;
  if(status==="pending")return <span className="relative z-10 inline-flex min-h-8 items-center gap-1.5 rounded-full bg-[#fff4e0] px-3 text-xs font-bold text-[#7a4206]" data-testid="network-recipient-status">
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="h-3.5 w-3.5"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>Richiesta inviata
  </span>;
  if(emailReachable)return <span className="relative z-10 inline-flex min-h-8 items-center gap-1.5 rounded-full bg-[#eef2f0] px-3 text-xs font-semibold text-[#175640]" data-testid="network-email-reachable"
    title="Riceve la RFQ via email al contatto aziendale pubblico">
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" className="h-3.5 w-3.5"><rect x="3.5" y="5.5" width="17" height="13" rx="2"/><path d="M4 7l8 6 8-6"/></svg>{EMAIL_REACHABLE_LABEL}
  </span>;
  // NET-UX touch-up: no label when there is nothing to do (most companies are not yet active).
  return null;
}
function CompactCompanyRow({company,capabilities=[],specMatch,status,selectable,emailReachable,saved,returnTo,canAct,roleReason}:{
  company:FreeCompany;capabilities?:string[];specMatch?:SpecMatch;
  status?:RecipientReadinessStatus;selectable?:boolean;emailReachable?:boolean;
  saved?:boolean;returnTo?:string;canAct?:boolean;roleReason?:string|null;
}){
  const name=company.trading_name||company.legal_name;
  const role=company.roles[0];
  const domain=companyDomain(company);
  const location=[company.location?.city,company.location?.region].filter(Boolean).join(" · ");
  const locationIndicative=company.geography_status==="sourced_unverified";
  const locationSource=safeNetworkWebsiteUrl(company.geo_source_url);
  const marketSource=safeNetworkWebsiteUrl(company.market_source_url);
  const countryCode=(company.country_code||"").toUpperCase();
  const countryLabel=networkCountryName(countryCode)||countryCode||"Paese non indicato";
  const offer=[...new Set([...company.products.map(networkNameIt),...capabilities.map(networkNameIt)].filter(Boolean))];
  const visibleOffer=offer.slice(0,3);
  const moreOffer=Math.max(0,offer.length-visibleOffer.length);
  // NET-AUDIT1.4 / NET-UX LOT1: the whole row opens the profile through the
  // stretched name link; Connetti and source links sit above the overlay.
  const tone=(role&&roleTone[role.key])||neutralTone;
  return <article className={"group relative grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-[#edf2ef] px-3 py-3.5 transition-colors last:border-b-0 hover:bg-[#f5faf7] sm:px-4 "+"has-[[aria-pressed=true]]:bg-[#fffbf2] "+COMPANY_COLUMNS}
    id={"directory-company-" + company.id} data-testid="network-compact-company-row">
    <div className="flex min-w-0 items-center gap-3">
      {selectable?<input type="checkbox" form="network-rfq-selection" name="supplier" value={company.id}
        aria-label={"Seleziona "+name+" per una RFQ"} className="relative z-10 h-5 w-5 shrink-0 accent-[#175640]"/>:null}
      <span aria-hidden="true" className={"hidden h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[13px] font-extrabold sm:flex "+tone}>
        {initialLetters(name)}
      </span>
      <div className="min-w-0">
        <h3 className="truncate text-[15px] font-bold leading-5 text-[#173f35]" title={name}>
          <Link href={"/network/"+company.id} aria-label={"Apri profilo di "+name}
            className="after:absolute after:inset-0 after:content-[''] group-hover:text-[#0f5a3f] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#175640]">{name}</Link>
        </h3>
        {visibleOffer.length?<p className="mt-0.5 truncate text-xs font-medium text-[#315d4a]" data-testid="network-row-offer"
          title={offer.join(" · ")}>
          {visibleOffer.join(" · ")}
          {moreOffer?<span className="ml-1 font-semibold text-[#175640]">+{moreOffer}</span>:null}
        </p>:<p className="mt-0.5 text-xs text-[#65746c]" data-testid="network-row-offer">Prodotti e lavorazioni non dichiarati</p>}
        <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11px] text-[#52615b]" data-testid="network-profile-quality">
          {domain?<span className="min-w-0 truncate" title={domain}>{domain}</span>:null}
          <span className={company.verification_status==="verified"&&!company.discovery_status?"font-semibold text-[#175640]":"text-[#52615b]"}>{company.discovery_status?"Profilo censito":company.verification_status==="verified"?"Profilo verificato":"Profilo non verificato"}</span>
        </p>
        {roleReason?<p className="mt-0.5 truncate text-[11px] text-[#315d4a]" data-testid="network-role-reason">{roleReason}</p>:null}
        {specMatch?<SpecMatchLine match={specMatch} name={name}/>:null}
        {company.steel_priority?<p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-[11px] leading-4 text-[#43524c]">
          <span className="font-semibold text-[#175640]">{company.steel_reason}</span>
          {company.steel_evidence_status==="candidate"?<span>· Da confermare</span>:
           company.steel_evidence_status==="accepted"?<span>· Fonte revisionata</span>:null}
          {safeNetworkWebsiteUrl(company.steel_source_url)?<a
            href={safeNetworkWebsiteUrl(company.steel_source_url)||"#"} target="_blank" rel="noopener noreferrer"
            className="relative z-10 font-semibold text-[#175640] underline underline-offset-2"
            aria-label={"Fonte rilevanza acciaio per "+name}>Fonte ↗</a>:null}
        </p>:null}
        {company.market_name?<p className="mt-0.5 truncate text-[11px] text-[#52615b]"
          title={company.market_evidence_status==="accepted"?"Settore documentato, revisionato":"Settore indicativo da confermare"}>
          <span className="font-semibold text-[#175640]">{company.market_name}</span>
          {" · "}{company.market_evidence_status==="accepted"?"settore documentato":"settore indicativo"}
          {marketSource?<a href={marketSource} target="_blank" rel="noopener noreferrer"
            className="relative z-10 ml-1 font-semibold text-[#175640] underline underline-offset-2"
            aria-label={"Fonte del settore per "+name}>Fonte ↗</a>:null}
        </p>:null}
        <p className="mt-0.5 truncate text-[11px] text-[#52615b] lg:hidden">
          {role?(keys[role.key]||role.name):"Ruolo non indicato"}{" · "}<NetworkCountryFlag code={countryCode}/> {location||countryLabel}
        </p>
        {(company.discovery_status==="unconfirmed"||(locationIndicative&&location))?<div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] leading-4 text-[#52615b] lg:hidden">
          {company.discovery_status==="unconfirmed"?<span>Ruolo indicativo</span>:null}
          {locationIndicative&&location?<span className="flex flex-wrap items-center gap-x-1.5">
            <span>Località indicativa</span>
            {locationSource?<a href={locationSource} target="_blank" rel="noopener noreferrer"
              aria-label={"Fonte della località indicativa di "+name}
              className="relative z-10 font-semibold text-[#175640] underline underline-offset-2">Fonte ↗</a>:null}
          </span>:null}
        </div>:null}
      </div>
    </div>
    <div className="hidden min-w-0 lg:block">
      <span className={"inline-block max-w-full truncate rounded-full px-2.5 py-1 text-[11px] font-bold "+tone}>
        {role?(keys[role.key]||role.name):"Non indicato"}
      </span>
      {company.discovery_status==="unconfirmed"?<p className="mt-0.5 text-[10px] text-[#52615b]">Ruolo indicativo</p>:null}
    </div>
    <div className="hidden min-w-0 lg:block">
      <p className="flex items-center gap-1.5 truncate text-xs font-semibold text-[#173f35]" title={location||countryLabel}>
        <NetworkCountryFlag code={countryCode}/>
        <span className="truncate">{location||countryLabel}</span>
      </p>
      {locationIndicative&&location?<p className="mt-0.5 flex items-center gap-1.5 text-[10px] text-[#52615b]">
        <span>Località indicativa</span>
        {locationSource?<a href={locationSource} target="_blank" rel="noopener noreferrer"
          aria-label={"Fonte della località indicativa di "+name}
          className="relative z-10 font-semibold text-[#175640] underline underline-offset-2">Fonte ↗</a>:null}
      </p>:null}
    </div>
    <div className="flex min-w-0 items-start justify-end gap-2" data-testid="network-row-actions">
      <ContactCell company={company} name={name} status={status} emailReachable={emailReachable} canAct={canAct}/>
      {/* NET-UX LOT1B: private list. Discovered (unconfirmed) records have no canonical profile to save. */}
      {returnTo&&!company.discovery_status?<NetworkSaveToggle companyId={company.id} name={name} saved={Boolean(saved)} surface="network_directory" compact/>:null}
    </div>
  </article>;
}

export async function NetworkCompactExperience({
  accessMode,directory,filters,userId,organizationId,canCompose,europeCoverage,additionalFilters,capabilityLabels={},
}:Props){
  // The ticker census is global; directory.total is scoped to the active search.
  const [networkCountries,publishedCounts,proAccess]=await Promise.all([
    getNetworkCountryStats(organizationId,accessMode),
    getPublicNetworkCounts(),
    getNetworkProAccess(organizationId).catch(()=>null),
  ]);
  const persona=activeNetworkPersona(filters.persona,directory.viewerRole);
  const suggestedRoles=suggestedNetworkRoles(persona).slice(0,2);
  // The Home and the Network headline share the SAME published-only RPC.
  // Provisional records remain visible in search, but never inflate published totals.
  const globalCount=publishedCounts?.total??null;
  const provisionalCount=networkCountries.length?networkCountries.reduce((sum,item)=>sum+item.sourced,0):null;
  const specActive=NETWORK_SPEC_PARAMS.some(key=>Boolean(filters[key]));
  const filterActive=Boolean(filters.q||filters.role||filters.region||filters.product||filters.capability||filters.market||filters.country||filters.steel||specActive);
  const specMode=Boolean(directory.specMode);
  // NET-AUDIT1.3: off until the RFQ Hub receiver (lane B) exists.
  const rfqSelection=networkRfqSelectionEnabled();
  const canSelectRfq=rfqSelection&&accessMode==="pro"&&canCompose;
  const comparable=canSelectRfq?directory.items
    .filter(company=>!company.discovery_status&&isRfqReachable(directory.recipientStatus?.[company.id],directory.rfqChannel?.[company.id]))
    .map(company=>({
      id:company.id,name:company.trading_name||company.legal_name,
      role:company.roles.map(role=>keys[role.key]||role.name).join(" · ")||null,
      location:[company.location?.city,company.location?.region].filter(Boolean).join(" · ")||networkCountryName(company.country_code)||company.country_code||null,
      localityIndicative:company.geography_status==="sourced_unverified",
      products:[...new Set(company.products.map(networkNameIt))].slice(0,4),
      capabilities:[...new Set((capabilityLabels[company.id]||[]).map(networkNameIt))].slice(0,4),
      channel:directory.rfqChannel?.[company.id]==="email"?"Email aziendale":"Piattaforma",
      specStatus:directory.specMatches?.[company.id]?.status,
    })):[];
  const specSummary=directory.spec?describeSpecFilters(directory.spec):"";
  const firstUndeclared=specMode?directory.items.findIndex(company=>directory.specMatches?.[company.id]?.status==="undeclared"):-1;
  const knownTotals=!directory.discoveryUnavailable;
  const technicalOnly=Boolean(directory.technicalOnly);
  const companyCount=directory.total;
  const listedLocationCount=directory.items.filter(company=>Boolean(company.location?.city||company.location?.region)).length;
  const savedIds=new Set(directory.savedIds??[]);
  const returnTo=filterUrl(filters,{np:directory.page>1?String(directory.page):null},"#network-results");
  const activeFilterCount=[filters.q,filters.role,filters.region,filters.product,filters.capability,filters.market,
    filters.steel,filters.country&&filters.country!=="IT"?filters.country:null,specActive?"spec":null].filter(Boolean).length;
  const fullMapHref=accessMode==="pro"?"/network?advanced=1#network-regional-map":"/network?map=1#network-regional-map";
  const pager=(position:"top"|"bottom")=><nav aria-label={position==="top"?"Pagine del Network":"Pagine del Network (fondo elenco)"}
    className="inline-flex items-center gap-2 text-xs text-[#52615b]" data-testid={"network-pagination-"+position}>
    <span className="tabular-nums">{!knownTotals?"Risultati parziali":directory.total?directory.first+"–"+directory.last+" di "+directory.total:"Nessun risultato"}</span>
    <span className="inline-flex overflow-hidden rounded-lg border border-[#d7e3dc]">
      {directory.page>1?<Link rel="prev" href={filterUrl(filters,{np:String(directory.page-1)},"#network-results")} className="ui-action ui-action-secondary inline-flex min-h-10 min-w-10 items-center justify-center rounded-none border-0 px-3 font-semibold" aria-label="Pagina precedente">←</Link>:<span className="inline-flex min-h-10 min-w-10 items-center justify-center px-3 text-[#b0bdb4]" aria-hidden="true">←</span>}
      <span aria-current="page" className="inline-flex min-h-10 items-center border-x border-[#d7e3dc] px-3 tabular-nums">{knownTotals?`${directory.page} / ${directory.pages}`:`Pagina ${directory.page}`}</span>
      {directory.page<directory.pages?<Link rel="next" href={filterUrl(filters,{np:String(directory.page+1)},"#network-results")} className="ui-action ui-action-secondary inline-flex min-h-10 min-w-10 items-center justify-center rounded-none border-0 px-3 font-semibold" aria-label="Pagina successiva">→</Link>:<span className="inline-flex min-h-10 min-w-10 items-center justify-center px-3 text-[#b0bdb4]" aria-hidden="true">→</span>}
    </span>
  </nav>;
  // NET-FILTERBAR1.P0: the map stays in the left column; search and the
  // horizontal facet bar live immediately above the results (Free and Pro).
  return <main className="mx-auto w-full max-w-[1560px] pb-8" data-testid="network-compact-experience">
    <header className="mb-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-1" data-testid="network-europe1d-compact-header">
      <h1 className="text-2xl font-bold tracking-tight text-[#173f35]">Cerca aziende
        <span data-testid="network-access-mode" className="ml-2 align-middle rounded-full bg-[#e4f0e9] px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-[#176647]">{accessMode==="pro"?"Pro":"Free"}</span>
      </h1>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#52615b]"
        aria-label="Statistiche Network" data-testid="network-count-summary">
        {globalCount!==null?<span title="Solo aziende canoniche pubblicate, stesso criterio della Home">
          <strong className="tabular-nums text-[#173f35]">{globalCount.toLocaleString("it-IT")}</strong> aziende pubblicate
        </span>:null}
        {provisionalCount!==null&&provisionalCount>0?<span title="Schede da fonti pubbliche, non ancora pubblicate come aziende canoniche">
          <strong className="tabular-nums text-[#52615b]">{provisionalCount.toLocaleString("it-IT")}</strong> da confermare
        </span>:null}
        {knownTotals&&filterActive?<span>
          <strong className="tabular-nums text-[#173f35]">{directory.total.toLocaleString("it-IT")}</strong> risultati
          {directory.discovered>0?" · "+directory.published.toLocaleString("it-IT")+" pubblicate, "+directory.discovered.toLocaleString("it-IT")+" da confermare":""}
          {" · "}{filters.region?(europeNutsRegionName(filters.country||"IT",filters.region)||filters.region):
            (networkCountryName(filters.country||"IT")||"Italia")}
        </span>:!knownTotals?<span>Esplora le aziende del Network</span>:null}
      </div>
      {/* NET-PRO-UX2: "Moduli e prezzi" now lives in the PRO strip below, next to Intelligence Produttori. */}
    </header>
    {/* NET-UX3.A: search first; map, filters and results remain directly underneath. */}
    <div className="mb-3" data-testid="network-primary-search">
      <NetworkAiSearchDock search={<NetworkLiveSearch filters={filters}/>}
        assistant={<NetworkConversation userId={userId} organizationId={organizationId}
          canCompose={canCompose} embedded/>}/>
    </div>
    <section aria-label="Prospettiva industriale" data-testid="network-compact-persona" className="mb-3 min-w-0 rounded-xl border border-[#dce8e0] bg-white px-3 py-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p className="min-w-0 text-xs font-semibold text-[#173f35]">
          {persona?networkRoleValue[persona].title:"Scegli una prospettiva commerciale"}
        </p>
        <span className="text-[11px] text-[#52615b]">
          {directory.viewerRole?"Ruolo azienda: "+networkRoleLabels[directory.viewerRole]:"Ruolo azienda non disponibile"}
        </span>
        {validNetworkPersona(filters.persona)?<Link href={filterUrl(filters,{persona:null,role:null,np:null},"#network-results")} className="text-xs font-semibold text-[#175640] underline underline-offset-2">Ripristina prospettiva</Link>:null}
      </div>
      <nav aria-label="Cambia prospettiva di ricerca" className="mt-1 flex min-w-0 flex-wrap gap-1">
        {NETWORK_COMPANY_ROLES.map(role=><Link key={role} href={filterUrl(filters,{persona:role,role:null,np:null},"#network-results")}
          aria-current={persona===role?"page":undefined}
          className={"inline-flex min-h-9 items-center rounded-lg border px-2.5 text-xs font-semibold "+(persona===role?"ui-action ui-action-primary":"border-[#dce8e0] bg-[#f7faf8] text-[#315d4a] hover:bg-[#e6f3ec]")}>{networkRoleLabels[role]}</Link>)}
      </nav>
      {persona?<div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[#52615b]">
        <span>Per la tua ricerca:</span>
        {suggestedRoles.map(role=><Link key={role} href={filterUrl(filters,{role,np:null},"#network-results")}
          className="inline-flex min-h-9 items-center rounded-lg px-2 font-semibold text-[#175640] underline underline-offset-2">{networkRoleLabels[role]} →</Link>)}
        <span>La prospettiva non modifica il profilo o i permessi.</span>
      </div>:null}
    </section>
    <div data-testid="network-europe1d-one-screen-shell" className="grid items-start gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
      <aside aria-label="Mappa europea e regioni" className="min-w-0 lg:sticky lg:top-24" data-testid="network-side-column">
        {/* NET-UX-MAP1: the European map is always visible, including on mobile. */}
        <div className="mb-3" data-testid="network-europe-persistent-map">
          <NetworkEuropeanMap filters={filters} coverage={europeCoverage} fullMapHref={fullMapHref}
            countryCounts={Object.fromEntries(networkCountries.map(item=>[item.countryCode,item.published]))}/>
        </div>
      </aside>
      <div className="min-w-0 space-y-3">
        {accessMode==="pro"&&canCompose?<div className="flex flex-wrap items-center gap-2">
          <Link href="/network/saved" data-testid="network-shortlist-link" className="ui-action ui-action-secondary inline-flex min-h-10 items-center rounded-lg px-3 text-xs font-semibold">Shortlist · Salvate</Link>
          <div className="min-w-0 flex-1"><NetworkSaveConnectGuide/></div>
        </div>:null}
        <div data-testid="network-filter-toolbar" className="min-w-0 space-y-2">
          <NetworkFilterDrawer activeCount={activeFilterCount}>
            <section aria-label="Ricerca e filtri delle aziende"
              data-testid="network-refined-filters"
              className="min-w-0 overflow-hidden rounded-2xl border border-[#cbded2] bg-white shadow-[0_3px_16px_rgba(20,75,53,0.05)]">
              {/* NET-FILTERBAR2: one compact role row, no redundant header card. */}
              <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 border-b border-[#e3ebe5] px-3 py-1.5"
                data-testid="network-compact-role-bar">
                <span className="shrink-0 text-[11px] font-bold uppercase tracking-wide text-[#47705a]">Filtri</span>
                <nav aria-label="Ruolo nella filiera" className="flex min-w-0 flex-wrap items-center gap-1">
                  {roles.map(item=>{
                    const selected=(filters.role||"")===item.key;
                    return <Link key={item.key||"all"} href={filterUrl(filters,{role:item.key||null,np:null},"#network-results")}
                      aria-current={selected?"page":undefined}
                      className={"inline-flex min-h-11 min-w-0 items-center justify-center rounded-lg border px-2.5 py-1 text-center text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#175640] "+
                        (selected?"ui-action ui-action-primary":"border-[#d3e3d9] bg-[#f7faf8] text-[#20543e] hover:border-[#9fc6af] hover:bg-[#eaf4ed]")}>
                      {item.label}
                    </Link>;
                  })}
                </nav>
                {activeFilterCount>0?<span className="ml-auto text-[11px] font-semibold text-[#47705a]">{activeFilterCount} attivi</span>:null}
              </div>
              <NetworkFilterRouteForm ariaLabel="Filtri tecnici e geografici"
                className="min-w-0 px-3 py-2">
                {filters.q?<input type="hidden" name="q" value={filters.q}/>:null}
                {filters.role?<input type="hidden" name="role" value={filters.role}/>:null}
                {filters.persona?<input type="hidden" name="persona" value={filters.persona}/>:null}
                {filters.steel?<input type="hidden" name="steel" value={filters.steel}/>:null}
                {NETWORK_SPEC_PARAMS.map(key=>filters[key]?<input key={key} type="hidden" name={key} value={filters[key]}/>:null)}
                <div className="grid min-w-0 grid-cols-1 items-end gap-2 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-5"
                  data-testid="network-filter-facets">
                  <NetworkCountryRegionFilters key={(filters.country||"IT")+"|"+(filters.region||"")}
                    country={filters.country||"IT"} region={filters.region||""}/>
                  {[
                    {name:"product",label:"Prodotti",options:localizeTaxonomyOptions(additionalFilters?.products||[])},
                    {name:"capability",label:"Lavorazioni e servizi",options:localizeTaxonomyOptions(additionalFilters?.capabilities||[])},
                    {name:"market",label:"Mercato",options:localizeTaxonomyOptions(additionalFilters?.markets||[])},
                  ].map(group=><label key={group.name} className="flex min-w-0 flex-col gap-1">
                    <span className="text-[11px] font-semibold text-[#315d4a]">{group.label}</span>
                    <NetworkAutoSubmitSelect name={group.name} aria-label={group.label}
                      defaultValue={filters[group.name as "product"|"capability"|"market"]||""}
                      className="h-11 w-full min-w-0 rounded-xl border border-[#b7cfc2] bg-white px-3 text-sm font-medium text-[#173f35] outline-none transition-colors focus-visible:border-[#175640] focus-visible:ring-2 focus-visible:ring-[#d6e9dc]">
                      <option value="">Tutti</option>
                      {group.options.map(option=><option key={option.canonical_key} value={option.canonical_key}>{option.display_name}</option>)}
                    </NetworkAutoSubmitSelect>
                  </label>)}
                </div>
                <button type="submit" className="ui-action ui-action-secondary sr-only inline-flex min-h-10 items-center justify-center rounded-lg px-3 text-xs font-semibold focus:not-sr-only">Applica filtri</button>
              </NetworkFilterRouteForm>
              <div className="border-t border-[#e3ebe5] px-3 py-1.5" data-testid="network-technical-filter-section">
                <NetworkSpecPanel filters={filters} accessMode={accessMode}/>
              </div>
              {filterActive?<div className="flex justify-end border-t border-[#e3ebe5] px-3 py-2 sm:px-4">
                <Link href="/network" className="ui-action ui-action-secondary inline-flex min-h-10 items-center justify-center rounded-lg px-3 text-xs font-semibold">× Azzera tutti i filtri</Link>
              </div>:null}
            </section>
          </NetworkFilterDrawer>
        </div>
      <div className="flex flex-wrap items-center gap-2" data-testid="network-sort">
        <span className="mr-1 text-[11px] font-bold uppercase tracking-wider text-[#175640]">Ordina</span>
        {!specMode&&!filters.product&&!filters.capability&&!filters.market&&(!filters.country||filters.country==="IT")?
          <Link href={filterUrl(filters,{steel:null,np:null},"#network-results")}
            aria-current={directory.steelMode?undefined:"page"}
            className={"ui-action inline-flex min-h-9 items-center rounded-full px-3 text-xs font-semibold "+
              (directory.steelMode?"ui-action-secondary":"ui-action-primary")}>
            Pertinenza
          </Link>:null}
        {!specMode&&!filters.product&&!filters.capability&&!filters.market&&(!filters.country||filters.country==="IT")?
          <Link href={filterUrl(filters,{steel:"1",np:null},"#network-results")}
            aria-current={directory.steelMode?"page":undefined}
            data-testid="network-steel-ranking-toggle"
            className={"ui-action inline-flex min-h-9 items-center rounded-full px-3 text-xs font-semibold "+
              (directory.steelMode?"ui-action-primary":"ui-action-secondary")}>
            {directory.steelMode?"✓ Priorità acciaio":"✦ Priorità acciaio"}
          </Link>:<span className="text-[11px] text-[#52615b]">
            {specMode?"compatibili prima, poi da verificare":"profili con dati strutturati"}
          </span>}
        {directory.steelMode?<span className="text-[11px] text-[#43524c]">
          {directory.steelEvidenceTotal??0} profili con evidenza tecnica pertinente o generica; gli altri restano consultabili.
        </span>:null}
      </div>
        <NetworkActiveFilters filters={filters} additionalFilters={additionalFilters} specSummary={specSummary}/>
      {filters.country||filters.region?<nav aria-label="Territorio selezionato" data-testid="network-europe1d-active-geography"
        className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-[#365a48]">
        <span className="font-semibold">Territorio:</span>
        <span className="inline-flex min-h-7 items-center rounded-full border border-[#c6ded0] bg-white px-2.5 font-semibold text-[#174b38]">
          {networkCountryName(filters.country||"IT")||"Italia"}
        </span>
        {filters.region?<Link href={filterUrl(filters,{region:null,np:null},"#network-results")}
          aria-label={"Rimuovi filtro regione "+(europeNutsRegionName(filters.country||"",filters.region)||filters.region)}
          className="ui-action ui-action-secondary inline-flex min-h-8 items-center rounded-full px-2.5 font-semibold">
          {europeNutsRegionName(filters.country||"",filters.region)||filters.region} <span aria-hidden="true" className="ml-1">×</span>
        </Link>:null}
        <span className="text-[#52615b]">Mappa e risultati sincronizzati</span>
      </nav>:null}
      {specMode?<p role="status" className="mt-2 text-[11px] leading-5 text-[#52615b]" data-testid="network-spec-status">
        {directory.specLocked?"Ricerca per specifica disponibile nel Network Pro: lo scope tecnico dei profili (norme, gradi, misure) non è incluso nel Free.":
          "Specifica "+specSummary+": prima le aziende con scope tecnico pubblicato compatibile, poi quelle che non lo hanno dichiarato. Chi dichiara una norma, un grado o una misura diversi è escluso. La compatibilità dichiarata non è una conferma di disponibilità."}
        {directory.specIgnored?.length?" Non combinati con la specifica: "+directory.specIgnored.map(key=>({product:"prodotto",capability:"capability",market:"mercato",country:"Paese estero"} as const)[key]).join(", ")+".":""}
      </p>:directory.regionPublishedOnly?<p role="status" className="mt-2 text-[11px] leading-5 text-[#52615b]">
        {directory.geoInvalid?"Regione europea non riconosciuta. Seleziona una regione valida dai filtri. Nessuna ricerca nazionale è stata eseguita.":"Area "+(europeNutsRegionName(filters.country||"",filters.region||"")||filters.region)+" · risultati limitati a sedi pubblicate associate con codice NUTS 2024 o nome ufficiale. L'assenza di risultati non dimostra che non esistano aziende nella regione."}
      </p>:technicalOnly?<p role="status" className="mt-2 text-[11px] leading-5 text-[#52615b]">
        {directory.steelMode?
          "Priorità acciaio: ordinamento sull’intero Network per prove tecniche disponibili. Le fonti candidate sono indicative e non attestano acquisti di tubi, capacità produttiva, disponibilità o qualifica di fornitore.":
        directory.marketEvidence?
          "Mercato: include profili pubblicati e schede scoperte con fonte ufficiale. Settore indicativo non significa azienda verificata, acquirente confermato o capacità produttiva certificata.":
          "Filtri tecnici applicati ai soli profili con dati strutturati pubblicati. Le aziende censite senza attributi tecnici non sono incluse; non significa che non offrano questi prodotti o servizi."}
      </p>:null}
        <section id="network-results" aria-label="Risultati aziende" className="overflow-hidden rounded-2xl border border-[#d7e3dc] bg-white">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e8eeeb] px-3 py-2.5 sm:px-4">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h2 className="text-base font-semibold text-[#173f35]">
                {specMode?(directory.specExactTotal??0).toLocaleString("it-IT")+" compatibili"+
                  (directory.specUndeclaredTotal?" · "+directory.specUndeclaredTotal.toLocaleString("it-IT")+" da verificare":""):
                  knownTotals?companyCount.toLocaleString("it-IT")+" risultati":"Profili disponibili"}
              </h2>
              {!specMode&&knownTotals&&directory.discovered>0?<span className="text-xs text-[#52615b]">{directory.published.toLocaleString("it-IT")} pubblicate · {directory.discovered.toLocaleString("it-IT")} da confermare</span>:null}
              <span className="text-xs font-medium tabular-nums text-[#52615b]" data-testid="network-count-visible">
                {directory.items.length.toLocaleString("it-IT")} mostrate in questa pagina
              </span>
            </div>
            <div className="flex items-center gap-3">
              <span className="hidden text-[11px] text-[#52615b] xl:inline" title="Località pubblicate o provenienti da fonti consultabili; quelle indicative non equivalgono a una sede certificata">Località disponibili: {listedLocationCount}/{directory.items.length}</span>
              {pager("top")}
            </div>
          </div>
          <div className={"hidden gap-3 border-b border-[#e8eeeb] bg-[#f9fbfa] px-4 py-2 text-[10px] font-bold uppercase tracking-wider text-[#52615b] lg:grid "+COMPANY_COLUMNS}>
            <span>Azienda</span><span>Ruolo</span><span>Località</span><span className="lg:text-right">Connetti · Salva</span>
          </div>
      {directory.specLocked?<div className="px-4 py-9 text-center text-sm text-[#52615b]" data-testid="network-spec-locked">
          La ricerca per norma, grado e misure è inclusa nel Network Pro. Puoi continuare a cercare per nome, ruolo e regione.
          <div className="mt-3"><Link href="/network/pro" className="ui-action ui-action-secondary inline-flex min-h-10 items-center rounded-lg px-3 text-xs font-semibold">Scopri i moduli PRO</Link></div>
        </div>:
      directory.items.length?directory.items.map((company,index)=><Fragment key={company.id}>
          {index===firstUndeclared?<p className="border-b border-[#e8eeeb] bg-[#f9fbfa] px-4 py-2 text-[11px] font-semibold text-[#43524c]" data-testid="network-spec-undeclared-divider">
            Scope tecnico non dichiarato · aziende della filiera tubo da verificare direttamente
          </p>:null}
          <CompactCompanyRow company={company} capabilities={capabilityLabels[company.id]||[]} specMatch={directory.specMatches?.[company.id]}
            status={directory.recipientStatus?.[company.id]}
            emailReachable={directory.rfqChannel?.[company.id]==="email"&&!["available","connected"].includes(directory.recipientStatus?.[company.id]??"")}
            saved={savedIds.has(company.id)} returnTo={accessMode==="pro"&&canCompose?returnTo:undefined} canAct={canCompose}
            roleReason={!filters.q&&!filters.role&&!specMode&&!technicalOnly?networkRoleReason(company.roles,persona):null}
            selectable={canSelectRfq&&!company.discovery_status&&isRfqReachable(directory.recipientStatus?.[company.id],directory.rfqChannel?.[company.id])}/>
        </Fragment>):
        <div className="px-4 py-9 text-center text-sm text-[#52615b]">{specMode?"Nessuna azienda con scope tecnico compatibile o non dichiarato per "+specSummary+". Prova a togliere un criterio, ad esempio il grado o una misura.":
          directory.regionPublishedOnly?"Nessuna sede pubblicata mappata per questa selezione; la copertura geografica del Network è ancora parziale.":
          !knownTotals?"Non ci sono risultati disponibili in questa pagina. Alcune fonti sono temporaneamente indisponibili: riprova più tardi.":"Nessuna azienda trovata. Prova un altro nome o azzera i filtri."}</div>}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#e8eeeb] bg-[#f9fbfa] px-3 py-2 sm:px-4">
            <p className="max-w-2xl text-[11px] leading-5 text-[#52615b]">
              Profili da aziende registrate e da fonti pubbliche. Apri il profilo per fonti, verifiche e rivendicazione. Puoi connetterti con le aziende già attive sulla piattaforma.
              {directory.discoveryUnavailable?" Alcune aziende censite sono temporaneamente indisponibili.":""}
            </p>
            {directory.pages>1?pager("bottom"):null}
          </div>
        </section>
        {canSelectRfq?<NetworkRfqSelectionBar userId={userId} organizationId={organizationId} specSummary={specSummary||undefined} comparisons={comparable}/>:null}
      </div>
    </div>
    {/* Discovery and results lead; paid modules and country census stay discoverable afterward. */}
    <div className="mt-4 space-y-3" data-testid="network-discovery-secondary">
      <NetworkCountryTicker organizationId={organizationId} accessMode={accessMode} items={networkCountries}/>
      <NetworkProducersEntry country={filters.country||"IT"} context={{access:proAccess,role:filters.role,persona}}/>
    </div>
  </main>;
}

/** NET-AUDIT1.4 — every active filter as a removable chip (geography keeps its own row). */
function NetworkActiveFilters({filters,additionalFilters,specSummary}:{
  filters:CompactNetworkFilters;specSummary:string;
  additionalFilters?:Props["additionalFilters"];
}){
  const label=(list:{canonical_key:string;display_name:string}[]|undefined,key?:string)=>
    networkLabelIt(key,list?.find(item=>item.canonical_key===key)?.display_name);
  type Chip={key:string;text:string;remove:Record<string,string|null>};
  const specClear:Record<string,string|null>=Object.fromEntries(NETWORK_SPEC_PARAMS.map(key=>[key,null]));
  const candidates:(Chip|null)[]=[
    filters.q?{key:"q",text:"Nome: "+filters.q,remove:{q:null}}:null,
    filters.role?{key:"role",text:roles.find(item=>item.key===filters.role)?.label||filters.role,remove:{role:null}}:null,
    filters.product?{key:"product",text:label(additionalFilters?.products,filters.product),remove:{product:null}}:null,
    filters.capability?{key:"capability",text:label(additionalFilters?.capabilities,filters.capability),remove:{capability:null}}:null,
    filters.market?{key:"market",text:label(additionalFilters?.markets,filters.market),remove:{market:null}}:null,
    specSummary?{key:"spec",text:"Specifica: "+specSummary,remove:specClear}:null,
    filters.steel?{key:"steel",text:"Priorità acciaio",remove:{steel:null}}:null,
  ];
  const chips=candidates.filter((chip):chip is Chip=>chip!==null);
  if(!chips.length)return null;
  return <nav aria-label="Filtri attivi" data-testid="network-active-filters"
    className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-[#365a48]">
    <span className="font-semibold">Filtri attivi:</span>
    {chips.map(chip=><Link key={chip.key} href={filterUrl(filters,{...chip.remove,np:null},"#network-results")}
      aria-label={"Rimuovi filtro "+chip.text}
      className="ui-action ui-action-secondary inline-flex min-h-8 max-w-[260px] items-center rounded-full px-2.5 font-semibold">
      <span className="truncate">{chip.text}</span> <span aria-hidden="true" className="ml-1">×</span>
    </Link>)}
  </nav>;
}

/** NET-FILTERBAR2: concise guidance in one row; full explanation on demand. */
function NetworkSaveConnectGuide(){
  return <section aria-label="Salva e Connetti: la differenza" data-testid="network-save-connect-guide"
    className="min-w-0 rounded-xl border border-[#dce8e0] bg-white px-3 py-1.5">
    <details className="group min-w-0">
      <summary className="flex min-h-9 cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#3f5c4d] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#175640] [&::-webkit-details-marker]:hidden">
        <span className="inline-flex items-center gap-1.5">
          <StarIcon filled className="h-3.5 w-3.5 text-[#a06b13]"/>
          <strong className="text-[#173f35]">Salva</strong>
          <span>lista privata</span>
        </span>
        <span aria-hidden="true" className="hidden text-[#b4c9bb] sm:inline">·</span>
        <span className="inline-flex items-center gap-1.5">
          <UserPlusIcon className="h-3.5 w-3.5 text-[#175640]"/>
          <strong className="text-[#173f35]">Connetti</strong>
          <span>richiesta all’azienda</span>
        </span>
        <span className="ml-auto inline-flex shrink-0 items-center gap-1 font-semibold text-[#175640]">
          Come funziona?
          <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8"
            className="h-3.5 w-3.5 transition-transform group-open:rotate-180">
            <path d="m5 7.5 5 5 5-5" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
        </span>
      </summary>
      <div className="grid gap-2 border-t border-[#e3ebe5] py-2 text-xs leading-5 text-[#52615b] sm:grid-cols-2">
        <p><strong className="text-[#173f35]">Salva:</strong> aggiungi aziende alla tua lista privata. Le vedi solo tu e l’azienda non riceve nulla. Le ritrovi in <Link href="/network/saved" className="font-semibold text-[#175640] underline underline-offset-2">Salvate</Link>.</p>
        <p><strong className="text-[#173f35]">Connetti:</strong> invii all’azienda una richiesta motivata: può accettarla o rifiutarla. Possibile con le aziende già attive sulla piattaforma. Quelle accettate sono in <Link href="/network/connections" className="font-semibold text-[#175640] underline underline-offset-2">Connessioni</Link>.</p>
      </div>
    </details>
  </section>;
}
