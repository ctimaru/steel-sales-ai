"use client";

import { useEffect, useRef, useState } from "react";
import {
  noteProfilePlanFreeClaimCta,
  trackProfilePlanInterest,
  trackProfilePlanRoleSelection,
  trackProfilePlanView,
} from "@/lib/smart-steel-profile-intent.client";

import {
  SMART_STEEL_PROFILE_PLANS,
  SMART_STEEL_PROFILE_FREE_CONTRACT,
  type SmartSteelProfileRole,
} from "@/lib/smart-steel-profile-plans";

const roles = SMART_STEEL_PROFILE_PLANS;

function TickIcon({ pale = false }: { pale?: boolean }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className={"mt-[3px] h-[17px] w-[17px] shrink-0 " + (pale ? "text-[#d5f3df]" : "text-[#246b4d]")}>
      <path d="m3.75 10 4 4 8.5-8.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ArrowIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="h-[18px] w-[18px]">
      <path d="M4.25 10h11.5m-5-5 5 5-5 5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function RoleIcon({ role }: { role: SmartSteelProfileRole }) {
  const shape = {
    end_user: <><rect x="4" y="6" width="17" height="15" rx="2" /><path d="M8 6V3h9v3M4 13h17M9 10h7" /></>,
    processor_service_provider: <><path d="m5 21 9-9m-4-7 9 9m-8 0 6 6M6 4l4 4M4 20l5-5" /><circle cx="18" cy="5" r="2" /></>,
    trader_distributor: <><path d="M3 9 12 4l9 5v12H3V9Zm0 0 9 5 9-5M12 14v7M8 12v4" /></>,
    producer: <><path d="M4 21V10l7 3V7l9 4V3h2v18H4Z M8 17h2m4 0h2m3 0h1" /></>,
  }[role];

  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-6 w-6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      {shape}
    </svg>
  );
}

/**
 * Marketing-only role explorer. Deliberately does not read user identity,
 * access rights, or plan subscription, and never opens a fake checkout.
 */
