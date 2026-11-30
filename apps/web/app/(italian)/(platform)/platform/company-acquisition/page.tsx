import Link from "next/link";

import { CompanyPilotInviteComposer } from "@/components/company-pilot-invite-composer";
import {
  getAdminCompanyClaimQueue,
  type AdminCompanyClaimItem,
} from "@/lib/company-claims";
import {
  claimTriagePriority,
  registrationNetworkSignal,
  registrationTriagePriority,
} from "@/lib/company-acquisition-triage";
import {
  getRegistrationQueue,
  requirePlatformSuperadmin,
  type RegistrationQueueItem,
} from "@/lib/platform-admin";
import { registrationPilotGateActive } from "@/lib/registration-access";

export const dynamic = "force-dynamic";

const PENDING_REGISTRATION_STATUSES = new Set(["pending_review", "needs_information", "approved"]);
const OPEN_CLAIM_STATUSES = new Set(["requested", "under_review"]);

function registrationReason(item: RegistrationQueueItem) {
  if (item.identity_state === "controlled_conflict") return "Conflitto: risolvere la titolarita";
  if (item.matched_network_company_id) return "Profilo Network collegato: confermare i dati";
  if (registrationNetworkSignal(item) === "possible") return "Possibile azienda Network: confrontare le prove";
  return "Nessuna corrispondenza stabilita";
}

function registrationNextStep(item: RegistrationQueueItem) {
  if (item.application_status === "approved") return "Verifica l'attivazione";
  if (item.application_status === "needs_information") return "Attendi / controlla integrazione";
  return "Apri la decisione di review";
}

function claimNextStep(item: AdminCompanyClaimItem) {
  return item.proof_status === "verified"
    ? "Prova ownership verificata: valuta la decisione finale"
    : "Verifica la prova di ownership prima di decidere";
}

function hoursSince(date: string) {
  const parsed = Date.parse(date);
  return Number.isFinite(parsed) ? Math.max(0, Math.floor((Date.now() - parsed) / 3_600_000)) : null;
}

