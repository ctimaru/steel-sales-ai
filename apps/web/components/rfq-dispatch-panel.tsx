"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition } from "react";

import { defaultOfferDeadline, toDateTimeLocalValue } from "@/lib/distinta-defaults";
import {prepareTrustedBuyerRfqReview,confirmTrustedBuyerRfqReview,prepareCommercialBuyerRfqPreview} from "@/app/(workspace)/marketplace/rfq-hub/trusted-review-actions";
import type {TrustedStagingReview} from "@/lib/rfqh3-staging-review.server";
import type {TrustedCommercialPreview} from "@/lib/rfqh3-commercial-preview.server";
import {useCampaignUiBridge} from "./super-ai1-campaign-ui-context";

function CommercialPreviewDetails({preview,onClose}:{preview:TrustedCommercialPreview;onClose:()=>void}){
  return <section data-testid="rfq-commercial-preview" aria-label="Anteprima commerciale" className="mt-3 min-w-0 space-y-3 rounded-xl border border-[#bfd0c5] bg-[#f6faf7] p-3 text-xs text-[#173f35]">
    <h3 className="font-bold">Anteprima commerciale verificata</h3>
    <p className="leading-5">Solo lettura. Nessuna email sarà inviata, nessun link personale è stato generato.</p>
    {preview.recipients.map((recipient,index)=><details key={recipient.id} open={index===0?true:undefined} className="min-w-0 rounded-lg border border-[#d3e0d7] bg-white p-2.5">
      <summary className="min-h-10 cursor-pointer break-all font-semibold">{recipient.email}</summary>
      <p className="mt-1 break-words font-bold">{recipient.subject}</p>
      <pre className="mt-2 max-h-80 overflow-y-auto whitespace-pre-wrap break-words font-sans text-xs leading-5">{recipient.text}</pre>
    </details>)}
    <button type="button" onClick={onClose} className="min-h-10 w-full rounded-xl border border-[#bfd0c5] bg-white px-3 font-semibold">Chiudi anteprima</button>
  </section>;
}

function VerifiedReviewDetails({review}:{review:TrustedStagingReview}){
  return (
    <div data-testid="rfq-verified-review" className="mt-3 min-w-0 space-y-3 rounded-xl border border-[#bfd0c5] bg-[#f6faf7] p-3 text-xs text-[#173f35]">
      <div>
        <p className="font-bold">Revisione verificata dal server</p>
        <p className="mt-1 break-words leading-5 text-[#3f564a]">Versione {review.revision.slice(0,12)} · Valida fino alle {new Date(review.expiresAt).toLocaleTimeString("it-IT",{hour:"2-digit",minute:"2-digit"})}</p>
        <p className="mt-1 leading-5">Controlla il testo effettivo per ogni destinatario. I link personali sono oscurati nell’anteprima.</p>
      </div>
      {review.recipients.map((recipient,index)=>(
        <details key={recipient.id} open={index===0?true:undefined} className="min-w-0 rounded-lg border border-[#d3e0d7] bg-white p-2.5">
          <summary className="min-h-10 cursor-pointer break-all font-semibold">{recipient.email}</summary>
          <p className="mt-1 break-words font-bold">{recipient.subject}</p>
          <pre className="mt-2 max-h-80 overflow-y-auto whitespace-pre-wrap break-words font-sans text-xs leading-5 text-[#3f564a]">{recipient.text}</pre>
        </details>
      ))}
    </div>
  );
}

import {
  launchBuyerRfq,
  recordBuyerRfqRecipientReview,
  retryFailedBuyerRfq,
  sendBuyerRfqReminders,
} from "@/app/(workspace)/marketplace/rfq-hub/actions";

type SupplierState = {
  id: string;
  status: string;
  hasEmail: boolean;
  name: string | null;
  email: string | null;
  deliveryChannel: string | null;
};