export function SmartSteelProfilePlans({ pilotGate }: { pilotGate: boolean }) {
  const [selected, setSelected] = useState<SmartSteelProfileRole>("processor_service_provider");
  const plan = roles.find((item) => item.key === selected) ?? roles[1];
  const free = plan.annualFromEuro === null;
  const sectionRef = useRef<HTMLElement>(null);
  const exposed = useRef(false);
  const viewSent = useRef(false);

  function recordVisibleSection() {
    if (exposed.current && !viewSent.current) {
      viewSent.current = trackProfilePlanView();
    }
  }

  useEffect(() => {
    const node = sectionRef.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) {
        exposed.current = true;
        if (!viewSent.current) viewSent.current = trackProfilePlanView();
      }
    }, { threshold: 0.25 });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <section
      ref={sectionRef}
      id="profile-piani"
      aria-labelledby="ssp1b-heading"
      data-testid="ssp1b-role-pricing"
      className="scroll-mt-8 border-y border-[#d7e5d9] bg-[#f0f5f0] py-20 sm:py-24"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-7 lg:px-10">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between lg:gap-16">
          <div className="max-w-[740px]">
            <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#21624a]">Smart Steel Profile · Piani per attività</p>
            <h2 id="ssp1b-heading" className="mt-4 text-3xl font-semibold leading-[1.12] tracking-[-0.045em] text-[#143c2d] sm:text-[2.9rem]">
              Inizia gratis. <span className="text-[#2b7550]">Valorizza ciò che fai.</span>
            </h2>
            <p className="mt-5 max-w-[650px] text-sm leading-7 text-[#496153] sm:text-base">
              Rivendicare la tua azienda e aggiornare le informazioni essenziali è gratuito.
              Stiamo progettando strumenti professionali per lavorazioni, stock e produzioni,
              con prezzi indicativi a partire da €29/anno.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-3 self-start rounded-2xl border border-[#cbded0] bg-white px-4 py-3 lg:max-w-[260px]">
            <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#e1f1e5] text-[#17603d]">
              <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                <path d="m12 3 8 4v5c0 5-3 8-8 10-5-2-8-5-8-10V7l8-4Z" />
                <path d="m9 12 2 2 4-4" />
              </svg>
            </span>
            <p className="text-xs leading-5 text-[#3c5949]">
              <strong className="font-bold text-[#184a34]">La proprietà non si compra.</strong>{" "}
              La rivendicazione e la verifica restano separate dai piani.
            </p>
          </div>
        </div>

        <div className="mt-10">
          <p id="ssp1b-role-legend" className="text-xs font-bold uppercase tracking-[0.13em] text-[#476250]">Che cosa fa la tua azienda?</p>
          <div role="group" aria-labelledby="ssp1b-role-legend" className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {roles.map((item) => {
              const active = selected === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  data-testid={"ssp1b-role-" + item.key}
                  aria-pressed={active}
                  aria-controls="ssp1b-role-details"
                  onClick={() => {
                    setSelected(item.key);
                    recordVisibleSection();
                    trackProfilePlanRoleSelection(item.key);
                  }}
                  className={
                    "group min-h-[130px] rounded-[22px] border p-4 text-left shadow-sm outline-offset-2 transition-colors focus-visible:outline-2 focus-visible:outline-[#21634e] sm:min-h-[142px] sm:p-5 " +
                    (active
                      ? "border-[#357a55] bg-[#e0f0e4] text-[#153d2b] shadow-[0_8px_24px_rgba(27,87,51,0.12)]"
                      : "border-[#d5e4d8] bg-white text-[#203c2e] hover:border-[#93bba1] hover:bg-[#f9fcf9]")
                  }
                >
                  <span className="flex items-start justify-between gap-2">
                    <span className={"flex h-10 w-10 items-center justify-center rounded-xl " + (active ? "bg-[#c6e4cf] text-[#155337]" : "bg-[#edf4ee] text-[#3a7053]")}>
                      <RoleIcon role={item.key} />
                    </span>
                    <span aria-hidden="true" className={"flex h-5 w-5 shrink-0 items-center justify-center rounded-full border " + (active ? "border-[#236b42] bg-[#236b42] text-white" : "border-[#adbfaf] bg-white")}>
                      {active ? <svg viewBox="0 0 20 20" fill="none" className="h-3 w-3"><path d="m4 10 4 4 8-8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg> : null}
                    </span>
                  </span>
                  <span className="mt-4 block text-sm font-bold tracking-[-0.01em] sm:text-base">{item.label}</span>
                  <span className="mt-1 block text-xs text-[#4c6557]">
                    {item.annualFromEuro === null ? "Profilo sempre gratuito" : "Profile+ da €" + item.annualFromEuro + "/anno"}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div id="ssp1b-role-details" data-testid="ssp1b-role-details" aria-labelledby="ssp1b-role-heading" className="mt-5 grid min-w-0 overflow-hidden rounded-[26px] border border-[#d7e3d8] bg-white shadow-[0_20px_65px_rgba(16,54,30,0.08)] lg:grid-cols-[minmax(0,0.96fr)_minmax(0,1.04fr)]">
          <div className="min-w-0 p-6 sm:p-8 lg:p-10">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-[11px] font-bold uppercase tracking-[0.15em] text-[#28704c]">{plan.kicker}</span>
              <span className="rounded-full bg-[#e4f0e7] px-3 py-1 text-[11px] font-bold text-[#20563b]">Profilo Free · €0</span>
            </div>
            <h3 id="ssp1b-role-heading" className="mt-7 max-w-[400px] text-[1.75rem] font-semibold leading-[1.15] tracking-[-0.04em] text-[#163c2a] sm:text-[2rem]">{plan.heading}</h3>
            <p className="mt-4 max-w-lg text-sm leading-7 text-[#506356]">{plan.description}</p>

            <div className="mt-8 border-t border-[#e1e9e3] pt-6">
              <h4 className="text-sm font-bold text-[#193e2c]">Con il profilo gratuito puoi già:</h4>
              <ul className="mt-4 space-y-3">
                {plan.freeFeatures.map((feature) => (
                  <li key={feature} className="flex items-start gap-3 text-sm leading-6 text-[#3d5444]">
                    <TickIcon />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>
            </div>
            <a href="#ricerca-azienda" onClick={() => {
              recordVisibleSection();
              noteProfilePlanFreeClaimCta(plan.key);
            }} className="mt-9 inline-flex min-h-12 w-full items-center justify-center gap-3 rounded-full bg-[#184a35] px-6 py-3 text-sm font-bold text-white transition-colors hover:bg-[#226846] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#226846] sm:w-auto">
              Cerca e rivendica gratis <ArrowIcon />
            </a>
            <p className="mt-3 text-xs leading-5 text-[#5b6d61]">
              {pilotGate ? "Durante il pilota la registrazione richiede un invito; la ricerca è disponibile senza account." : "La gestione richiede un account e la verifica della titolarità."}
            </p>
          </div>

          <div className="relative min-w-0 overflow-hidden bg-[#123b2b] p-6 text-white sm:p-8 lg:p-10">
            <div aria-hidden="true" className="pointer-events-none absolute -right-20 -top-20 h-56 w-56 rounded-full border-[36px] border-[#73b18b]/15" />
            <div aria-hidden="true" className="pointer-events-none absolute -bottom-28 -left-20 h-64 w-64 rounded-full border-[42px] border-[#8cb99c]/10" />
            <div className="relative">
              <p className="text-[11px] font-bold uppercase tracking-[0.17em] text-[#b8dfc7]">
                {free ? "Per chi utilizza l'acciaio" : "Funzioni professionali · In progettazione"}
              </p>
              {free ? (
                <>
                  <p className="mt-5 text-[2.6rem] font-semibold leading-tight tracking-[-0.06em] text-white">€0 <span className="text-lg font-medium tracking-normal text-[#d3e6d9]">sempre</span></p>
                  <h4 className="mt-6 text-xl font-bold tracking-[-0.025em]">Nessun abbonamento Profile+ richiesto.</h4>
                  <p className="mt-4 max-w-md text-sm leading-7 text-[#dbebe0]">
                    Gli utilizzatori sono parte essenziale del Network. I futuri strumenti di acquisto avanzato appartengono al Commerciale e non a questo listino.
                  </p>
                </>
              ) : (
                <>
                  <h4 className="mt-5 text-2xl font-semibold tracking-[-0.035em] text-white">{plan.plusName}</h4>
                  <div className="mt-3 flex flex-wrap items-baseline gap-2">
                    <span className="text-sm font-semibold text-[#d1e9d8]">A partire da</span>
                    <strong className="text-[2.75rem] font-semibold tracking-[-0.06em] text-white">€{plan.annualFromEuro}</strong>
                    <span className="text-sm text-[#d4e5db]">/anno</span>
                  </div>
                  <ul className="mt-6 space-y-3 border-t border-[#84ae91]/35 pt-6">
                    {plan.plusFeatures.map((feature) => (
                      <li key={feature} className="flex items-start gap-3 text-sm leading-6 text-[#e2f0e5]">
                        <TickIcon pale />
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>
                  <a
                    href={"mailto:hello@smartsteelsales.com?subject=" + encodeURIComponent("Smart Steel Sales - Interesse " + plan.plusName)}
                    onClick={() => {
                      recordVisibleSection();
                      trackProfilePlanInterest(plan.key);
                    }}
                    className="mt-7 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-[#a0c9aa] bg-[#dcf0df] px-5 py-3 text-sm font-bold text-[#174832] transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white sm:w-auto"
                  >
                    Mi interessa questo modulo <ArrowIcon />
                  </a>
                  <p className="mt-2 text-xs leading-5 text-[#c5dfcd]">Si apre una bozza email: il clic non invia automaticamente alcuna richiesta.</p>
                </>
              )}
              <p className="mt-9 rounded-xl border border-[#88ad94]/35 bg-[#28523e]/75 px-4 py-3 text-xs leading-6 text-[#e2f0e6]">
                I prezzi Profile+ sono <strong className="font-bold text-white">ipotesi da validare</strong>: non è attivo alcun acquisto.
                IVA, condizioni di rinnovo e limiti dei servizi saranno specificati prima del lancio.
              </p>
            </div>
          </div>
        </div>

        <div className="mt-7 flex flex-col gap-3 text-xs leading-6 text-[#506659] sm:flex-row sm:items-start sm:justify-between sm:gap-8">
          <p className="max-w-xl">
            <strong className="font-bold text-[#173c2b]">Più ruoli, un solo profilo.</strong>{" "}
            Se distribuisci e lavori acciaio, in futuro potrai valutare moduli complementari senza pagare due volte gli stessi dati.
          </p>
          <p className="max-w-md">
            Profile+ riguarda la gestione della <strong className="font-bold">tua</strong> offerta.
            Non comprende la consultazione Network PRO, non concede verifiche e non garantisce richieste commerciali.
          </p>
        </div>
      </div>
    </section>
  );
}
