import "server-only";

import {getNetworkCountryPage,getNetworkBrowsePage,getNetworkDiscoveredMarketPage,getNetworkSteelRelevancePage,getFreeNetworkViewerRole, type FreeCompany, type NetworkBrowsePage} from "@/lib/network-free";
import {parseNetworkPage} from "@/components/network-pagination";
import {activeNetworkPersona,validNetworkPersona} from "@/lib/network-role-discovery";
import type {NetworkCompanyRole} from "@/lib/network-experience";
import {searchNetwork} from "@/lib/network";
import {withCompactGeoEvidence} from "@/lib/network-compact-geo";
import {isSupportedNetworkCountry} from "@/lib/network-eu-countries";
import {europeRegionForCountry} from "@/lib/network-eu-regions";
import {getEuropeRegionalSearch} from "@/lib/network-europe-regional";
import {getPublishedCapabilityLabels} from "@/lib/network-compact-capabilities";
import {getNetworkRecipientReadiness,type RecipientReadinessStatus} from "@/lib/network-recipient-readiness";
import {getNetworkRfqReachability,type RfqChannel} from "@/lib/network-rfq-reachability";
import {getSavedNetworkCompanyIds} from "@/lib/network-saved-set";
import {getNetworkSpecPage,type SpecMatch} from "@/lib/network-spec-search";
import {NETWORK_SPEC_PARAMS,hasSpecCriteria,normalizeSpecFilters,specFiltersToParams,type NetworkSpecFilters} from "@/lib/network-spec-filters";

/** NET-UX COMPACT1: one honest, stable server-side pagination across BOTH feeds.
 * Keep each existing RLS/entitlement-gated source and its original provenance.
 * NET-AUDIT1.4: 18 companies per page (was 6: 85 pages for 510 companies).
 * 18 is the largest window every source accepts (M6 pages, steel ranking and
 * Europe search cap at 18; browse/geo/capability/spec reads cap at 24), so
 * pages align with M6 windows and no new SQL is needed.
 */
export const COMPACT_NETWORK_PAGE_SIZE=18;
export type CompactNetworkFilters={
  q?:string;role?:string;region?:string;persona?:string;np?:string;
  product?:string;capability?:string;market?:string;country?:string;steel?:string;
  // NET-AUDIT1.1 technical spec (URL strings; see lib/network-spec-filters.ts).
  std?:string;grade?:string;shape?:string;od?:string;wt?:string;side?:string;
  side2?:string;stock?:string;
};
export type CompactNetworkPage={
  items:FreeCompany[];total:number;published:number;discovered:number;
  page:number;pages:number;first:number;last:number;discoveryUnavailable:boolean;
  technicalOnly?:boolean;marketEvidence?:boolean;steelMode?:boolean;steelEvidenceTotal?:number;capabilityLabels?:Record<string,string[]>;
  geoInvalid?:boolean;regionPublishedOnly?:boolean;
  /** NET-AUDIT1.1: rows ranked by published technical scope. */
  specMode?:boolean;specLocked?:boolean;spec?:NetworkSpecFilters;
  specExactTotal?:number;specUndeclaredTotal?:number;specMatches?:Record<string,SpecMatch>;
  /** Filters that cannot be combined with a spec search and were not applied. */
  specIgnored?:("product"|"capability"|"market"|"country")[];
  /** NET-AUDIT1.3: contactability of each listed company (absent if unavailable). */
  recipientStatus?:Record<string,RecipientReadinessStatus>;
  /** NET-CONTACT1: platform / email / none, Pro only (paid guard in SQL). */
  rfqChannel?:Record<string,RfqChannel>;
  /** NET-UX LOT1B: companies on this page already in the user's private list. */
  savedIds?:string[];
  viewerRole?:NetworkCompanyRole|null;
};
/** Normalize URL-originated geographic facets before any Free/Pro data query.
 * Region names here belong to Italy; never combine them with a foreign country.
 */
export function normalizeCompactGeoFilters(filters:CompactNetworkFilters):CompactNetworkFilters{
  const requested=filters.country?.trim().toUpperCase();
  const legacyCountries=["IT","DE","FR","ES","US","GB","CH"];
  const country=requested&&(legacyCountries.includes(requested)||isSupportedNetworkCountry(requested))?requested:undefined;
  // NET-AUDIT1.1: spec values are re-serialized from validated numbers/codes only.
  const rest:CompactNetworkFilters={...filters};
  for(const key of NETWORK_SPEC_PARAMS)delete rest[key];
  const spec=specFiltersToParams(normalizeSpecFilters(filters));
  return {...rest,...spec,country,persona:validNetworkPersona(filters.persona)??undefined,region:country&&country!=="IT"?filters.region?.trim().toUpperCase():filters.region};
}

