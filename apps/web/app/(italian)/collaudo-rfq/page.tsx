import {notFound} from "next/navigation";
import {readProductionCommercialPreviewPilot} from "@/lib/rfqh3-commercial-preview.server";

export const dynamic = "force-dynamic";
export const metadata = {title:"Collaudo anteprima RFQ",robots:{index:false,follow:false}};

export default async function RfqPreviewPilotPage(){
  const preview=await readProductionCommercialPreviewPilot().catch(()=>null);
  if(!preview)notFound();
  const recipient=preview.recipients[0];
  return <main className="mx-auto max-w-2xl space-y-5 px-5 py-10" data-testid="rfq-production-preview-only">
    <div>
      <p className="text-sm font-semibold text-[#175640]">Ufficio Acquisti · Collaudo</p>
      <h1 className="mt-1 text-2xl font-semibold text-[#173f35]">Anteprima richiesta d’offerta</h1>
      <p className="mt-2 text-sm text-[#3f564a]">Sola lettura. Conferma e invio non sono disponibili.</p>
    </div>
    <section aria-label="Anteprima per il destinatario" className="space-y-4 rounded-xl border border-[#bfd0c5] bg-white p-5 text-[#173f35]">
      <dl className="space-y-3">
        <div><dt className="text-sm font-semibold">Destinatario qualificato di prova</dt>
          <dd className="break-all" data-testid="rfq-pilot-qualified-recipient">{recipient.email}</dd></div>
        <div><dt className="text-sm font-semibold">Oggetto</dt><dd className="break-words">{recipient.subject}</dd></div>
      </dl>
      <p className="whitespace-pre-wrap break-words border-t border-[#d3e0d7] pt-4 text-sm">{recipient.text}</p>
    </section>
  </main>;
}
