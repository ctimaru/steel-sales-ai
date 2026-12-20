"use client";

import { useActionState, useId } from "react";

import { applyNegotiationLogAction } from "@/app/(italian)/(workspace)/commercial/cycle2d-actions";
import type { CycleActionState } from "@/app/(italian)/(workspace)/commercial/cycle-actions";

import premium from "./commercial-deals-desk.module.css";

const idle: CycleActionState = { status: "idle", message: "" };

export function CommercialNegotiationNoteForm({ rfqId }: { rfqId: string }) {
  const [noteState, noteAction, notePending] = useActionState(applyNegotiationLogAction, idle);
  const [counterState, counterAction, counterPending] = useActionState(applyNegotiationLogAction, idle);
  const noteMsgId = useId();
  const counterMsgId = useId();

  return (
    <div className="mt-5 grid gap-4 sm:grid-cols-2" data-testid="commercial-negotiation-forms">
      <form action={noteAction} aria-busy={notePending} className={"p-3 sm:p-3.5 " + premium.formCard}>
        <input type="hidden" name="rfq_id" value={rfqId} />
        <input type="hidden" name="entry_kind" value="note" />
        <label className="text-xs font-semibold text-[#3d6b52]" htmlFor={"neg-note-" + rfqId}>
          Nota interna
        </label>
        <textarea
          id={"neg-note-" + rfqId}
          name="note"
          required
          maxLength={500}
          rows={3}
          className="mt-1.5 w-full rounded-lg border border-[#c9dccf] bg-[#fbfcfb] px-2.5 py-2 text-sm text-[#143f30] shadow-[inset_0_1px_2px_rgba(15,46,35,0.04)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#175640]/25"
          placeholder="Osservazioni visibili solo al team commerciale"
        />
        <label className="mt-2 block text-[11px] font-medium text-[#52685b]" htmlFor={"fu-note-" + rfqId}>
          Follow-up (facoltativo)
        </label>
        <input id={"fu-note-" + rfqId} type="date" name="follow_up_at" className="mt-0.5 w-full rounded-md border border-[#c9dccf] px-2 py-1 text-sm" />
        <button type="submit" disabled={notePending}
          className="app-primary mt-3 inline-flex min-h-10 w-full items-center justify-center rounded-lg bg-[#175640] px-3 text-xs font-semibold text-white shadow-[0_2px_8px_rgba(23,86,64,0.22)] hover:bg-[#104632] disabled:opacity-60 sm:w-auto">
          Salva nota
        </button>
        {noteState.message ? (
          <p id={noteMsgId} role={noteState.status === "error" ? "alert" : "status"} aria-live="polite"
            className={"mt-1.5 text-xs " + (noteState.status === "error" ? "font-semibold text-[#8a2f1f]" : "text-[#276147]")}>
            {noteState.message}
          </p>
        ) : null}
      </form>

      <form action={counterAction} aria-busy={counterPending} className={"p-3 sm:p-3.5 " + premium.formCard}>
        <input type="hidden" name="rfq_id" value={rfqId} />
        <input type="hidden" name="entry_kind" value="counter" />
        <label className="text-xs font-semibold text-[#3d6b52]" htmlFor={"neg-counter-" + rfqId}>
          Controproposta
        </label>
        <textarea
          id={"neg-counter-" + rfqId}
          name="note"
          required
          maxLength={500}
          rows={3}
          className="mt-1.5 w-full rounded-lg border border-[#c9dccf] bg-[#fbfcfb] px-2.5 py-2 text-sm text-[#143f30] shadow-[inset_0_1px_2px_rgba(15,46,35,0.04)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#175640]/25"
          placeholder="Sintesi della controproposta registrata in trattativa"
        />
        <button type="submit" disabled={counterPending}
          className="mt-3 inline-flex min-h-10 w-full items-center justify-center rounded-lg border border-[#175640] bg-white px-3 text-xs font-semibold !text-[#175640] shadow-sm hover:bg-[#f2f8f4] disabled:opacity-60 sm:w-auto">
          Registra controproposta
        </button>
        {counterState.message ? (
          <p id={counterMsgId} role={counterState.status === "error" ? "alert" : "status"} aria-live="polite"
            className={"mt-1.5 text-xs " + (counterState.status === "error" ? "font-semibold text-[#8a2f1f]" : "text-[#276147]")}>
            {counterState.message}
          </p>
        ) : null}
      </form>
    </div>
  );
}