export function RfqDispatchPanel({
  rfqId,
  campaignStatus,
  dueAt,
  buyerMessage,
  suppliers,
  canExecute = true,
  layout = "full",
  defaultMessage = null,
  editRecipientsHref = null,
  postSendHref = null,
  protectedTrustedReview = false,
  commercialPreviewOnly = false,
}: {
  rfqId: string;
  campaignStatus: string;
  dueAt: string | null;
  buyerMessage: string | null;
  suppliers: SupplierState[];
  canExecute?: boolean;
  /**
   * DISTINTA2D: «side» = compact step 3 in the right column of step 2. Same
   * flow and confirmation; fewer words, one column, fields only once at least
   * one recipient is chosen.
   */
  layout?: "full" | "side";
  /** DISTINTA-DEFAULTS1: pre-filled message when the RFQ has none yet (editable). */
  defaultMessage?: string | null;
  /** DISTINTA3B: link back to step 2 to change the recipients (step 3 only). */
  editRecipientsHref?: string | null;
  postSendHref?: string | null;
  /** Protected preview review, determined on the server. */
  protectedTrustedReview?: boolean;
  commercialPreviewOnly?: boolean;
}) {
  const router = useRouter();
  const bridge=useCampaignUiBridge();
  const register=bridge?.rfqId===rfqId?bridge.register:undefined;
  const publish=bridge?.rfqId===rfqId?bridge.publishDispatch:undefined;
  // Empty on the server: local time (and the default) are only known in the browser.
  const [deadline, setDeadline] = useState("");
  const [message, setMessage] = useState(buyerMessage?.trim() ? buyerMessage : (defaultMessage ?? ""));
  const [feedback, setFeedback] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmChecked, setConfirmChecked] = useState(false);
  const [trustedReview,setTrustedReview]=useState<TrustedStagingReview|null>(null);
  const [previewReady,setPreviewReady]=useState(false);
  const [previewResult,setPreviewResult]=useState<{scope:string;preview:TrustedCommercialPreview}|null>(null);
  const previewScope=JSON.stringify([rfqId,campaignStatus,canExecute,commercialPreviewOnly,deadline,message,
    suppliers.map(s=>[s.id,s.email,s.status,s.deliveryChannel,s.hasEmail])]);
  const activePreviewScope=useRef(previewScope);
  const previewEpoch=useRef(0);
  // A render/refresh cannot invalidate the response for an unchanged scope.
  // Synchronize changed scope before a browser interaction, not in a delayed effect.
  useLayoutEffect(()=>{
    if(activePreviewScope.current!==previewScope){
      activePreviewScope.current=previewScope;previewEpoch.current++;
      setPreviewResult(current=>current?.scope===previewScope?current:null);
    }
  },[previewScope]);
  useEffect(()=>{setPreviewReady(true);},[]);
  const commercialPreview=previewResult?.scope===previewScope&&commercialPreviewOnly&&canExecute
    ?previewResult.preview:null;
  function clearCommercialPreview(){previewEpoch.current++;setPreviewResult(null);}
  const launchLock = useRef(false);
  const reviewTrackedRef = useRef(false);
  const [launchPending, startLaunchTransition] = useTransition();
  const [retryPending, startRetryTransition] = useTransition();
  const [reminderPending, startReminderTransition] = useTransition();

  const isDraft = campaignStatus === "draft" || campaignStatus === "ready";
  useEffect(()=>{
    if(!register)return;
    return register(command=>{
      if(!isDraft||!canExecute||launchPending||command.kind==="search")return false;
      if(command.kind!=="message"&&command.kind!=="deadline")return false;
      if(command.kind==="deadline"){
        const due=new Date(command.value);
        if(!Number.isFinite(due.getTime())||due.getTime()<=Date.now())return false;
        setDeadline(command.value);
      }else setMessage(command.value);
      // Same local invalidation as the manual inputs. No review or dispatch call.
      setConfirmOpen(false);setConfirmChecked(false);setTrustedReview(null);
      previewEpoch.current++;setPreviewResult(null);setFeedback(null);
      return true;
    });
  },[register,isDraft,canExecute,launchPending]);
  useEffect(()=>{if(publish)publish({rfqId,message,deadline,busy:launchPending});},[publish,rfqId,message,deadline,launchPending]);

  // DISTINTA-DEFAULTS1: show the saved deadline in local time (it was shown as UTC),
  // or 3 working days ahead at 12:00 for a draft that has none yet.
  useEffect(() => {
    setDeadline((current) => {
      if (current) return current;
      if (dueAt) return toDateTimeLocalValue(new Date(dueAt));
      return isDraft ? toDateTimeLocalValue(defaultOfferDeadline()) : "";
    });
  }, [dueAt, isDraft]);
  const side = layout === "side" && isDraft;
  const missingEmail = suppliers.filter((supplier) => !supplier.hasEmail).length;
  const failed = suppliers.filter((supplier) => supplier.status === "failed").length;
  const reminderCandidates = suppliers.filter((supplier) =>
    ["sent", "delivered", "opened"].includes(supplier.status),
  ).length;

  const statusCounts = useMemo(() => {
    const counts = new Map<string, number>();
    suppliers.forEach((supplier) => {
      counts.set(supplier.status, (counts.get(supplier.status) ?? 0) + 1);
    });
    return Array.from(counts.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [suppliers]);

  function launch() {
    if (commercialPreviewOnly || !confirmOpen || !confirmChecked || !isDraft || !canExecute ||
        suppliers.length < 1 || missingEmail > 0 || launchLock.current) return;
    launchLock.current = true;
    setFeedback(null);
    startLaunchTransition(async () => {
      try {
        if(protectedTrustedReview){
          if(!trustedReview)throw Error("Missing verified review");
          const result=await confirmTrustedBuyerRfqReview(trustedReview.operationId,trustedReview.revision);
          setConfirmOpen(false);setConfirmChecked(false);setTrustedReview(null);
          setFeedback(result.ok?"RFQ accodata per il collaudo. Nessuna email inviata.":result.error);
          router.refresh();
          return;
        }
        const dueIso = deadline ? new Date(deadline).toISOString() : null;
        const result = await launchBuyerRfq({
          rfqId,
          dueAt: dueIso,
          buyerMessage: message,
          expectedSupplierIds: suppliers.map(supplier => supplier.id),
        });
        // The server returns counts only after launch persisted. Show the receipt
        // even when every recipient failed; pre-launch validation stays in the form.
        if (postSendHref && typeof result.failedCount === "number") {
          setConfirmOpen(false);
          setConfirmChecked(false);
          router.replace(postSendHref);
          return;
        }
        if (!result.ok) {
          setConfirmOpen(false);
          setConfirmChecked(false);
          setFeedback(result.error ?? "Invio RFQ non riuscito. Controlla i destinatari e riprova.");
          return;
        }
        setConfirmOpen(false);
        setConfirmChecked(false);
        setFeedback(
          "RFQ avviata: " + String(result.sentCount ?? 0) + " invii effettuati" +
          ((result.failedCount ?? 0) > 0 ? ", " + String(result.failedCount) + " falliti." : "."),
        );
        router.refresh();
      } catch {
        setConfirmOpen(false);
        setConfirmChecked(false);
        setFeedback("Impossibile verificare l'esito dell'invio. Controlla lo stato della RFQ prima di riprovare.");
        router.refresh();
      } finally {
        launchLock.current = false;
      }
    });
  }

  function reviewRecipients() {
    if (!isDraft || !canExecute || launchPending || suppliers.length < 1 || missingEmail > 0 || (commercialPreviewOnly && !previewReady)) return;
    setConfirmChecked(false);
    setFeedback(null);
    if(commercialPreviewOnly){
      setTrustedReview(null);setConfirmOpen(false);setPreviewResult(null);
      const epoch=++previewEpoch.current,scope=previewScope;
      startLaunchTransition(async()=>{
        try{
          const result=await prepareCommercialBuyerRfqPreview({rfqId,dueAt:deadline?new Date(deadline).toISOString():null,
            buyerMessage:message,expectedSupplierIds:suppliers.map(supplier=>supplier.id)});
          if(epoch!==previewEpoch.current||scope!==activePreviewScope.current)return;
          if(!result.ok){setFeedback(result.error);return;}
          setPreviewResult({scope,preview:result.preview});
        }catch{if(epoch===previewEpoch.current&&scope===activePreviewScope.current)setFeedback("Anteprima non disponibile. Aggiorna la RFQ. (TCI_PREVIEW_ACTION)");}
      });
      return;
    }
    if(protectedTrustedReview){
      setTrustedReview(null);setConfirmOpen(false);
      startLaunchTransition(async()=>{
        try{
          const result=await prepareTrustedBuyerRfqReview({rfqId,dueAt:deadline?new Date(deadline).toISOString():null,
            buyerMessage:message,expectedSupplierIds:suppliers.map(supplier=>supplier.id)});
          if(!result.ok){setFeedback(result.error);return;}
          setTrustedReview(result.review);setConfirmOpen(true);
        }catch{setFeedback("Revisione non disponibile. Aggiorna la RFQ.");}
      });
      return;
    }
    setConfirmOpen(true);
    if (!reviewTrackedRef.current) {
      reviewTrackedRef.current = true;
      void recordBuyerRfqRecipientReview(rfqId).catch(() => { /* Analytics must never block review. */ });
    }
  }

  function retry() {
    if(commercialPreviewOnly)return;
    setFeedback(null);
    startRetryTransition(async () => {
      const result = await retryFailedBuyerRfq(rfqId);
      if (!result.ok) {
        setFeedback(result.error ?? "Retry non riuscito.");
        return;
      }
      setFeedback(
        "Retry completato: " +
          String(result.sentCount ?? 0) +
          " inviati, " +
          String(result.failedCount ?? 0) +
          " ancora falliti.",
      );
      router.refresh();
    });
  }

  function remind() {
    if(commercialPreviewOnly)return;
    setFeedback(null);
    startReminderTransition(async () => {
      const result = await sendBuyerRfqReminders(rfqId);
      if (!result.ok) {
        setFeedback(result.error ?? "Promemoria non riuscito.");
        return;
      }

      setFeedback(
        "Promemoria: " +
          String(result.sentCount ?? 0) +
          " inviati, " +
          String(result.skippedCount ?? 0) +
          " non ancora eleggibili" +
          ((result.failedCount ?? 0) > 0
            ? ", " + String(result.failedCount) + " falliti."
            : "."),
      );
      router.refresh();
    });
  }

  // DISTINTA3B (founder request, 25 Nov 2026): step 3 «Invia» uses the same
  // layout as step 2 «A chi lo chiedi»: full-width two columns, the work (message
  // and deadline) on the left, recipients + the one primary action on the right.
  if (side) {
    const count = suppliers.length;
    const recipientsWord = count === 1 ? "destinatario" : "destinatari";
    const card = "min-w-0 rounded-2xl border border-[#bfd0c5] bg-white p-3 shadow-[0_1px_3px_rgba(15,46,35,0.08)] sm:p-4";
    return (
      <div data-testid="rfq-step3-layout" className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <section aria-labelledby="rfq-step3-title" className={card}>
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <h2 id="rfq-step3-title" className="text-base font-bold text-[#143f30]">Messaggio e scadenza</h2>
            <p className="text-[11px] text-[#3f564a]">Un&apos;email separata per fornitore. I prezzi target restano interni.</p>
          </div>
          {canExecute ? (
            <div className="mt-3 grid gap-3">
              <label className="text-xs font-semibold text-[#173f35] sm:max-w-xs">
                Scadenza offerta
                {/* aria-label: a pre-filled value inside the <label> would otherwise join the accessible name. */}
                <input
                  type="datetime-local"
                  aria-label="Scadenza offerta"
                  value={deadline}
                  disabled={(protectedTrustedReview || commercialPreviewOnly) && launchPending}
                  onChange={(event) => { setDeadline(event.target.value); setConfirmOpen(false); setConfirmChecked(false); setTrustedReview(null); clearCommercialPreview(); }}
                  className="mt-1.5 h-11 w-full rounded-xl border border-[#bfd0c5] bg-white px-3 text-sm text-[#1d2824] outline-none focus:border-[#175640] focus:ring-2 focus:ring-[#175640]/15"
                />
              </label>
              <label className="text-xs font-semibold text-[#173f35]">
                Messaggio ai fornitori
                <textarea
                  aria-label="Messaggio ai fornitori"
                  value={message}
                  disabled={(protectedTrustedReview || commercialPreviewOnly) && launchPending}
                  onChange={(event) => { setMessage(event.target.value); setConfirmOpen(false); setConfirmChecked(false); setTrustedReview(null); clearCommercialPreview(); }}
                  rows={10}
                  maxLength={4000}
                  placeholder="Es. Vi chiediamo la vostra migliore offerta e disponibilità."
                  className="mt-1.5 w-full resize-y rounded-xl border border-[#bfd0c5] bg-white px-3 py-2.5 text-sm leading-6 text-[#1d2824] outline-none focus:border-[#175640] focus:ring-2 focus:ring-[#175640]/15"
                />
              </label>
            </div>
          ) : (
            <p className="mt-3 rounded-xl border border-[#bfd0c5] bg-[#f6f9f7] px-3 py-2 text-xs font-semibold text-[#3f564a]">
              Modalità consultazione: l&apos;invio resta un&apos;azione dell&apos;owner RFQ.
            </p>
          )}
        </section>

        <aside aria-label="Destinatari e invio" className="min-w-0 space-y-3 lg:sticky lg:top-24">
          <section aria-label="Fornitori scelti" className={card}>
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-sm font-bold text-[#143f30]">
                Destinatari <span className="font-semibold text-[#4a6155]">· {count}</span>
              </h2>
              {editRecipientsHref ? (
                <Link href={editRecipientsHref} className="text-xs font-semibold !text-[#175640] underline underline-offset-2">
                  Modifica
                </Link>
              ) : null}
            </div>
            {count ? (
              <ul className="mt-2 max-h-56 space-y-1.5 overflow-y-auto">
                {suppliers.map((supplier, index) => (
                  <li key={supplier.id} className="rounded-lg bg-[#f5f9f6] px-2.5 py-1.5">
                    <span className="block truncate text-xs font-semibold text-[#173f35]">{supplier.name || "Fornitore " + String(index + 1)}</span>
                    <span className={"block truncate text-[10px] " + (supplier.email ? "text-[#3f564a]" : "font-semibold text-[#7b5e2b]")}>
                      {supplier.email || "Email mancante"}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-xs leading-5 text-[#3f564a]">Nessun destinatario: torna al passo 2 per sceglierli.</p>
            )}

            {missingEmail > 0 && canExecute ? (
              <p className="mt-3 rounded-lg border border-[#ead9c0] bg-[#fffaf1] px-3 py-2 text-[11px] font-semibold leading-4 text-[#7b5e2b]">
                {missingEmail === 1 ? "1 fornitore non ha" : String(missingEmail) + " fornitori non hanno"} un&apos;email utilizzabile: correggi i destinatari prima di inviare.
              </p>
            ) : null}

            {canExecute && !confirmOpen ? (
              <>
                <button
                  type="button"
                  onClick={reviewRecipients}
                  disabled={launchPending || count < 1 || missingEmail > 0 || (commercialPreviewOnly && !previewReady)}
                  className="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-[#175640] px-4 text-sm font-bold text-white hover:bg-[#104632] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {launchPending ? "Verifica in corso…" : commercialPreviewOnly ? "Apri anteprima commerciale" : "Controlla " + String(count) + " " + recipientsWord + " →"}
                </button>
                <p className="mt-2 text-[11px] leading-4 text-[#3f564a]">
                  {commercialPreviewOnly ? "Anteprima in sola lettura. Trasmissione disabilitata." : "Prima dell’invio controlli destinatari e indirizzi. Nulla parte senza la tua conferma."}
                </p>
              </>
            ) : null}

            {canExecute && confirmOpen && !commercialPreviewOnly ? (
              <div role="region" aria-label="Conferma finale invio RFQ"
                className="mt-3 rounded-xl border-2 border-[#174b3d] bg-white p-3">
                <h3 className="text-sm font-extrabold text-[#173f35]">
                  Conferma l&apos;invio a {count} {count === 1 ? "fornitore" : "fornitori"}
                </h3>
                <p className="mt-1 text-[11px] leading-4 text-[#3f564a]">
                  {protectedTrustedReview ? "Staging protetto: la conferma accoda solo una richiesta sintetica. Nessuna email sarà inviata." : "Partiranno email separate, una per indirizzo, con il link personale alla richiesta. Il Marketplace non verrà pubblicato e i prezzi target interni non saranno condivisi."}
                </p>
                <ul className="mt-2 max-h-48 space-y-1.5 overflow-y-auto rounded-lg border border-[#bfd0c5] bg-[#f9fbfa] p-2">
                  {suppliers.map((supplier, index) => (
                    <li key={supplier.id} className="min-w-0 border-b border-[#d3e0d7] pb-1.5 text-[11px] leading-4 last:border-0 last:pb-0">
                      <span className="block font-bold text-[#173f35]">{index + 1}. {supplier.name || "Fornitore"}</span>
                      <span className="block break-all text-[#3f564a]">{supplier.email || "Email mancante"}</span>
                    </li>
                  ))}
                </ul>
                <div className="mt-2 space-y-1 text-[11px] leading-4 text-[#3f564a]">
                  <p><strong>Canale effettivo:</strong> email individuali, non messaggio interno alla piattaforma.</p>
                  <p><strong>Scadenza offerta:</strong> {deadline ? new Date(deadline).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" }) : "non specificata"}</p>
                  <p><strong>Messaggio:</strong> {message.trim() ? "come scritto a sinistra" : "nessun messaggio aggiuntivo"}</p>
                </div>
                {protectedTrustedReview && trustedReview ? <VerifiedReviewDetails review={trustedReview}/> : null}
                <label className="mt-3 flex min-h-11 cursor-pointer items-start gap-2 rounded-lg bg-[#f0f8f3] p-2.5 text-[11px] font-semibold leading-4 text-[#173f35]">
                  <input type="checkbox" checked={confirmChecked} onChange={(event) => setConfirmChecked(event.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 accent-[#174b3d]" />
                  {protectedTrustedReview ? "Ho verificato materiali, destinatari e testo. Confermo solo l’accodamento di collaudo." : "Ho verificato destinatari e indirizzi. Confermo l’invio reale delle email."}
                </label>
                <button type="button" onClick={launch} disabled={!confirmChecked || launchPending || missingEmail > 0 || (protectedTrustedReview && !trustedReview)}
                  className="mt-2 inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-[#175640] px-4 text-sm font-bold text-white hover:bg-[#104632] disabled:cursor-not-allowed disabled:opacity-50">
                  {launchPending ? "Elaborazione…" : protectedTrustedReview ? "Conferma e accoda (collaudo)" : "Conferma e invia a " + String(count) + (count === 1 ? " fornitore" : " fornitori")}
                </button>
                <button type="button" onClick={() => { setConfirmOpen(false); setConfirmChecked(false); setTrustedReview(null); clearCommercialPreview(); }}
                  disabled={launchPending}
                  className="mt-2 inline-flex min-h-10 w-full items-center justify-center rounded-xl border border-[#bfd0c5] bg-white px-4 text-xs font-semibold text-[#174b3d] disabled:opacity-50">
                  Annulla, modifica la RFQ
                </button>
              </div>
            ) : null}

            {commercialPreviewOnly && commercialPreview ? <CommercialPreviewDetails preview={commercialPreview} onClose={()=>{clearCommercialPreview();}}/> : null}
            {feedback ? (
              <p role="status" className="mt-3 rounded-lg bg-[#f6f9f7] px-3 py-2 text-[11px] font-semibold leading-4 text-[#3f564a]">
                {feedback}
              </p>
            ) : null}
          </section>
        </aside>
      </div>
    );
  }

  return (
    <section className={side
      ? "rounded-2xl border border-[#bfd0c5] bg-white p-3 shadow-[0_1px_3px_rgba(15,46,35,0.08)] sm:p-4"
      : "rounded-3xl border border-[#bfd0c5] bg-[#f5faf8] p-5 sm:p-6"}>
      {side ? (
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-[#1a5144]">3 · Invia</p>
          <h2 className="mt-1 text-base font-bold text-[#0f2e23]">Invia la richiesta ai fornitori scelti</h2>
          <p className="mt-1 text-xs leading-5 text-[#3f564a]">
            Un&apos;email separata per fornitore, con link personale. I prezzi target restano interni.
          </p>
        </div>
      ) : (
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="max-w-2xl">
          <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#1a5144]">
            {isDraft ? "2 · Verifica e invia" : "Tracciamento inviti"}
          </p>
          <h2 className="mt-2 text-xl font-semibold text-[#1d2824]">
            {isDraft ? "Invia la richiesta ai fornitori scelti" : "Tracking inviti fornitori."}
          </h2>
          <p className="mt-2 text-sm leading-6 text-[#3f564a]">
            Ogni fornitore riceve un&apos;email separata con link personale. Gli altri destinatari non sono visibili.
            Il Target €/t e il Target €/m restano dati interni del buyer e non vengono inviati.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {statusCounts.map(([status, count]) => (
            <span
              key={status}
              className="rounded-full border border-[#bfd0c5] bg-white px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.08em] text-[#3f564a]"
            >
              {status} · {count}
            </span>
          ))}
        </div>
      </div>
      )}

      {isDraft && canExecute && !(side && suppliers.length === 0) ? (
        <div className={side
          ? "mt-3 grid gap-3 border-t border-[#d3e0d7] pt-3"
          : "mt-5 grid gap-4 border-t border-[#d3e0d7] pt-5 lg:grid-cols-[260px_1fr_auto] lg:items-end"}>
          <label className="text-xs font-semibold text-[#173f35]">
            Scadenza offerta
            {/* aria-label: a pre-filled value inside the <label> would otherwise join the accessible name. */}
            <input
              type="datetime-local"
              aria-label="Scadenza offerta"
              value={deadline}
                  disabled={(protectedTrustedReview || commercialPreviewOnly) && launchPending}
              onChange={(event) => { setDeadline(event.target.value); setConfirmOpen(false); setConfirmChecked(false); setTrustedReview(null); clearCommercialPreview(); }}
              className="mt-1.5 h-11 w-full rounded-xl border border-[#bfd0c5] bg-white px-3 text-sm text-[#1d2824] outline-none focus:border-[#438d7a]"
            />
          </label>

          <label className="text-xs font-semibold text-[#173f35]">
            Messaggio ai fornitori
            <textarea
              aria-label="Messaggio ai fornitori"
              value={message}
                  disabled={(protectedTrustedReview || commercialPreviewOnly) && launchPending}
              onChange={(event) => { setMessage(event.target.value); setConfirmOpen(false); setConfirmChecked(false); setTrustedReview(null); clearCommercialPreview(); }}
              rows={side ? 2 : 3}
              maxLength={4000}
              placeholder="Es. Vi chiediamo la vostra migliore offerta e disponibilità."
              className="mt-1.5 w-full rounded-xl border border-[#bfd0c5] bg-white px-3 py-2.5 text-sm text-[#1d2824] outline-none focus:border-[#438d7a]"
            />
          </label>

          <button
            type="button"
            onClick={reviewRecipients}
            disabled={launchPending || suppliers.length < 1 || missingEmail > 0 || (commercialPreviewOnly && !previewReady)}
            className="platform-primary inline-flex min-h-11 items-center justify-center rounded-xl px-5 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-50"
          >
            {launchPending
              ? "Verifica in corso…"
              : commercialPreviewOnly ? "Apri anteprima commerciale" : "Controlla " + String(suppliers.length) + (suppliers.length === 1 ? " destinatario →" : " destinatari →")}
          </button>
        </div>
      ) : null}

      {commercialPreviewOnly && commercialPreview ? <CommercialPreviewDetails preview={commercialPreview} onClose={()=>{clearCommercialPreview();}}/> : null}
      {isDraft && canExecute && confirmOpen && !commercialPreviewOnly ? (
        <div role="region" aria-label="Conferma finale invio RFQ"
          className="mt-4 rounded-2xl border-2 border-[#174b3d] bg-white p-4 sm:p-5">
          <h3 className="text-base font-extrabold text-[#173f35]">Conferma l&apos;invio a {suppliers.length} fornitori</h3>
          <p className="mt-1 text-xs leading-5 text-[#3f564a]">
            {protectedTrustedReview ? "Staging protetto: la conferma accoda solo una richiesta sintetica. Nessuna email sarà inviata." : "Partiranno email separate, una per indirizzo, con il link personale alla richiesta. Il Marketplace non verrà pubblicato e i prezzi target interni non saranno condivisi."}
          </p>
          <ul className="mt-3 max-h-60 space-y-2 overflow-y-auto rounded-xl border border-[#bfd0c5] bg-[#f9fbfa] p-3">
            {suppliers.map((supplier, index) => (
              <li key={supplier.id} className="flex min-w-0 flex-col gap-1 border-b border-[#d3e0d7] pb-2 text-xs last:border-0 last:pb-0 sm:flex-row sm:justify-between">
                <span className="font-bold text-[#173f35]">{index + 1}. {supplier.name || "Fornitore"}</span>
                <span className="break-all text-[#3f564a]">{supplier.email || "Email mancante"}</span>
              </li>
            ))}
          </ul>
          <div className="mt-3 space-y-1 text-xs leading-5 text-[#3f564a]">
            <p><strong>Canale effettivo:</strong> email individuali, non messaggio interno alla piattaforma.</p>
            <p><strong>Scadenza offerta:</strong> {deadline ? new Date(deadline).toLocaleString("it-IT") : "non specificata"}</p>
            <p><strong>Messaggio:</strong> {message.trim() || "Nessun messaggio aggiuntivo"}</p>
          </div>
          {protectedTrustedReview && trustedReview ? <VerifiedReviewDetails review={trustedReview}/> : null}
          <label className="mt-4 flex min-h-11 cursor-pointer items-start gap-2 rounded-lg bg-[#f0f8f3] p-3 text-xs font-semibold text-[#173f35]">
            <input type="checkbox" checked={confirmChecked} onChange={(event) => setConfirmChecked(event.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-[#174b3d]" />
            {protectedTrustedReview ? "Ho verificato materiali, destinatari e testo. Confermo solo l’accodamento di collaudo." : "Ho verificato destinatari e indirizzi. Confermo l’invio reale delle email."}
          </label>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={launch} disabled={!confirmChecked || launchPending || missingEmail > 0 || (protectedTrustedReview && !trustedReview)}
              className="platform-primary min-h-11 rounded-xl px-4 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-50">
              {launchPending ? "Elaborazione…" : protectedTrustedReview ? "Conferma e accoda (collaudo)" : "Conferma e invia a " + suppliers.length + " fornitori"}
            </button>
            <button type="button" onClick={() => { setConfirmOpen(false); setConfirmChecked(false); setTrustedReview(null); clearCommercialPreview(); }}
              disabled={launchPending} className="min-h-11 rounded-xl border border-[#bfd0c5] bg-white px-4 text-sm font-semibold text-[#174b3d] disabled:opacity-50">
              Annulla, modifica la RFQ
            </button>
          </div>
        </div>
      ) : null}

      {isDraft && canExecute && suppliers.length === 0 ? (
        <p role="status" className={side
          ? "mt-3 rounded-lg bg-[#f6f9f7] px-3 py-2 text-[11px] font-semibold leading-4 text-[#47675c]"
          : "mt-3 rounded-xl bg-white px-3 py-2 text-xs font-semibold text-[#47675c]"}>
          {side
            ? "Aggiungi almeno un destinatario: poi scrivi messaggio e scadenza. Nessuna email parte senza la tua conferma."
            : "Seleziona almeno un fornitore qui sopra prima dell\u2019invio. Nessuna email parte finché non premi «Invia RFQ»."}
        </p>
      ) : null}

      {missingEmail > 0 && isDraft && canExecute ? (
        <p className="mt-3 rounded-xl border border-[#ead9c0] bg-[#fffaf1] px-4 py-3 text-xs font-semibold text-[#7b5e2b]">
          {missingEmail} fornitore/i non hanno ancora un indirizzo email utilizzabile. RFQH3 blocca il launch finché tutti i destinatari non sono inviabili.
        </p>
      ) : null}

      {!isDraft && protectedTrustedReview ? <p role="status" className="mt-3 rounded-xl border border-[#bfd0c5] bg-white p-3 text-xs font-semibold text-[#173f35]">Staging protetto · nessuna trasmissione esterna attiva.</p> : null}
      {!isDraft && canExecute && !protectedTrustedReview ? (
        <div className="mt-5 flex flex-wrap gap-3 border-t border-[#d3e0d7] pt-5">
          {failed > 0 ? (
            <button
              type="button"
              onClick={retry}
              disabled={retryPending}
              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[#bfd0c5] bg-white px-5 text-sm font-bold text-[#173f35] disabled:opacity-50"
            >
              {retryPending ? "Retry in corso…" : "Riprova " + String(failed) + " invii falliti"}
            </button>
          ) : null}

          <button
            type="button"
            onClick={remind}
            disabled={reminderPending || reminderCandidates < 1}
            className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[#bfd0c5] bg-white px-5 text-sm font-bold text-[#173f35] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {reminderPending
              ? "Promemoria in corso…"
              : "Invia promemoria governato"}
          </button>

          <p className="w-full text-xs leading-5 text-[#4a6155]">
            I promemoria partono solo dopo 24 ore dall&apos;invio precedente, massimo 2 per fornitore.
            Risposte, decline, bounce e complaint vengono esclusi automaticamente.
          </p>
        </div>
      ) : null}

      {!canExecute ? (
        <p className="mt-4 rounded-xl border border-[#bfd0c5] bg-white px-4 py-3 text-xs font-semibold text-[#3f564a]">
          Modalità consultazione: launch, retry e reminder restano azioni dell&apos;owner RFQ.
        </p>
      ) : null}

      {feedback ? (
        <p className="mt-4 rounded-xl bg-white px-4 py-3 text-xs font-semibold text-[#3f564a]">
          {feedback}
        </p>
      ) : null}
    </section>
  );
}
