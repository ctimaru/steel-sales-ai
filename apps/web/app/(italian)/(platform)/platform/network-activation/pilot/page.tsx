import Link from "next/link";
import type { Metadata } from "next";
import { readProductionPilotTarget } from "@/lib/super-ai1-production-pilot-server";
import { privateNoIndexRobots } from "@/lib/seo";
import { PilotGrantForm } from "./pilot-form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Concessione pilot SUPER-AI1", robots: privateNoIndexRobots };

export default async function ProductionPilotGrantPage() {
  const target = await readProductionPilotTarget();
  return (
    <main className="mx-auto max-w-3xl space-y-5 pb-12">
      <Link href="/platform/network-activation" className="text-sm font-semibold text-[#175640]">← Attivazione Network</Link>
      <section className="space-y-5 rounded-2xl border border-[#d5e4dc] bg-white p-5 sm:p-8">
        <header className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-wider text-[#32745a]">SUPER-AI1 V1 · Platform Owner</p>
          <h1 className="text-2xl font-semibold tracking-tight text-[#173f35]">Concessione pilot riservata</h1>
          <p className="text-sm leading-6 text-[#52615b]">Accesso temporaneo al modulo Produttori Italia. Nessun acquisto, abbonamento, invio commerciale o AI a pagamento.</p>
        </header>
        {target ? <>
          <dl className="grid gap-3 rounded-xl border border-[#dce5df] bg-[#f7faf8] p-4 text-sm sm:grid-cols-2">
            <div className="min-w-0"><dt className="text-xs text-[#52615b]">Azienda</dt><dd className="break-words font-semibold text-[#173f35]">{target.organizationName}</dd></div>
            <div className="min-w-0"><dt className="text-xs text-[#52615b]">Membro Acquisti</dt><dd className="break-all font-semibold text-[#173f35]">{target.email}</dd></div>
            <div><dt className="text-xs text-[#52615b]">Modulo</dt><dd className="font-semibold text-[#173f35]">Produttori · Italia</dd></div>
            <div><dt className="text-xs text-[#52615b]">Durata e costo</dt><dd className="font-semibold text-[#173f35]">30 giorni · nessun addebito</dd></div>
          </dl>
          <PilotGrantForm scope={target.scope.pair} />
        </> : <p role="status" className="rounded-xl border border-[#dce5df] bg-[#f7faf8] p-4 text-sm text-[#52615b]">Concessione non disponibile. Richiede la configurazione production esatta, un unico membro Acquisti attivo e il Platform Owner amministratore della stessa azienda. V1 deve essere ancora disabilitato.</p>}
      </section>
    </main>
  );
}
