import type { CoverageLocale } from "./super-ai1-chat-coverage-input";
import type { ExploratorySearchResult } from "./super-ai1-knowledge-retrieval";
import type { IntegratedCoverageResult } from "./super-ai1-integrated-coverage";

/** Presentation of the same accepted search response shown in the document.
 * No new reader, inferred stock, supplier eligibility, write or model call.
 * The caller must first check the current request/revision and successful read.
 */
type SearchReadback =
  | { kind: "exploratory"; result: ExploratorySearchResult }
  | { kind: "documented"; result: IntegratedCoverageResult };
type Lead = { id: string; name: string; score: number };

export function producerSearchConversation(
  readback: SearchReadback, country: string, locale: CoverageLocale,
): string {
  const it = locale === "it";
  const tr = (a: string, b: string) => it ? a : b;
  const region = new Intl.DisplayNames([it ? "it" : "en"], { type: "region" }).of(country) ?? country;
  const companies = new Map<string, Lead>();
  const add = (id: string, name: string | null, score: number) => {
    if (!name?.trim()) return;
    const previous = companies.get(id);
    if (!previous || score > previous.score) companies.set(id, { id, name, score });
  };
  let directoryHasResults = false;
  let partial = false;
  if (readback.kind === "exploratory") {
    const rank = {
      dimension_observed: 4, range_axes_observed: 3, range_outer_observed: 2,
      technical_clues: 1, outside_observed_range: 0, directory_only: 0,
    };
    for (const line of readback.result.lines) {
      directoryHasResults ||= line.totalDirectoryCandidates > 0;
      partial ||= line.hasMore || line.claimsAtLimit || line.catalogsAtLimit;
      for (const p of line.producers) add(p.companyId, p.name, rank[p.level]);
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
    for (const p of result.reasoning?.supplierCoverage ?? []) {
      const assessment = result.assessments.find(a => a.companyId === p.companyId);
      add(p.companyId, p.name, assessment ? rank[assessment.status] : 0);
    }
  }
  const observed = [...companies.values()];
  const leads = observed.filter(p => p.score > 0)
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  const names = new Intl.ListFormat([locale], { style: "long", type: "conjunction" })
    .format((leads.length ? leads : observed).slice(0, 3).map(p => p.name));
  const count = observed.length;
  const limited = partial
    ? tr(" La ricerca è parziale.", " The search is partial.") : "";
  if (!count && !directoryHasResults) {
    return tr(
      "Non ho trovato produttori nei risultati consultati in " + region + " per la tua Distinta. Questo non significa che non ce ne siano.",
      "I couldn't find producers in the results I checked in " + region + " for your bill. That doesn't mean there aren't any.",
    ) + limited + tr(" Vuoi verificare un produttore che conosci?", " Would you like to check a producer you know?");
  }
  if (!count) {
    return tr(
      "Ho consultato i risultati in " + region + ", ma non ho informazioni sufficienti per indicarti un produttore.",
      "I checked results in " + region + ", but don't have enough information to name a producer.",
    ) + limited + tr(" Vuoi verificare un'azienda che conosci?", " Would you like to check a company you know?");
  }
  const intro = tr(
    "Ho trovato " + count + (count === 1 ? " produttore" : " produttori") + " da valutare in " + region + ".",
    "I found " + count + (count === 1 ? " producer" : " producers") + " to review in " + region + ".",
  );
  if (!leads.length) {
    return intro + tr(
      " Tra i nomi emersi: " + names + ". Non ho però elementi sufficienti per confermare che lavorino i tubi richiesti.",
      " Names in the results include " + names + ". I don't have enough information to confirm that they make the requested tubes.",
    ) + limited + tr(" Vuoi approfondire un'azienda?", " Would you like to look into one of these companies?");
  }
  return intro + tr(
    " Inizierei a verificare " + names + ": ci sono indicazioni tecniche utili, ma compatibilità completa e disponibilità restano da confermare.",
    " I'd start by checking " + names + ": there are useful technical clues, but the full specification and availability still need confirmation.",
  ) + limited + tr(
    " Vuoi che verifichiamo quali puoi contattare?",
    " Would you like to check which ones you can contact?",
  );
}