export type SourceWindow={start:number;end:number};

export function compactSourceWindows(offset:number,count:number,published:number,discovered:number){
  const end=Math.min(offset+count,published+discovered);
  return {
    published:{start:Math.min(offset,published),end:Math.min(end,published)},
    discovered:{start:Math.max(0,offset-published),end:Math.min(discovered,Math.max(0,end-published))},
  };
}

async function sourceSlice(
  org:string,access:"free"|"pro",source:"published"|"unconfirmed",
  filters:CompactNetworkFilters,initial:NetworkBrowsePage,window:SourceWindow,
):Promise<FreeCompany[]> {
  if(window.end<=window.start)return [];
  const size=Math.max(1,initial.page_size);
  const beginPage=Math.floor(window.start/size)+1;
  const endPage=Math.floor((window.end-1)/size)+1;
  const pieces=await Promise.all(Array.from({length:endPage-beginPage+1},async(_,index)=>{
    const num=beginPage+index;
    const page=num===1?initial:await getNetworkBrowsePage(org,access,source,{
      q:filters.q,role:filters.role,region:filters.region,persona:filters.persona,page:num,
    });
    const start=Math.max(window.start,num===1?0:(num-1)*size);
    const end=Math.min(window.end,num*size);
    return page.items.slice(start-(num-1)*size,end-(num-1)*size);
  }));
  return pieces.flat();
}

/** NET-AUDIT1.2: every list page carries capability labels for the exact
 * companies shown, read from published facilities (same source as the
 * profile). Paths that already return M6 labels keep them unchanged.
 */
export async function getCompactNetworkPage(
  organizationId:string,access:"free"|"pro",filters:CompactNetworkFilters,
):Promise<CompactNetworkPage>{
  const viewerRole=await getFreeNetworkViewerRole(organizationId).catch(()=>null);
  const persona=activeNetworkPersona(filters.persona,viewerRole);
  // Only the existing server browse RPC receives the persona; explicit technical,
  // steel and country ordering remain unchanged. Never re-sort a page locally.
  const page=await buildCompactNetworkPage(organizationId,access,{...filters,persona:persona??undefined});
  const ids=page.items.map(company=>company.id);
  // NET-AUDIT1.3: same SQL-bound readiness used by connections; never optimistic.
  const readiness=getNetworkRecipientReadiness(organizationId,ids).catch(()=>undefined);
  const [capabilityLabels,readinessMap,rfqChannel,savedIds]=await Promise.all([
    page.capabilityLabels?Promise.resolve(page.capabilityLabels):getPublishedCapabilityLabels(ids),
    readiness,
    // NET-CONTACT1: companies with a reviewed public company email can receive RFQs too.
    access==="pro"&&ids.length
      ?readiness.then(map=>getNetworkRfqReachability(organizationId,ids,map))
        .then(map=>Object.fromEntries(map) as Record<string,RfqChannel>).catch(()=>undefined)
      :Promise.resolve(undefined),
    getSavedNetworkCompanyIds(organizationId,ids).catch(()=>[] as string[]),
  ]);
  const recipientStatus=readinessMap?Object.fromEntries(readinessMap) as Record<string,RecipientReadinessStatus>:undefined;
  return {...page,capabilityLabels,recipientStatus,rfqChannel,savedIds,viewerRole};
}

