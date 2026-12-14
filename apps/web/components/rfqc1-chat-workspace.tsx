"use client";

import Link from "next/link";
import { Rfqc1ChatComposer } from "@/components/rfqc1-chat-composer";
import { CommercialAiCompanion } from "@/components/commercial-ai-companion";
import { Rfqc1OfferCard } from "@/components/rfqc1-offer-card";
import { Rfqc1SupplierSuggestions } from "@/components/rfqc1-supplier-suggestions";
import { Rfqc1DraftSummary } from "@/components/rfqc1-draft-summary";
import { useState } from "react";

import type { Rfqc1TimelineItem } from "@/lib/rfqc1-timeline";
import type { Rfqc1RecipientState } from "@/lib/rfqc1-recipient-status";
import { rfqc1StateLabels } from "@/lib/rfqc1-recipient-status";
import { CommercialOfferDecisionSummary } from "@/components/commercial-offer-comparison";
import { CommercialOfferAssistant } from "@/components/commercial-offer-assistant";
import { formatOfferMoney, type CommercialOfferView } from "@/lib/commercial-offer-view";
import { selectedNegotiationOffer } from "@/lib/commercial-negotiation-view";
import { CommercialNegotiationInsights, CommercialNegotiationScenario, useCommercialNegotiation } from "@/components/commercial-negotiation-workspace";

export type Rfqc1ChatSupplier = {
  id: string;
  name: string;
  email: string | null;
  state: Rfqc1RecipientState;
  timeline: Rfqc1TimelineItem[];
};
export type Rfqc1ChatCampaign = {
  id: string;
  title: string;
  status: string;
  responseLabel: string;
};
export type Rfqc1ChatLine = {
  id: string;
  position: number;
  description: string;
  standard: string | null;
  grade: string | null;
  quantity: number | string;
  quantityMode: string;
  weightKgM: number | string | null;
};

type Props = {
  rfqId: string;
  title: string;
  status: string;
  dueAt: string | null;
  buyerMessage: string | null;
  campaigns: Rfqc1ChatCampaign[];
  suppliers: Rfqc1ChatSupplier[];
  lines: Rfqc1ChatLine[];
  responseLabel: string;
  offerDecisionView: CommercialOfferView;
  canExecute: boolean;
  /** Può aprire una nuova richiesta dalla chat (profilo con scrittura sugli acquisti). */
  canStartRequest?: boolean;
  /** Il profilo dell'utente consulta gli acquisti ma non li modifica. */
  readOnlyByProfile?: boolean;
  assistedDeliveryEnabled?:boolean;
};

function number(value: number | string | null | undefined, digits = 2) {
  if (value === null || value === undefined || value === "") return "—";
  const n = Number(value);
  return Number.isFinite(n)
    ? n.toLocaleString("it-IT", { maximumFractionDigits: digits })
    : "—";
}
function date(value: string | null | undefined) {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isFinite(d.getTime())
    ? new Intl.DateTimeFormat("it-IT", { dateStyle: "medium", timeStyle: "short" }).format(d)
    : "—";
}
function stateClass(state: Rfqc1RecipientState) {
  if (state === "offered" || state === "awarded") return "border-[#b9d9c9] bg-[#ebf6ef] text-[#195d3e]";
  if (state === "delivery_error" || state === "declined") return "border-[#f4c5bd] bg-[#fff1ef] text-[#8b3d32]";
  if (state === "expired") return "border-[#eadbb6] bg-[#fff8e8] text-[#6f541a]";
  return "border-[#dae5e0] bg-[#f3f7f5] text-[#34594b]";
}

