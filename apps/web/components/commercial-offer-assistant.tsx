"use client";

import { useEffect, useState, type FormEvent } from "react";
import { answerOfferQuestion, offerQuestions, type AssistantScope } from "@/lib/commercial-offer-assistant";
import { offerKey, offerLabel, type CommercialOfferView } from "@/lib/commercial-offer-view";

type Inquiry = { question: string; scope: AssistantScope; reference: string | null };
const field = "mt-1 min-h-11 w-full min-w-0 rounded-lg border border-[#c6d5cd] bg-white px-2 py-2 text-sm text-[#203c30] focus-visible:outline-2 focus-visible:outline-[#21634e]";
const label = "min-w-0 text-xs font-semibold text-[#405e4b]";

/** Private comparison mode inside the existing RFQ conversation, outside the supplier composer.
 * This component never submits data to a provider, server action, storage or supplier.
 * The authorized view is refreshed by the existing server reader. Answers are derived afresh.
 */
export function CommercialOfferAssistant({ view }: { view: CommercialOfferView }) {
  const [ready, setReady] = useState(false);
  useEffect(() => { setReady(true); }, []);
  const [scope, setScope] = useState<AssistantScope>("material");
  const [reference, setReference] = useState("");
  const [question, setQuestion] = useState("");
  const [inquiry, setInquiry] = useState<Inquiry | null>(null);
  const serviceAllowed = view.serviceState === "selected" && Boolean(view.selectedRequestId) &&
    view.selectedRequestId === view.decision?.serviceRequestId;
  const side = scope === "service" ? (serviceAllowed ? view.decision?.service : null) : view.decision?.material;
  const offers = side?.status === "ready" ? side.offers : [];
  const answer = inquiry ? answerOfferQuestion(view, inquiry.question, inquiry.scope, inquiry.reference) : null;
  const canAsk = ready && Boolean(view.decision) && question.trim().length > 0 && question.length <= 240 &&
    (scope === "material" || serviceAllowed);
  function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canAsk) return;
    setInquiry({ question: question.trim(), scope, reference: reference || null });
  }
  return (
    <details className="min-w-0 border-b border-[#e4ebe6] bg-[#f7faf8] px-3 py-2 sm:px-5" data-testid="commercial-offer-assistant">
      <summary className="min-h-11 cursor-pointer py-3 text-xs font-bold text-[#214f3e] focus-visible:outline-2 focus-visible:outline-[#21634e]">Analisi privata offerte</summary>
      <div className="min-w-0 space-y-3 pb-3">
        <p className="text-xs leading-5 text-[#405e4b]">Interroga le offerte di questa RFQ. Analisi deterministica in sola lettura: non {"\u00e8"} un messaggio al fornitore e non esegue azioni.</p>
        {!view.decision ? <p className="text-xs text-[#51685a]">Confronto non disponibile. Aggiorna la richiesta.</p> : <form onSubmit={ask} data-assistant-ready={ready ? "true" : "false"} aria-busy={!ready} className="min-w-0">
          <fieldset disabled={!ready} className="min-w-0 space-y-2 border-0 p-0">
          <div className="grid min-w-0 gap-2 sm:grid-cols-2">
            <label className={label}>Ambito analisi
              <select aria-label="Ambito analisi" className={field} value={scope} onChange={event => {
                const next = event.target.value;
                if (next !== "material" && (next !== "service" || !serviceAllowed)) return;
                setScope(next); setReference(""); setInquiry(null);
              }}>
                <option value="material">Materiali</option>
                <option value="service" disabled={!serviceAllowed}>Lavorazioni{!serviceAllowed ? " (non selezionate)" : ""}</option>
              </select>
            </label>
            <label className={label}>Revisione da analizzare
              <select aria-label="Revisione da analizzare" className={field} value={reference} onChange={event => {
                setReference(event.target.value); setInquiry(null);
              }}>
                <option value="">Tutte le offerte</option>
                {offers.map(offer => <option key={offerKey(offer)} value={offerKey(offer)}>{offerLabel(offer)} - rev. {offer.revisionNo}{offer.advisory === "excluded" ? " (solo consultazione)" : ""}</option>)}
              </select>
              {offers.filter(offer=>offerKey(offer)===reference).map(offer=><span key={offerKey(offer)} className="mt-1 block break-words [overflow-wrap:anywhere] text-xs leading-5 text-[#405e4b]">{offerLabel(offer)} · Rev. {offer.revisionNo}</span>)}
            </label>
          </div>
          <label className={label}>Domande suggerite
            <select aria-label="Domande suggerite" className={field} value={offerQuestions.some(item => item.text === question) ? question : ""} onChange={event => { setQuestion(event.target.value); setInquiry(null); }}>
              <option value="">Scegli o scrivi una domanda</option>
              {offerQuestions.map(item => <option key={item.intent} value={item.text}>{item.text}</option>)}
            </select>
          </label>
          <div className="flex min-w-0 flex-wrap items-end gap-2">
            <label className={label + " flex-1"}>Domanda privata
              <input aria-label="Domanda privata" className={field} maxLength={240} value={question} onChange={event => { setQuestion(event.target.value); setInquiry(null); }} placeholder="Quale offerta costa meno?" />
            </label>
            <button type="submit" disabled={!canAsk} className="min-h-11 rounded-lg bg-[#21634e] px-3 py-2 text-xs font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#21634e] disabled:opacity-50">Analizza</button>
          </div>
          </fieldset>
        </form>}
        <div aria-live="polite" aria-atomic="true" className="min-w-0">
          {answer && <section data-testid="commercial-offer-assistant-answer" className="min-w-0 space-y-2 rounded-lg border border-[#dce6df] bg-white p-3">
            <h3 className="break-words text-sm font-bold text-[#173f35]">{answer.title}</h3>
            <div className="space-y-1 text-xs leading-5 text-[#405e4b]">{answer.details.map((detail, index) => <p key={index} className="break-words">{detail}</p>)}</div>
            {answer.sources.length > 0 && <div className="border-t border-[#e3ebe5] pt-2 text-xs text-[#405e4b]"><p className="font-semibold">Revisioni consultate</p>{answer.sources.map(source => <p key={source.key} className="break-words" data-testid="commercial-offer-assistant-source">{source.label}</p>)}</div>}
            <p className="text-[11px] text-[#51685a]">Dati valutati al {view.decision?.asOfDate ?? "-"} (UTC).</p>
            <a href="#commercial-offer-decision" className="inline-flex min-h-11 items-center text-xs font-semibold text-[#214f3e] underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-[#21634e]">Apri confronto completo</a>
          </section>}
        </div>
      </div>
    </details>
  );
}