async function buildCompactNetworkPage(
  organizationId:string,access:"free"|"pro",filters:CompactNetworkFilters,
):Promise<CompactNetworkPage>{
  filters=normalizeCompactGeoFilters(filters);
  const spec=normalizeSpecFilters(filters);
  if(hasSpecCriteria(spec))return specCompactPage(organizationId,access,filters,spec);
  if(filters.country&&filters.country!=="IT"&&filters.region){
    const region=europeRegionForCountry(filters.country,filters.region);
    if(!region)return {
      items:[],total:0,published:0,discovered:0,page:1,pages:1,first:0,last:0,
      discoveryUnavailable:false,technicalOnly:true,geoInvalid:true,regionPublishedOnly:true,
    };
    const requestedPage=parseNetworkPage(filters.np);
    const initial=await getEuropeRegionalSearch(organizationId,access,filters,requestedPage,COMPACT_NETWORK_PAGE_SIZE);
    const total=Math.max(0,initial.total);
    const pages=Math.max(1,Math.ceil(total/COMPACT_NETWORK_PAGE_SIZE));
    const page=Math.min(requestedPage,pages);
    const actual=page===requestedPage?initial:
      await getEuropeRegionalSearch(organizationId,access,filters,page,COMPACT_NETWORK_PAGE_SIZE);
    return {
      items:actual.items,total,published:total,discovered:0,page,pages,
      first:total?(page-1)*COMPACT_NETWORK_PAGE_SIZE+1:0,
      last:Math.min(page*COMPACT_NETWORK_PAGE_SIZE,total),
      discoveryUnavailable:false,technicalOnly:true,regionPublishedOnly:true,
      capabilityLabels:Object.fromEntries(actual.items.map(company=>[
        company.id,(company.capabilities||[]).map(cap=>cap.name),
      ])),
    };
  }
  // DATA1B.4: intentional opt-in ranking; do not ignore technical facets.
  // Full source ordering is computed in SQL before limit/offset, not in the browser.
  const steelMode=filters.steel==="1" && !filters.product && !filters.capability &&
    !filters.market && (!filters.country || filters.country==="IT");
  if(steelMode){
    const requestedPage=parseNetworkPage(filters.np);
    const first=await getNetworkSteelRelevancePage(organizationId,access,{
      q:filters.q,role:filters.role,region:filters.region,offset:0,limit:COMPACT_NETWORK_PAGE_SIZE,
    });
    const pages=Math.max(1,Math.ceil(first.total/COMPACT_NETWORK_PAGE_SIZE));
    const page=Math.min(requestedPage,pages);
    const offset=(page-1)*COMPACT_NETWORK_PAGE_SIZE;
    const selected=page===1?first:await getNetworkSteelRelevancePage(organizationId,access,{
      q:filters.q,role:filters.role,region:filters.region,offset,limit:COMPACT_NETWORK_PAGE_SIZE,
    });
    return {items:selected.items,total:selected.total,published:selected.published,
      discovered:selected.discovered,page,pages,
      first:selected.total?offset+1:0,last:Math.min(offset+COMPACT_NETWORK_PAGE_SIZE,selected.total),
      discoveryUnavailable:false,technicalOnly:true,steelMode:true,steelEvidenceTotal:selected.evidenceTotal};
  }
  const technicalOnly=Boolean(filters.product||filters.capability||filters.market||
    (filters.country && filters.country.toUpperCase()!=="IT"));
  // DATA1C: a market-only search spans BOTH published and sourced provisional
  // companies. The exact legacy product/capability combinations still use the
  // canonical technical finder, to avoid silently dropping technical constraints.
  const sectorSearch=Boolean(filters.market && !filters.product && !filters.capability &&
    (!filters.country || filters.country==="IT"));
  if(sectorSearch && filters.market){
    // Preserve per-org authorization before both SQL evidence and M6 search.
    await getNetworkBrowsePage(organizationId,access,"published",{
      q:filters.q,role:filters.role,region:filters.region,persona:filters.persona,page:1,
    });
    const [publishedFirst,discoveredFirst]=await Promise.all([
      searchNetwork({query:filters.q,role:filters.role,region:filters.region,
        market:filters.market,country:"IT",page:1}),
      getNetworkDiscoveredMarketPage(organizationId,access,{
        market:filters.market,q:filters.q,role:filters.role,region:filters.region,
        offset:0,limit:1,
      }).catch(()=>null),
    ]);
    const publishedCount=Math.max(0,publishedFirst.total);
    const discoveredCount=discoveredFirst?.total??0;
    const total=publishedCount+discoveredCount;
    const pages=Math.max(1,Math.ceil(total/COMPACT_NETWORK_PAGE_SIZE));
    const page=Math.min(parseNetworkPage(filters.np),pages);
    const offset=(page-1)*COMPACT_NETWORK_PAGE_SIZE;
    const windows=compactSourceWindows(offset,COMPACT_NETWORK_PAGE_SIZE,publishedCount,discoveredCount);
    const publishedOffset=windows.published.start;
    const m6Page=Math.floor(publishedOffset/18)+1;
    const canonical=m6Page===1?publishedFirst:
      await searchNetwork({query:filters.q,role:filters.role,region:filters.region,
        market:filters.market,country:"IT",page:m6Page});
    const start=publishedOffset%18;
    const take=windows.published.end-windows.published.start;
    const selected=take>0?canonical.items.slice(start,start+take):[];
    const publishedItems:FreeCompany[]=selected.map(company=>({
      id:company.id,legal_name:company.legal_name,trading_name:company.trading_name,
      country_code:company.country_code,website_url:company.website_url,
      claimed_status:company.claimed_status,verification_status:company.verification_status,
      roles:company.roles,products:company.products.map(product=>product.name),
      location:null,
    }));
    const provisionalTake=windows.discovered.end-windows.discovered.start;
    const provisional=provisionalTake>0 && discoveredFirst?
      await getNetworkDiscoveredMarketPage(organizationId,access,{
        market:filters.market,q:filters.q,role:filters.role,region:filters.region,
        offset:windows.discovered.start,limit:provisionalTake,
      }).catch(()=>null):null;
    return {
      items:await withCompactGeoEvidence(organizationId,access,[
        ...publishedItems,...(provisional?.items||[]),
      ]),
      total,published:publishedCount,discovered:discoveredCount,page,pages,
      first:total?offset+1:0,last:Math.min(offset+COMPACT_NETWORK_PAGE_SIZE,total),
      discoveryUnavailable:!discoveredFirst||(provisionalTake>0&&!provisional),
      technicalOnly:true,marketEvidence:true,
      capabilityLabels:Object.fromEntries(selected.map(company=>[
        company.id,company.capabilities.map(x=>x.name),
      ])),
    };
  }
  // NET-UX-FILTERS3: foreign-country browsing must use the same authorized
  // Free/Pro security boundary as the Network banner. The M6 SQL-invoker
  // search sees restrictive Pro RLS and returns 0 to legitimate Free viewers.
  // Country results are canonical published companies; do not invent rows from
  // aggregated ticker totals.
  if(filters.country && filters.country!=="IT"){
    const requestedPage=parseNetworkPage(filters.np);
    const first=await getNetworkCountryPage(organizationId,access,{
      country:filters.country,q:filters.q,role:filters.role,
      product:filters.product,capability:filters.capability,market:filters.market,
      page:requestedPage,
    });
    const total=first.total;
    const pages=Math.max(1,Math.ceil(total/COMPACT_NETWORK_PAGE_SIZE));
    const page=Math.min(requestedPage,pages);
    const selected=page===requestedPage?first:await getNetworkCountryPage(organizationId,access,{
      country:filters.country!,q:filters.q,role:filters.role,
      product:filters.product,capability:filters.capability,market:filters.market,page,
    });
    return {
      items:selected.items,total,published:total,discovered:0,page,pages,
      first:total?(page-1)*COMPACT_NETWORK_PAGE_SIZE+1:0,
      last:Math.min(page*COMPACT_NETWORK_PAGE_SIZE,total),
      discoveryUnavailable:false,
      technicalOnly:Boolean(filters.product||filters.capability||filters.market),
    };
  }
  if(technicalOnly){
    // Keep the Free/Pro tenant access guard before querying published technical data.
    // M6 exposes published structured company attributes, not unverified discoveries.
    await getNetworkBrowsePage(organizationId,access,"published",{
      q:filters.q,role:filters.role,region:filters.region,persona:filters.persona,page:1,
    });
    const requestedPage=parseNetworkPage(filters.np);
    const technicalPage=Math.floor(((requestedPage-1)*COMPACT_NETWORK_PAGE_SIZE)/18)+1;
    const data=await searchNetwork({
      query:filters.q,role:filters.role,region:filters.region,
      product:filters.product,capability:filters.capability,market:filters.market,
      country:filters.country,page:technicalPage,
    });
    const total=Math.max(0,data.total);
    const pages=Math.max(1,Math.ceil(total/COMPACT_NETWORK_PAGE_SIZE));
    const page=Math.min(requestedPage,pages);
    // If a stale URL was beyond the last page, fetch its valid final M6 window.
    const m6Page=Math.floor(((page-1)*COMPACT_NETWORK_PAGE_SIZE)/18)+1;
    const resolved=m6Page===technicalPage?data:await searchNetwork({
      query:filters.q,role:filters.role,region:filters.region,
      product:filters.product,capability:filters.capability,market:filters.market,
      country:filters.country,page:m6Page,
    });
    const startIndex=((page-1)*COMPACT_NETWORK_PAGE_SIZE)%18;
    const selected=resolved.items.slice(startIndex,startIndex+COMPACT_NETWORK_PAGE_SIZE);
    const items=selected.map(company=>({
        id:company.id,legal_name:company.legal_name,trading_name:company.trading_name,
        country_code:company.country_code,website_url:company.website_url,
        claimed_status:company.claimed_status,verification_status:company.verification_status,
        roles:company.roles,products:company.products.map(product=>product.name),
        location:null,
      }));
    return {
      items:await withCompactGeoEvidence(organizationId,access,items),
      total,published:total,discovered:0,page,pages,
      first:total?(page-1)*COMPACT_NETWORK_PAGE_SIZE+1:0,
      last:Math.min(page*COMPACT_NETWORK_PAGE_SIZE,total),
      discoveryUnavailable:false,technicalOnly:true,
      capabilityLabels:Object.fromEntries(selected.map(company=>[company.id,company.capabilities.map(x=>x.name)])),
    };
  }
  const sourceFilters={q:filters.q,role:filters.role,region:filters.region,persona:filters.persona,page:1};
  const [published,discovered]=await Promise.all([
    getNetworkBrowsePage(organizationId,access,"published",sourceFilters),
    getNetworkBrowsePage(organizationId,access,"unconfirmed",sourceFilters).catch(()=>null),
  ]);
  const publishedCount=published.total;
  const discoveredCount=discovered?.total??0;
  const total=publishedCount+discoveredCount;
  const pages=Math.max(1,Math.ceil(total/COMPACT_NETWORK_PAGE_SIZE));
  const page=Math.min(parseNetworkPage(filters.np),pages);
  const offset=(page-1)*COMPACT_NETWORK_PAGE_SIZE;
  const windows=compactSourceWindows(offset,COMPACT_NETWORK_PAGE_SIZE,publishedCount,discoveredCount);
  const [publishedItems,discoveredItems]=await Promise.all([
    sourceSlice(organizationId,access,"published",filters,published,windows.published),
    discovered ? sourceSlice(organizationId,access,"unconfirmed",filters,discovered,windows.discovered):Promise.resolve([]),
  ]);
  return {
    items:await withCompactGeoEvidence(organizationId,access,[...publishedItems,...discoveredItems]),
    total,published:publishedCount,discovered:discoveredCount,
    page,pages,first:total?offset+1:0,last:Math.min(offset+COMPACT_NETWORK_PAGE_SIZE,total),
    discoveryUnavailable:!discovered,
  };
}

