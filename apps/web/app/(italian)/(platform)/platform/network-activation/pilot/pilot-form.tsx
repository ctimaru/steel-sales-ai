"use client";

import { useActionState } from "react";
import { PendingSubmitButton } from "@/components/pending-submit-button";
import { PILOT_CONFIRMATION, type PilotActionState } from "@/lib/super-ai1-production-pilot-grant";
import { activateProductionPilot } from "./actions";

const initialState: PilotActionState = { status: "idle", message: "" };

export function PilotGrantForm({ scope }: { scope: string }) {
  const [state, action, pending] = useActionState(activateProductionPilot, initialState);
  if (state.status === "success") return (
    <section role="status" className="space-y-2 rounded-xl border border-[#bfd9c9] bg-[#eff8f2] p-4 text-sm text-[#173f35]">
      <p className="font-semibold">{state.message}</p>
      <p className="break-all">Ricevuta: {state.eventId}</p>
      <p>Scadenza UTC: {state.expiresAt}</p>
      <p>Il motore V1 non è stato attivato da questa operazione.</p>
    </section>
  );
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="scope" value={scope} />
      <label className="block space-y-2 text-sm font-semibold text-[#173f35]">
        <span>Per confermare, scrivi {PILOT_CONFIRMATION}</span>
        <input name="confirmation" required autoComplete="off" disabled={pending}
          className="block min-h-11 w-full rounded-xl border border-[#bfd0c5] bg-white px-3 text-[#173f35] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#175640]" />
      </label>
      {state.status === "error" ? <p role="alert" className="rounded-xl border border-[#e6c4b8] bg-[#fdf1ec] p-3 text-sm text-[#9a3412]">{state.message}</p> : null}
      <PendingSubmitButton disabled={pending} pendingLabel="Registrazione in corso…"
        className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[#175640] px-5 py-2 text-sm font-bold text-white hover:bg-[#104632] disabled:opacity-60">
        Concedi Produttori Italia per 30 giorni
      </PendingSubmitButton>
      <p className="text-xs leading-5 text-[#52615b]">Operazione una tantum. Non ripetere una concessione già registrata: la chiave di idempotenza non consente di prolungarla.</p>
    </form>
  );
}
