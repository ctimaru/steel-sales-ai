"use client";

import { useActionState, useState } from "react";
import { assignSalesRdo, registerSalesRdo } from "@/app/(workspace)/commercial/nuova-rdo/actions";
import { SALES_RDO_CHANNELS } from "@/lib/sales-rdo-intake";
import type { SalesRdoPerson } from "@/lib/sales-rdo-team";

const fieldClass = "mt-1 min-h-11 w-full rounded-lg border border-[#9db3a6] bg-white px-3 py-2 text-sm text-[#173f35]";
const submitClass = "inline-flex min-h-11 items-center rounded-lg bg-[#175640] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60";

export function SalesRdoForm({ companyId, requestId, people }: { companyId: string; requestId: string; people: SalesRdoPerson[] }) {
  const [state, action, pending] = useActionState(registerSalesRdo, {});
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [channel, setChannel] = useState("email");
  const [assignee, setAssignee] = useState("");
  return (
    <form action={action} data-testid="sales-rdo-register" className="space-y-4">
      <input type="hidden" name="request_id" value={requestId} />
      <input type="hidden" name="company_id" value={companyId} />
      <label className="block text-sm font-semibold text-[#173f35]">Oggetto
        <input name="title" value={title} onChange={event => setTitle(event.target.value)} required maxLength={80} className={fieldClass} placeholder="Es. Tubi S355 per commessa 124" />
      </label>
      <label className="block text-sm font-semibold text-[#173f35]">Ricevuta via
        <select name="channel" value={channel} onChange={event => setChannel(event.target.value)} className={fieldClass}>{Object.entries(SALES_RDO_CHANNELS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}</select>
      </label>
      <label className="block text-sm font-semibold text-[#173f35]">Cosa chiede il cliente?
        <textarea name="note" value={note} onChange={event => setNote(event.target.value)} required maxLength={2000} rows={4} className={fieldClass} placeholder="Materiali, quantità, tempi richiesti. Non inserire dati estranei alla richiesta." />
      </label>
      <label className="block text-sm font-semibold text-[#173f35]">Assegna a
        <select name="assignee" value={assignee} onChange={event => setAssignee(event.target.value)} className={fieldClass}><option value="">Da assegnare</option>{people.map(person => <option key={person.id} value={person.id}>{person.label}</option>)}</select>
      </label>
      <p className="text-sm text-[#3f564a]">La RdO va in Vendite. Non parte alcuna email e non viene creata una richiesta ai fornitori.</p>
      {state.error && <p role="alert" className="text-sm text-[#8b3d32]">{state.error}</p>}
      <button disabled={pending} className={submitClass}>{pending ? "Salvataggio…" : "Registra RdO"}</button>
    </form>
  );
}

export function SalesRdoAssignmentForm({ id, current, people, admin }: {
  id: string; current: string | null; people: SalesRdoPerson[]; admin: boolean;
}) {
  const [state, action, pending] = useActionState(assignSalesRdo, {});
  const missing = current && !people.some(person => person.id === current);
  return (
    <form action={action} data-testid="sales-rdo-assign" className="mt-2 flex flex-wrap items-end gap-3">
      <input type="hidden" name="rfq_id" value={id} />
      <input type="hidden" name="expected_assignee" value={current ?? ""} />
      {admin ? <label className="min-w-0 flex-1 text-sm font-semibold text-[#173f35]">Assegna a
        <select name="assignee" defaultValue={current ?? ""} className={fieldClass}>
          <option value="">Da assegnare</option>
          {missing && <option value={current} disabled>Assegnatario non disponibile</option>}
          {people.map(person => <option key={person.id} value={person.id}>{person.label}</option>)}
        </select>
      </label> : <input type="hidden" name="assignee" value={current ? "" : people[0]?.id ?? ""} />}
      <button disabled={pending} className={submitClass}>{pending ? "Salvataggio…" : admin ? "Salva assegnazione" : current ? "Lascia da assegnare" : "Prendi in carico"}</button>
      {state.error && <p role="alert" className="basis-full text-sm text-[#8b3d32]">{state.error}</p>}
      {state.notice && <p role="status" className="basis-full text-sm text-[#175640]">{state.notice}</p>}
    </form>
  );
}