export default async function CompanyAcquisitionOperationsPage() {
  await requirePlatformSuperadmin();

  const [registrationResult, claimResult] = await Promise.allSettled([
    getRegistrationQueue(null, null),
    getAdminCompanyClaimQueue(null),
  ]);
  const registrations = registrationResult.status === "fulfilled" ? registrationResult.value : null;
  const claims = claimResult.status === "fulfilled" ? claimResult.value : null;
  const registrationReview = registrations?.applications
    .filter((item) => PENDING_REGISTRATION_STATUSES.has(item.application_status))
    .sort((a, b) => registrationTriagePriority(b) - registrationTriagePriority(a) || b.age_hours - a.age_hours)
    .slice(0, 8) ?? [];
  const claimReview = claims?.items
    .filter((item) => OPEN_CLAIM_STATUSES.has(item.status))
    .sort((a, b) => claimTriagePriority(b) - claimTriagePriority(a) ||
      Date.parse(a.requested_at) - Date.parse(b.requested_at))
    .slice(0, 8) ?? [];
  const pilotGate = registrationPilotGateActive();

  return (
    <main className="mx-auto max-w-7xl space-y-6 pb-16">
      <header className="rounded-[28px] bg-[#153d34] p-6 text-white sm:p-9">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#c5e0d4]">
            COMPANY-CLAIM1.B.2 · Operations
          </p>
          <Link href="/platform/product-analytics" className="text-xs font-semibold text-[#e2f1e9] underline underline-offset-4">
            Analytics acquisizione
          </Link>
        </div>
        <h1 className="mt-3 max-w-3xl text-3xl font-semibold tracking-tight sm:text-4xl">
          Acquisizione aziende, un percorso governato.
        </h1>
        <p className="mt-3 max-w-3xl text-sm leading-7 text-[#dbebe3]">
          Invita solo aziende appropriate, mantieni il pilota controllato e porta ogni domanda
          dalla verifica dell'identita alla gestione del proprio profilo. Nessun claim equivale
          a verifica aziendale o ad accesso Network PRO.
        </p>
        <div className="mt-6 flex flex-wrap gap-2">
          <span className="rounded-full border border-[#648b7a] bg-[#245447] px-3 py-1.5 text-xs font-semibold text-white">
            {pilotGate ? "Registrazione: su invito" : "Gate pilota non attivo"}
          </span>
          <span className="rounded-full border border-[#648b7a] bg-[#245447] px-3 py-1.5 text-xs font-semibold text-white">
            Accesso Platform Owner
          </span>
        </div>
      </header>

      <section aria-labelledby="operational-queues" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#1a5144]">Focus di oggi</p>
            <h2 id="operational-queues" className="mt-1 text-2xl font-semibold text-[#1d2824]">Code operative reali</h2>
          </div>
          <p className="max-w-md text-xs leading-5 text-[#64746c]">
            Priorita visiva orientativa: profili Network gia collegati o candidati e pratiche oltre 24 ore.
            Non modifica gli esiti delle verifiche.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          {([
            ["Registrazioni da revisionare", registrations?.summary.pending_review ?? null],
            ["Registrazioni da attivare", registrations?.summary.ready_activation ?? null],
            ["Claim aperti nella vista", claims ? claims.items.filter((item) => OPEN_CLAIM_STATUSES.has(item.status)).length : null],
          ] as const).map(([label, total]) => (
            <div key={label} className="rounded-2xl border border-[#dce6e0] bg-white p-5">
              <p className="text-3xl font-bold tabular-nums text-[#194e3a]">{total === null ? "—" : total.toLocaleString("it-IT")}</p>
              <p className="mt-2 text-sm font-semibold text-[#506258]">{label}</p>
            </div>
          ))}
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <section aria-labelledby="registration-triage" className="rounded-3xl border border-[#dce6e0] bg-white p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 id="registration-triage" className="text-lg font-semibold text-[#1d2824]">Registrazioni · Identita Network</h3>
              <Link href="/platform/registrations" className="text-xs font-bold text-[#176148] underline underline-offset-4">Coda completa</Link>
            </div>
            {registrations === null ? (
              <p role="status" className="mt-4 rounded-xl bg-[#fff7ed] p-4 text-sm text-[#84551b]">Coda non disponibile. Nessun valore zero ipotizzato.</p>
            ) : registrationReview.length === 0 ? (
              <p className="mt-4 rounded-xl bg-[#f5f8f6] p-4 text-sm text-[#66736e]">Nessuna pratica in attesa tra le {registrations.applications.length} caricate. La coda completa rimane la fonte per ulteriori pagine.</p>
            ) : (
              <ol className="mt-4 space-y-3">
                {registrationReview.map((item) => (
                  <li key={item.id} className="rounded-2xl border border-[#e0e9e3] bg-[#f9fbfa] p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <h4 className="max-w-sm break-words text-sm font-bold text-[#1e3830]">{item.trading_name || item.legal_name}</h4>
                      <span className="rounded-lg bg-[#e6f0eb] px-2 py-1 text-[10px] font-bold text-[#225640]">{item.application_status.replaceAll("_", " ")}</span>
                    </div>
                    <p className="mt-2 text-xs leading-5 text-[#576960]">{registrationReason(item)}</p>
                    <p className="mt-1 text-xs text-[#6a7971]">Prossimo passo: {registrationNextStep(item)} · In coda da {Math.round(item.age_hours)}h</p>
                    <Link href={`/platform/registrations/${item.id}`} className="mt-3 inline-flex min-h-10 items-center text-xs font-bold text-[#176148] underline underline-offset-4">
                      Apri pratica e verifica
                    </Link>
                  </li>
                ))}
              </ol>
            )}
          </section>

          <section aria-labelledby="claims-triage" className="rounded-3xl border border-[#dce6e0] bg-white p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 id="claims-triage" className="text-lg font-semibold text-[#1d2824]">Claim · Prova di ownership</h3>
              <Link href="/platform/company-claims" className="text-xs font-bold text-[#176148] underline underline-offset-4">Coda completa</Link>
            </div>
            {claims === null ? (
              <p role="status" className="mt-4 rounded-xl bg-[#fff7ed] p-4 text-sm text-[#84551b]">Claim non disponibili. Nessun valore zero ipotizzato.</p>
            ) : claimReview.length === 0 ? (
              <p className="mt-4 rounded-xl bg-[#f5f8f6] p-4 text-sm text-[#66736e]">Nessun claim aperto tra i {claims.items.length} caricati.</p>
            ) : (
              <ol className="mt-4 space-y-3">
                {claimReview.map((item) => (
                  <li key={item.claim_id} className="rounded-2xl border border-[#e0e9e3] bg-[#f9fbfa] p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <h4 className="max-w-sm break-words text-sm font-bold text-[#1e3830]">{item.company_legal_name}</h4>
                      <span className="rounded-lg bg-[#e6f0eb] px-2 py-1 text-[10px] font-bold text-[#225640]">{item.status.replaceAll("_", " ")}</span>
                    </div>
                    <p className="mt-2 text-xs leading-5 text-[#576960]">{claimNextStep(item)}</p>
                    <p className="mt-1 text-xs text-[#6a7971]">Organizzazione: {item.organization_name} · Prova: {item.proof_status} · Età: {hoursSince(item.requested_at) ?? "—"}h</p>
                    <Link href={`/platform/company-claims?status=${encodeURIComponent(item.status)}`} className="mt-3 inline-flex min-h-10 items-center text-xs font-bold text-[#176148] underline underline-offset-4">
                      Apri claim e valuta
                    </Link>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
        <p className="text-xs leading-5 text-[#6a7971]">
          I reader esistenti restituiscono fino a 200 registrazioni e 150 claim: queste liste mostrano
          soltanto le prime otto pratiche prioritarie tra quelle caricate. Il conteggio delle pratiche
          non sostituisce un audit globale quando la coda supera il limite.
        </p>
      </section>

      <section aria-labelledby="invitation-operations" className="grid gap-5 rounded-3xl border border-[#dce6e0] bg-white p-5 lg:grid-cols-[1fr_1.05fr] lg:p-7">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#1a5144]">Canale di crescita controllato</p>
          <h2 id="invitation-operations" className="mt-2 text-2xl font-semibold text-[#1d2824]">Prepara il prossimo invito</h2>
          <p className="mt-3 text-sm leading-7 text-[#586b61]">
            Dai priorita a produttori, commercianti e carpenterie gia censite. Prima di scrivere
            al referente, controlla il profilo pubblicato, il dominio e l'eventuale ownership gia attiva.
            Un dominio condiviso non identifica da solo una societa.
          </p>
          <ol className="mt-5 space-y-3 text-sm leading-6 text-[#455a4f]">
            <li><strong>01 · Identita.</strong> Controlla la scheda nella console Network e il canale di contatto consentito.</li>
            <li><strong>02 · Accesso.</strong> Abilita la singola email con la configurazione server, senza aprire il pilot gate.</li>
            <li><strong>03 · Invito.</strong> Prepara una mail personale. Il destinatario cerca la propria azienda e completa il percorso esistente.</li>
            <li><strong>04 · Attivazione.</strong> Segui registrazione, prova ownership e primo aggiornamento del profilo.</li>
          </ol>
          <Link href="/platform/company-discovery" className="mt-5 inline-flex min-h-11 items-center rounded-xl border border-[#c7d9cf] bg-[#f5faf7] px-4 text-xs font-bold text-[#1a5144] hover:bg-[#e8f4ed]">
            Apri la console aziende
          </Link>
        </div>
        <div className="rounded-2xl border border-[#dbe8e0] bg-[#f7faf8] p-5">
          {pilotGate ? (
            <CompanyPilotInviteComposer />
          ) : (
            <p role="status" className="rounded-xl border border-[#c8dcd1] bg-white p-4 text-sm leading-6 text-[#3e604f]">
              Il gate pilota non risulta attivo. Non inviare inviti che promettono una registrazione
              riservata: verifica prima le condizioni legali e la configurazione dell'ambiente.
            </p>
          )}
        </div>
      </section>

      <section className="rounded-2xl border border-[#dce6e0] bg-[#f5f8f6] p-5 text-xs leading-6 text-[#5b7165]">
        <strong className="text-[#244f3e]">Obiettivo operativo interno:</strong> prima valutazione
        delle pratiche entro 24 ore, senza promessa pubblica di SLA. Richiesta invito, account creato,
        pratica inviata, claim approvato e profilo aggiornato sono eventi diversi. Questa pagina
        non approva, invia email o concede Network PRO.
      </section>
    </main>
  );
}