export function Rfqc1ChatWorkspace(props: Props) {
  const [supplierId, setSupplierId] = useState(props.suppliers[0]?.id ?? "");
  const [showList, setShowList] = useState(false);
  const [requestExpanded, setRequestExpanded] = useState(false);
  const supplier = props.suppliers.find(item => item.id === supplierId) ?? props.suppliers[0] ?? null;
  const negotiation = useCommercialNegotiation(props.offerDecisionView,supplier?.id??null);

  return (
    <section aria-label="RFQ come chat" data-testid="rfqc1-chat-workspace" className="overflow-hidden rounded-[22px] border border-[#d3dfd8] bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e3ebe5] bg-[#f5faf7] px-3 py-3 lg:px-4">
        <div className="min-w-0">
          <p className="text-[10px] font-extrabold uppercase tracking-[.12em] text-[#23624f]">RFQ Hub · Conversazioni private</p>
          <h1 className="break-words [overflow-wrap:anywhere] text-lg font-bold text-[#19392f] sm:text-xl">{props.title}</h1>
          <p className="text-xs text-[#5a6c63]">{props.responseLabel} risposte · {props.status} · Scadenza {date(props.dueAt)}</p>
        </div>
        <div className="flex shrink-0 gap-1.5">
          <button type="button" aria-controls="rfqc1-campaign-list" aria-expanded={showList} onClick={() => setShowList(v => !v)}
            className="rounded-lg border border-[#bcd0c4] bg-white px-2.5 py-2 text-xs font-semibold text-[#214f3e] xl:hidden">RFQ</button>
          <a href="#rfqc1-comparison"
            className="rounded-lg border border-[#bcd0c4] bg-white px-2.5 py-2 text-xs font-semibold text-[#214f3e] xl:hidden">Confronto</a>
          <Link href="/rfq-hub" className="rounded-lg bg-[#174b3d] px-2.5 py-2 text-xs font-semibold text-white">Hub</Link>
        </div>
      </div>

      {props.canStartRequest ? (
        <div className="border-b border-[#e3ebe5] bg-white p-2.5 lg:px-4" data-testid="rfqc1-new-request">
          <CommercialAiCompanion canWrite />
        </div>
      ) : null}

      <nav aria-label="Navigazione negoziazione mobile" className="grid grid-cols-3 gap-1 border-b border-[#dce6df] bg-white p-2 xl:hidden">
        {([{label:"Analisi",id:"rfqc1-negotiation-insights"},{label:"Trattativa",id:"rfqc1-supplier-thread"},{label:"Scenario",id:"rfqc1-negotiation-scenario"}]).map(item=><button key={item.id} type="button" aria-controls={item.id}
          className="min-h-11 rounded-lg border border-[#cbd9d0] bg-[#f7faf8] px-1 py-2 text-xs font-semibold text-[#214f3e] focus-visible:outline-2 focus-visible:outline-[#21634e]"
          onClick={()=>{const region=document.getElementById(item.id);region?.focus({preventScroll:true});region?.scrollIntoView({block:"start"});}}>{item.label}</button>)}
      </nav>
      <div className="grid min-h-[620px] grid-cols-1 xl:grid-cols-[224px_minmax(0,1fr)_304px]">
        <div className="min-w-0 border-b border-[#dce6df] bg-[#f6f9f7] xl:border-b-0 xl:border-r">
          <div className="p-2.5">
            <h2 className="mb-2 px-1 text-xs font-bold text-[#254e3d]">Fornitori</h2>
            <div role="tablist" aria-label="Trattative private per fornitore" className="grid min-w-0 gap-1.5 sm:grid-cols-2 xl:grid-cols-1"
              onKeyDown={event=>{
                const controls=Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
                const index=controls.indexOf(event.target as HTMLButtonElement);
                if(index<0||!controls.length)return;
                const next=event.key==="Home"?0:event.key==="End"?controls.length-1:
                  event.key==="ArrowRight"||event.key==="ArrowDown"?(index+1)%controls.length:
                  event.key==="ArrowLeft"||event.key==="ArrowUp"?(index-1+controls.length)%controls.length:-1;
                if(next>=0){event.preventDefault();controls[next].focus();controls[next].click();}
              }}>
              {props.suppliers.map(item=>{
                const offer=selectedNegotiationOffer(props.offerDecisionView,item.id);
                return <button type="button" key={item.id} role="tab" data-testid="negotiation-supplier-tab" data-supplier-id={item.id} aria-selected={supplier?.id===item.id} aria-controls="rfqc1-supplier-thread" tabIndex={supplier?.id===item.id?0:-1}
                  onClick={()=>setSupplierId(item.id)}
                  className={"min-h-11 min-w-0 rounded-lg border px-2.5 py-2 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#21634e] "+(supplier?.id===item.id?"border-[#699a7e] bg-[#e4f0e8] text-[#173f35]":stateClass(item.state))}>
                  <span className="block break-words [overflow-wrap:anywhere] text-xs font-semibold">{item.name}</span>
                  <span className="mt-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[11px]"><span>{rfqc1StateLabels[item.state]}{offer?" · Rev. "+offer.revisionNo:""}</span>{offer?.fullTotalCents!==null&&offer?.fullTotalCents!==undefined&&<strong className="break-words tabular-nums">{formatOfferMoney(offer.fullTotalCents)}</strong>}</span>
                </button>;
              })}
              {props.suppliers.length===0&&<p className="text-xs text-[#51685a]">Nessun fornitore selezionato: completa la gestione RFQ.</p>}
            </div>
          </div>
          <div className="border-b border-[#e4ebe6] bg-white px-3 py-3">
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs font-bold text-[#284b3e]">Richiesta · {props.lines.length} articoli</p>
              <button type="button" onClick={() => setRequestExpanded(v => !v)}
                className="text-xs font-semibold text-[#17674c] underline-offset-2 hover:underline">
                {requestExpanded ? "Comprimi" : "Espandi distinta"}
              </button>
            </div>
            <div className="mt-2 space-y-1.5">
              {(requestExpanded ? props.lines : props.lines.slice(0, 2)).map(line => (
                <div key={line.id} className="grid min-w-0 gap-1 items-center sm:grid-cols-[minmax(0,1fr)_auto] xl:grid-cols-1 rounded-lg bg-[#f5f8f6] px-3 py-2">
                  <div className="min-w-0">
                    <p className="break-words [overflow-wrap:anywhere] text-xs font-semibold text-[#1e4033]">{line.position}. {line.description}</p>
                    <p className="break-words [overflow-wrap:anywhere] text-[10px] text-[#62756b]">{line.standard || "Norma n.d."} · {line.grade || "Grado n.d."}</p>
                  </div>
                  <div className="text-right text-xs font-semibold tabular-nums text-[#234f3b]">
                    {number(line.quantity)} {line.quantityMode === "tonnes" ? "t" : line.quantityMode === "bars" ? "barre" : "m"}
                  </div>
                </div>
              ))}
              {!requestExpanded && props.lines.length > 2 && (
                <p className="px-1 text-[11px] text-[#65746d]">+ {props.lines.length - 2} altri articoli</p>
              )}
              {props.buyerMessage && <p className="rounded-lg border border-[#e0e7e2] px-3 py-2 text-xs text-[#455b4c]">{props.buyerMessage}</p>}
            </div>
          </div>
        <aside id="rfqc1-campaign-list" aria-label="Elenco RFQ"
          className={(showList ? "block" : "hidden") + " border-t border-[#e2e9e5] bg-[#f6f9f7] p-2.5 xl:block"}>
          <div className="mb-3 flex items-center justify-between px-2">
            <h2 className="text-xs font-bold text-[#254e3d]">Le tue RFQ</h2>
            <span className="text-[10px] text-[#66796d]">{props.campaigns.length}</span>
          </div>
          <nav className="max-h-[350px] space-y-1 overflow-y-auto xl:max-h-[650px]" aria-label="Seleziona RFQ">
            {props.campaigns.map(rfq => (
              <Link key={rfq.id} href={"/rfq-hub/" + encodeURIComponent(rfq.id)}
                aria-current={rfq.id === props.rfqId ? "page" : undefined}
                className={"block rounded-xl border px-3 py-2.5 transition " +
                  (rfq.id === props.rfqId
                    ? "border-[#99b8a8] bg-white shadow-sm"
                    : "border-transparent text-[#51675b] hover:bg-white")}>
                <div className="flex justify-between gap-1">
                  <span className="line-clamp-2 text-xs font-semibold">{rfq.title}</span>
                  <span className="shrink-0 text-[11px] font-bold tabular-nums text-[#24624a]">{rfq.responseLabel}</span>
                </div>
                <p className="mt-1 text-[10px] text-[#77867e]">{rfq.status}</p>
              </Link>
            ))}
          </nav>
        </aside>
        </div>

        <div className="flex min-w-0 flex-col">


          <Rfqc1SupplierSuggestions rfqId={props.rfqId} canAdd={Boolean(props.canStartRequest) && !props.readOnlyByProfile}
            existingEmails={props.suppliers.map(item => item.email ?? "")}
            existingNames={props.suppliers.map(item => item.name)} />

          <Rfqc1DraftSummary status={props.status} dueAt={props.dueAt} canExecute={props.canExecute && !props.readOnlyByProfile}
            lines={props.lines.map(line => ({ description: line.description, standard: line.standard, grade: line.grade, quantity: line.quantity }))}
            suppliers={props.suppliers.map(item => ({ name: item.name, email: item.email }))} />

          {/* C.4.D: explicit private analysis, outside the supplier thread and send form. */}
          <CommercialOfferAssistant
            key={props.rfqId + ":" + props.offerDecisionView.evaluatedAt + ":" + (props.offerDecisionView.selectedRequestId ?? "")}
            view={props.offerDecisionView}
          />

          <CommercialNegotiationInsights model={negotiation} />

          <div id="rfqc1-supplier-thread" tabIndex={-1} role="tabpanel" aria-label={supplier ? "Conversazione con " + supplier.name : "Conversazione"}
            className="min-h-[280px] min-w-0 flex-1 scroll-mt-24 space-y-3 bg-[#f8faf9] px-3 py-4 sm:px-5">
            {supplier && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="break-words [overflow-wrap:anywhere] text-sm font-bold text-[#193f31]">{supplier.name}</p>
                  <p className="break-words [overflow-wrap:anywhere] text-[11px] text-[#51685a]">{supplier.email || "Canale piattaforma"}</p>
                </div>
                <span className={"rounded-full border px-3 py-1 text-[11px] font-semibold " + stateClass(supplier.state)}>{rfqc1StateLabels[supplier.state]}</span>
              </div>
            )}
            {supplier?.timeline.map(item => (
              <article key={item.id} className={"max-w-[96%] rounded-2xl border p-3 shadow-[0_1px_2px_rgba(0,0,0,.035)] sm:max-w-[90%] " +
                (item.sender === "buyer" ? "ml-auto border-[#beddd0] bg-[#ecf6f0]" : "mr-auto border-[#e0e7e2] bg-white")}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs font-bold text-[#204c3b]">{item.title}</p>
                  <time dateTime={item.occurredAt} className="text-[10px] text-[#79877f]">{date(item.occurredAt)}</time>
                </div>
                {item.body && <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-[#283e34]">{item.body}</p>}
                {item.quote && (
                  <Rfqc1OfferCard offer={item.quote} status={item.status} requestLines={props.lines} />
                )}
              </article>
            ))}
            {supplier && supplier.timeline.length === 0 && (
              <div className="rounded-xl border border-dashed border-[#cbded3] bg-white p-5 text-center text-sm text-[#637970]">Il filo è pronto. Nessun messaggio o offerta ancora registrati.</div>
            )}
          </div>
          <div className="border-t border-[#dfe7e1] bg-white p-3 sm:px-5">
            {supplier && props.readOnlyByProfile ? (
              <p role="note" className="mb-2 rounded-lg bg-[#f3f7f5] px-3 py-2 text-xs text-[#4f6457]">
                Il tuo profilo consulta gli acquisti. Per scrivere ai fornitori serve il profilo Ufficio acquisti, assegnato dalla Direzione Aziendale.
              </p>
            ) : supplier && !["launched", "collecting"].includes(props.status) ? (
              <p role="note" className="mb-2 rounded-lg bg-[#f3f7f5] px-3 py-2 text-xs text-[#4f6457]">
                La conversazione si apre quando la RFQ viene lanciata: finché è in bozza puoi preparare la richiesta e scegliere i fornitori.
              </p>
            ) : null}
            {supplier ? (
              <Rfqc1ChatComposer
                key={supplier.id}
                rfqId={props.rfqId}
                supplierId={supplier.id}
                supplierName={supplier.name}
                lines={props.lines}
                disabled={!props.canExecute || !["launched", "collecting"].includes(props.status) ||
                  ["draft", "queued", "declined", "delivery_error", "awarded", "expired"].includes(supplier.state)}
              />
            ) : (
              <p className="text-xs text-[#637569]">Seleziona almeno un fornitore nella gestione RFQ.</p>
            )}
          </div>
        </div>

        <aside id="rfqc1-comparison" aria-label="Confronto offerte"
          className="min-w-0 border-t border-[#dce6df] bg-white p-3 xl:border-l xl:border-t-0">
          <CommercialNegotiationScenario model={negotiation} deliveryEnabled={props.assistedDeliveryEnabled===true} reviewDisabled={Boolean(props.readOnlyByProfile)||!props.canExecute||!supplier||!["launched","collecting"].includes(props.status)||
            ["draft","queued","declined","delivery_error","awarded","expired"].includes(supplier.state)} />
          <div className="mt-3"><CommercialOfferDecisionSummary view={props.offerDecisionView} /></div>
        </aside>
      </div>
    </section>
  );
}
