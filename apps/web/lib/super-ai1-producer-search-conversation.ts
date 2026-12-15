import type { CoverageLocale } from "./super-ai1-chat-coverage-input";
import type { ExploratorySearchResult } from "./super-ai1-knowledge-retrieval";
import type { IntegratedCoverageResult } from "./super-ai1-integrated-coverage";

/** Present the accepted search response, not an invented supplier match.
 * No new reader, inferred stock, supplier eligibility, write or model call.
 * The caller first checks the current request/revision and successful read.
 */
type SearchReadback =
  | { kind: "exploratory"; result: ExploratorySearchResult }
  | { kind: "documented"; result: IntegratedCoverageResult };
type Lead = { id: string; name: string; score: number; reason: string };

export function producerSearchConversation(
  readback: SearchReadback, country: string, locale: CoverageLocale, canBroaden = false,
  alternatives?:{excludeCompanyIds:readonly string[];fresh?:true},
): {reply:string;offerBroaderSearch:boolean} {
  const it = locale === "it";
  const tr = (a: string, b: string) => it ? a : b;
  const region = new Intl.DisplayNames([it ? "it" : "en"], { type: "region" }).of(country) ?? country;
  const companies = new Map<string, Lead>();
  const add = (id: string, name: string | null, score: number, reason: string) => {
    if (!name?.trim()) return;
    const previous = companies.get(id);
    if (!previous || score > previous.score) companies.set(id, { id, name, score, reason });
  };
  let directoryHasResults = false;
  let partial = false;
  const broader=readback.kind==="exploratory"&&readback.result.discoveryScope==="broader";
  if (readback.kind === "exploratory") {
    const rank = {
      dimension_observed: 4, range_axes_observed: 3, range_outer_observed: 2,
      technical_clues: 1, outside_observed_range: 0, directory_only: 0,
    };
    const reasons = {
      dimension_observed:tr("misura riportata separatamente","size reported separately"),
      range_axes_observed:tr("dimensioni e spessore nelle gamme pubblicate","dimensions and wall in reported ranges"),
      range_outer_observed:tr("dimensioni esterne in gamma, spessore da verificare","outer dimensions in range; wall to check"),
      technical_clues:tr("alcuni dati tecnici pertinenti","some relevant technical data"),
      outside_observed_range:"",directory_only:"",
    };
    for (const line of readback.result.lines) {
      directoryHasResults ||= line.totalDirectoryCandidates > 0;
      partial ||= line.hasMore || line.claimsAtLimit || line.catalogsAtLimit;
      for (const p of line.producers) add(p.companyId,p.name,rank[p.level],reasons[p.level]);
    }
  } else {
    const result = readback.result;
    directoryHasResults = result.lookups.some(l => l.status === "ready" && l.totalDirectoryCandidates > 0);
    partial = result.lookups.some(l => l.status !== "ready" || l.hasMore || l.claimsAtLimit || l.catalogsAtLimit)
      || Boolean(result.reasoning?.search?.notSearchedBudget || result.reasoning?.search?.unavailable);
    const rank = {
      all_lines_exact_documented: 4, all_lines_exact_or_range: 3,
      all_lines_candidate_evidence: 2, partial_evidence: 1,
      no_matching_evidence: 0, conflicting: 0,
    };
    const reasons = {
      all_lines_exact_documented:tr("specifiche documentate per tutte le righe","documented specifications for every line"),
      all_lines_exact_or_range:tr("misure documentate o in gamma","documented or in-range sizes"),
      all_lines_candidate_evidence:tr("dati tecnici parziali su tutte le righe","partial technical data for every line"),
      partial_evidence:tr("dati pertinenti per parte della Distinta","relevant data for part of the bill"),
      no_matching_evidence:"",conflicting:"",
    };
    for (const p of result.reasoning?.supplierCoverage ?? []) {
      const assessment = result.assessments.find(a => a.companyId === p.companyId);
      add(p.companyId,p.name,assessment?rank[assessment.status]:0,assessment?reasons[assessment.status]:"");
    }
  }
  const observed = [...companies.values()];
  const leads = observed.filter(p => p.score > 0)
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  if(alternatives){
    const others=leads.filter(p=>!alternatives.excludeCompanyIds.includes(p.id));
    const partialNote=partial?tr(" La ricerca è parziale."," The search is partial."):"";
    const next=alternatives.fresh&&!broader&&country==="IT"&&!partial
      ?tr(" Puoi chiedermi di ampliare la ricerca in Italia oppure controllare i tuoi contatti."," You can ask me to broaden the search in Italy or check your contacts.")
      :tr(" Possiamo cercare in un altro Paese incluso nel tuo accesso o controllare i tuoi contatti."," We can search another country included in your access or check your contacts.");
    const refreshed=alternatives.fresh?tr("Ho aggiornato la ricerca in "+region+(broader?", mantenendo la ricerca più ampia. ":". "),"I refreshed the search in "+region+(broader?", keeping the broader scope. ":". ")):"";
    if(!others.length)return {offerBroaderSearch:false,reply:refreshed+tr("Non ho altri produttori da suggerire sulla base dei dati consultati per questa Distinta.","I don't have other producers to suggest from the results checked for this bill.")+partialNote+next};
    const names=new Intl.ListFormat([locale],{style:"long",type:"conjunction"}).format(others.slice(0,3).map(p=>p.name+" ("+p.reason+")"));
    return {offerBroaderSearch:false,reply:refreshed+(alternatives.fresh?tr("Verificherei ","I'd look at "):tr("Tra i produttori già consultati, verificherei ","Among the producers already checked, I'd look at "))+names+tr(". La compatibilità completa, la disponibilità e i contatti restano da verificare.",". Full compatibility, availability and contacts still need to be checked.")+partialNote};
  }
  const names = new Intl.ListFormat([locale], { style: "long", type: "conjunction" })
    .format(leads.slice(0,3).map(p=>p.name+" ("+p.reason+")"));
  const count = observed.length;
  const limited = partial ? tr(" La ricerca è parziale.", " The search is partial.") : "";
  // Do not propose widening a failed/partial read. Only a new explicit user
  // turn can request the additional bounded search. Italy has the existing
  // documented filter; other territories already use their scoped directory.
  const offerBroaderSearch=canBroaden&&country==="IT"&&!broader&&!partial&&!leads.length;
  const followUp=offerBroaderSearch
    ?tr(" Vuoi che allarghi la ricerca ai produttori italiani che non hanno ancora documentato questa norma, senza cambiare la Distinta?",
        " Would you like me to include Italian producers without a documented record of this standard, keeping your bill unchanged?")
    :tr(" Possiamo verificare un produttore che conosci o cercare in un altro Paese incluso nel tuo accesso.",
        " We can check a producer you know or search another country included in your access.");
  const finish=(message:string):{reply:string;offerBroaderSearch:boolean}=>({reply:message,offerBroaderSearch});
  if (!count && !directoryHasResults) {
    return finish(tr(
      "Non ho trovato produttori nei risultati consultati in " + region + " per la tua Distinta. Questo non significa che non ce ne siano.",
      "I couldn't find producers in the results I checked in " + region + " for your bill. That doesn't mean there aren't any.",
    ) + limited + followUp);
  }
  if (!count) {
    return finish(tr(
      "Ho consultato i risultati in " + region + ", ma non ho informazioni sufficienti per indicarti un produttore.",
      "I checked results in " + region + ", but don't have enough information to name a producer.",
    ) + limited + followUp);
  }
  if (!leads.length) {
    // A name in a directory or an out-of-range entry is not a recommendation.
    return finish(tr(
      "Ho consultato " + count + (count===1?" produttore":" produttori") + " in " + region + ", ma non ho riscontri sufficienti per consigliartene uno.",
      "I reviewed " + count + (count===1?" producer":" producers") + " in " + region + ", but don't have enough information to recommend one.",
    ) + limited + followUp);
  }
  const intro=broader?tr(
    "Ho ampliato la ricerca in " + region + ": " + leads.length + (leads.length===1?" produttore presenta":" produttori presentano") + " indicazioni utili, su " + count + " consultati.",
    "I broadened the search in " + region + ": " + leads.length + (leads.length===1?" producer has":" producers have") + " useful clues out of " + count + " reviewed.",
  ):tr(
    "Ho trovato " + count + (count === 1 ? " produttore" : " produttori") + " da valutare in " + region + ".",
    "I found " + count + (count === 1 ? " producer" : " producers") + " to review in " + region + ".",
  );
  return finish(intro + tr(
    " Inizierei a verificare " + names + ". La compatibilità completa e la disponibilità restano da confermare.",
    " I'd start by checking " + names + ". The full specification and availability still need confirmation.",
  ) + (broader?tr(" La norma e il grado richiesti non sono stati modificati."," Your requested standard and grade are unchanged."):"") + limited + tr(
    " Possiamo verificare i contatti prima di preparare la richiesta d'offerta.",
    " We can check contact eligibility before preparing the request for quotation.",
  ));
}
