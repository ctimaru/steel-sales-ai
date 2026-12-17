"use server";

import { readProductionPilotTarget } from "@/lib/super-ai1-production-pilot-server";
import {
  productionPilotGrant, validPilotReceipt, type PilotActionState,
} from "@/lib/super-ai1-production-pilot-grant";

export async function activateProductionPilot(
  _previous: PilotActionState, formData: FormData,
): Promise<PilotActionState> {
  const target = await readProductionPilotTarget();
  if (!target) return { status: "error", message: "Ammissione non disponibile: verifica ambiente, amministratore e profilo Acquisti." };
  const args = productionPilotGrant(target.scope, formData.get("scope"), formData.get("confirmation"));
  if (!args) return { status: "error", message: "Conferma non valida oppure perimetro modificato. Ricarica la pagina." };

  // Use only the canonical RPC with the real operator's authenticated
  // server client. Database authority and append-only audit remain intact.
  const { data, error } = await target.supabase.rpc("netpro1b_module_event", args);
  if (error || !validPilotReceipt(data)) {
    return { status: "error", message: "Concessione non confermata. Verifica il registro prima di riprovare; nessun rinnovo automatico." };
  }
  return {
    status: "success",
    message: "Evento di concessione registrato dalla funzione canonica. Verificare il registro prima di abilitare V1.",
    eventId: data.event_id,
    expiresAt: args.p_expires_at,
  };
}
