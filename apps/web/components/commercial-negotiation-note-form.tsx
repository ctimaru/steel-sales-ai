"use client";

import { useActionState, useId } from "react";

import { applyNegotiationLogAction } from "@/app/(italian)/(workspace)/commercial/cycle2d-actions";
import type { CycleActionState } from "@/app/(italian)/(workspace)/commercial/cycle-actions";

const idle: CycleActionState = { status: "idle", message: "" };

export function CommercialNegotiationNoteForm({ rfqId }: { rfqId: string }) {
  const [noteState, noteAction, notePending] = useActionState(applyNegotiationLogAction, idle);
  const [counterState, counterAction, counterPending] = useActionState(applyNegotiationLogAction, idle);
  const noteMsgId = useId();
  const counterMsgId = useId();

  return (
    <div className="mt-4 grid gap-3 sm:grid-cols-2" data-testid="commercial-negotiation-forms">
      <form action={noteAction} aria-busy={notePending} className="rounded-lg border border-[#d8e8de] bg-white p-3">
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
          className="mt-1.5 w-full rounded-md border border-[#c9dccf] px-2 py-1.5 text-sm text-[#143f30]"
          placeholder="Osservazioni visibili solo al team commerciale"
        />
        <label className="mt-2 block text-[11px] font-medium text-[#52685b]" htmlFor={"fu-note-" + rfqId}>
          Follow-up (facoltativo)
        </label>
        <input id={"fu-note-" + rfqId} type="date" name="follow_up_at" className="mt-0.5 w-full rounded-md border border-[#c9dccf] px-2 py-1 text-sm" />
        <button type="submit" disabled={notePending}
          className="app-primary mt-2 inline-flex min-h-9 items-center rounded-lg bg-[#175640] px-3 text-xs font-semibold text-white hover:bg-[#104632] disabled:opacity-60">
          Salva nota
        </button>
        {noteState.message ? (
          <p id={noteMsgId} role={noteState.status === "error" ? "alert" : "status"} aria-live="polite"
            className={"mt-1.5 text-xs " + (noteState.status === "error" ? "font-semibold text-[#8a2f1f]" : "text-[#276147]")}>
            {noteState.message}
          </p>
        ) : null}
      </form>

      <form action={counterAction} aria-busy={counterPending} className="rounded-lg border border-[#d8e8de] bg-white p-3">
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
          className="mt-1.5 w-full rounded-md border border-[#c9dccf] px-2 py-1.5 text-sm text-[#143f30]"
          placeholder="Sintesi della controproposta registrata in trattativa"
        />
        <button type="submit" disabled={counterPending}
          className="mt-2 inline-flex min-h-9 items-center rounded-lg border border-[#175640] bg-white px-3 text-xs font-semibold !text-[#175640] hover:bg-[#f2f8f4] disabled:opacity-60">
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