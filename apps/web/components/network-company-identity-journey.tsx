import Link from "next/link";
import { NetworkActivationCta } from "@/components/network-activation-cta";
import { PublicCompanyLookup } from "@/components/public-company-lookup";
import { companyDataRequestHref, resolveCompanyIdentityJourney } from "@/lib/company-identity-journey";

/** One compact, server-derived identity journey in both Network readers.
 * Ownership, verification, reporting and commercial entitlements are separate. */
export function NetworkCompanyIdentityJourney({
  companyId, companyName, countryCode, organizationId, provisional,
  isWorkspaceAdmin, claimedStatus, claim,
}: {
  companyId: string; companyName: string; countryCode?: string | null;
  organizationId: string; provisional: boolean; isWorkspaceAdmin: boolean;
  claimedStatus: string; claim: unknown;
}) {
  const state = resolveCompanyIdentityJourney({
    companyId, organizationId, provisional, isWorkspaceAdmin, claimedStatus, claim,
  });
  const reportHref = companyDataRequestHref(companyName, countryCode);
  // Retain the existing own-claim proof feedback only for the validated review state.
  const proofStatus = state === "review" && claim && typeof claim === "object" && "proof_status" in claim
    ? claim.proof_status : null;
  const title = state === "manage" ? "Gestisci la tua azienda"
    : state === "review" ? "Claim in verifica"
    : state === "source" ? "Profilo da fonti pubbliche"
    : state === "request" || state === "admin_required" ? "Rappresenti questa azienda?"
    : "Informazioni aziendali";
  const explanation = state === "manage"
    ? "Aggiorna i dati dichiarati dalla tua azienda. Claim e verifica restano distinti."
    : state === "review" ? (proofStatus === "verified" ? "Ownership verificata · in attesa di approvazione."
      : proofStatus === "rejected" ? "Prova di rappresentanza non accettata · serve revisione."
      : "Legame con l’azienda da verificare. La gestione sarà disponibile dopo l’approvazione.")
    : state === "source" ? (isWorkspaceAdmin ? "Cerca un profilo pubblicato oppure segnala i dati da verificare. Nessuna assegnazione automatica." : "Chiedi a un amministratore di verificare l’identità oppure segnala i dati. Nessuna assegnazione automatica.")
    : state === "request" ? "Richiedi gratuitamente la gestione. Verifichiamo il tuo legame con l’azienda."
    : state === "admin_required" ? "Per richiedere la gestione rivolgiti a un amministratore del tuo workspace."
    : state === "unavailable" ? "Lo stato della gestione non è disponibile. Nessun accesso viene attribuito."
    : "La gestione è riservata all’organizzazione autorizzata. Puoi comunque segnalare dati da correggere.";
  const linkClass = "inline-flex min-h-10 items-center justify-center rounded-lg border border-[#bdd6c3] bg-white px-3 text-xs font-semibold text-[#205840] hover:bg-[#eff7f1] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#276a4d]";
  return (
    <section id="network-owner-claim-journey" data-testid="network-owner-claim-journey"
      aria-label="Gestione e correzione del profilo" data-identity-journey={state}
      className="mt-3 min-w-0 rounded-xl border border-[#dce6e0] bg-[#f3f6f4] px-3 py-2.5">
      <div data-testid={state === "request" || state === "admin_required" ? "network-unclaimed-company-claim" : undefined}
        className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-[#173f35]">{title}</p>
          <p className="mt-0.5 text-xs leading-5 text-[#52615b]">{explanation}</p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {state === "request" ? <NetworkActivationCta mode="published"
            companyId={companyId} companyName={companyName} source="network_profile" compact /> : null}
          {state === "manage" ? <Link href="/network/manage" className="inline-flex min-h-10 items-center justify-center rounded-lg bg-[#1a5144] px-3 text-xs font-semibold text-white hover:bg-[#226657] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#276a4d]">Gestisci profilo</Link> : null}
          <Link href={reportHref} className={linkClass} data-testid="network-company-data-report">Segnala dati</Link>
        </div>
      </div>
      {state === "source" && isWorkspaceAdmin ? (
        <details className="mt-2 border-t border-[#dce6e0] pt-1" data-testid="network-source-claim-lookup">
          <summary className="flex min-h-10 cursor-pointer items-center text-xs font-semibold text-[#175640] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#276a4d]">
            Cerca il profilo pubblicato
          </summary>
          <p className="mb-2 text-xs leading-5 text-[#52615b]">Verifica ragione sociale e Partita IVA prima di selezionare il risultato corretto. Se non lo trovi, usa la segnalazione: la scheda da fonti pubbliche non può essere rivendicata direttamente.</p>
          <PublicCompanyLookup bare initialQuery={companyName} showNetworkNote={false}
            notFoundHref={reportHref} notFoundLabel="Segnala l'identità aziendale" />
        </details>
      ) : null}
    </section>
  );
}
