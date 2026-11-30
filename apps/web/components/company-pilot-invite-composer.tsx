"use client";

import { useState } from "react";

const LANDING_URL = "https://www.smartsteelsales.com/azienda?utm_source=email&utm_medium=pilot_invitation";

/**
 * Prepare an owner-approved invitation draft. Never writes the allowlist,
 * sends email, creates accounts or creates ownership proof.
 */
export function CompanyPilotInviteComposer() {
  const [email, setEmail] = useState("");
  const [allowlistConfirmed, setAllowlistConfirmed] = useState(false);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "unavailable">("idle");

  const normalized = email.trim().toLowerCase();
  const valid = normalized.length <= 254 &&
    /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(normalized);
  const subject = "Smart Steel Sales - Invito pilota al profilo aziendale";
  const body = [
    "Buongiorno,",
    "",
    "ti invitiamo a scoprire Smart Steel Sales, la piattaforma per la filiera dell'acciaio.",
    "Puoi verificare se la tua azienda e gia presente nel Network e richiedere gratuitamente la gestione del profilo.",
    "",
    "Apri: " + LANDING_URL,
    "Per il pilota utilizza esattamente questo indirizzo email: " + normalized,
    "",
    "La gestione del profilo e gratuita. L'accesso a Network PRO resta separato.",
    "La verifica del diritto di gestione viene effettuata dalla piattaforma.",
    "",
    "Smart Steel Sales",
    "hello@smartsteelsales.com",
  ].join("\n");
  const mailto = valid
    ? "mailto:" + encodeURIComponent(normalized) +
      "?subject=" + encodeURIComponent(subject) +
      "&body=" + encodeURIComponent(body)
    : "";

  async function copyEntry() {
    if (!valid) return;
    try {
      await navigator.clipboard.writeText(normalized);
      setCopyState("copied");
    } catch {
      setCopyState("unavailable");
    }
  }

  return (
    <div className="space-y-4">
      <label className="block text-sm font-semibold text-[#344a41]">
        Email aziendale da invitare
        <input
          type="email"
          value={email}
          maxLength={254}
          onChange={(event) => {
            setEmail(event.target.value);
            setAllowlistConfirmed(false);
            setCopyState("idle");
          }}
          placeholder="referente@azienda.it"
          autoComplete="off"
          className="mt-2 h-12 w-full rounded-xl border border-[#cbd9d1] bg-white px-4 text-sm text-[#173f35] outline-none focus:border-[#2d8164] focus:ring-4 focus:ring-[#e1efe8]"
        />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={!valid}
          onClick={copyEntry}
          className="inline-flex min-h-11 items-center rounded-xl border border-[#aacabd] bg-white px-4 text-xs font-bold text-[#174b39] hover:bg-[#f1f8f4] disabled:cursor-not-allowed disabled:opacity-40"
        >
          Copia email per allowlist
        </button>
        <span aria-live="polite" className="text-xs text-[#64786d]">
          {copyState === "copied" ? "Email copiata" :
           copyState === "unavailable" ? "Copia non disponibile: seleziona l'indirizzo nel campo" :
           "Nessuna modifica effettuata sul server"}
        </span>
      </div>
      <div className="rounded-2xl border border-[#e4d6ab] bg-[#fff9e9] p-4 text-xs leading-6 text-[#785c24]">
        <p className="font-bold">Abilitazione manuale obbligatoria</p>
        <p className="mt-1">
          Prima dell'invio, verifica l'azienda nel Network, l'autorizzazione al contatto e la corretta email.
          Aggiungi soltanto questa email alla configurazione server-side
          <code className="mx-1 rounded bg-white px-1 py-0.5">REGISTRATION_PILOT_ALLOWLIST</code>
          tramite il processo autorizzato; verifica che sia effettiva nell'ambiente di produzione.
          Questa pagina non puo aggiornare la allowlist.
        </p>
      </div>
      <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-[#d1dfd7] bg-[#f6faf8] p-4 text-xs leading-6 text-[#365445]">
        <input
          type="checkbox"
          checked={allowlistConfirmed}
          disabled={!valid}
          onChange={(event) => setAllowlistConfirmed(event.target.checked)}
          className="mt-1 h-4 w-4 accent-[#15513b]"
        />
        <span>
          Confermo che questa email e stata abilitata e verificata nell'ambiente effettivo,
          e che l'invio dell'invito e autorizzato.
        </span>
      </label>
      {valid && allowlistConfirmed ? (
        <a
          href={mailto}
          className="inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-[#164e3e] px-5 py-3 text-center text-sm font-bold text-white hover:bg-[#21654f] sm:w-auto"
        >
          Apri bozza email di invito
        </a>
      ) : (
        <button
          type="button"
          disabled
          className="inline-flex min-h-12 w-full items-center justify-center rounded-xl border border-[#aacabd] bg-[#e7eeea] px-5 py-3 text-center text-sm font-bold text-[#344b40] sm:w-auto"
        >
          Verifica la allowlist prima dell'invito
        </button>
      )}
      <p className="text-xs leading-5 text-[#6e7c75]">
        L'apertura della bozza non invia nessuna email e non registra un invito nel database.
        Nessuna richiesta viene approvata automaticamente.
      </p>
    </div>
  );
}