/** NET-AUDIT1.1 — spec search page. Product scope is part of the paid Network
 * boundary (PA1.3), so Free returns an explicit locked state and no rows.
 * Product/capability/market and foreign-country filters are not combined with
 * a spec search: they are reported back as ignored, never silently dropped.
 */
async function specCompactPage(
  organizationId:string,access:"free"|"pro",filters:CompactNetworkFilters,spec:NetworkSpecFilters,
):Promise<CompactNetworkPage>{
  const specIgnored=(["product","capability","market"] as const).filter(key=>Boolean(filters[key]));
  const ignored:CompactNetworkPage["specIgnored"]=[...specIgnored,
    ...(filters.country&&filters.country!=="IT"?["country" as const]:[])];
  const base={published:0,discovered:0,discoveryUnavailable:false,technicalOnly:true,
    specMode:true,spec,specIgnored:ignored};
  if(access!=="pro")return {...base,items:[],total:0,page:1,pages:1,first:0,last:0,
    specLocked:true,specExactTotal:0,specUndeclaredTotal:0};
  const region=filters.country&&filters.country!=="IT"?undefined:filters.region;
  const requestedPage=parseNetworkPage(filters.np);
  const first=await getNetworkSpecPage(organizationId,spec,{q:filters.q,role:filters.role,region},
    (requestedPage-1)*COMPACT_NETWORK_PAGE_SIZE,COMPACT_NETWORK_PAGE_SIZE);
  const pages=Math.max(1,Math.ceil(first.total/COMPACT_NETWORK_PAGE_SIZE));
  const page=Math.min(requestedPage,pages);
  // A stale URL beyond the last page falls back to the last valid window.
  const selected=page===requestedPage?first:await getNetworkSpecPage(organizationId,spec,
    {q:filters.q,role:filters.role,region},(page-1)*COMPACT_NETWORK_PAGE_SIZE,COMPACT_NETWORK_PAGE_SIZE);
  const specMatches=Object.fromEntries(selected.items.map(item=>[item.id,item.spec_match]));
  const items:FreeCompany[]=selected.items.map(item=>{
    const company:FreeCompany&{spec_match?:SpecMatch}={...item};
    delete company.spec_match;
    return company;
  });
  return {...base,
    items:await withCompactGeoEvidence(organizationId,access,items),
    total:selected.total,published:selected.total,page,pages,
    first:selected.total?(page-1)*COMPACT_NETWORK_PAGE_SIZE+1:0,
    last:Math.min(page*COMPACT_NETWORK_PAGE_SIZE,selected.total),
    specExactTotal:selected.exactTotal,specUndeclaredTotal:selected.undeclaredTotal,specMatches,
  };
}
