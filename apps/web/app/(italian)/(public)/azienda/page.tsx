import type { Metadata } from "next";
import Link from "next/link";

import { ProductBrand } from "@/components/product-brand";
import { PilotInviteLink } from "@/components/pilot-invite-link";
import { PublicCompanyLookup } from "@/components/public-company-lookup";
import { SmartSteelProfilePlans } from "@/components/smart-steel-profile-plans";
import { publicIndexRobots } from "@/lib/seo";
import { absoluteUrl } from "@/lib/site";
import { registrationPilotGateActive } from "@/lib/registration-access";

export const metadata: Metadata = {
  title: "Rivendica il profilo della tua azienda",
  description:
    "Trova la tua azienda e richiedi gratuitamente la gestione del profilo su Smart Steel Sales. Aggiorna descrizione, prodotti e lavorazioni per il Network dell’acciaio.",
  alternates: {
    canonical: absoluteUrl("/azienda"),
  },
  robots: publicIndexRobots,
  openGraph: {
    title: "Rivendica il profilo della tua azienda · Smart Steel Sales",
    description:
      "La tua azienda, raccontata da te. Cerca il profilo, richiedine la gestione e aggiorna i dati condivisi nel Network dell’acciaio.",
    url: absoluteUrl("/azienda"),
    type: "website",
  },
};

function ArrowIcon({ className = "" }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className={className}>
      <path d="M4.25 10h11.5m-5-5 5 5-5 5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="h-[18px] w-[18px] shrink-0">
      <path d="m3.75 10 4.1 4.1 8.4-8.4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Decorative tube-section linework, kept as SVG so the hero is crisp at every viewport. */
function IndustrialLinework() {
  return (
    <svg
      aria-hidden="true"
      className="absolute -right-52 top-0 h-full w-[900px] opacity-70 sm:-right-24 lg:-right-16 lg:w-[1100px]"
      viewBox="0 0 1100 820"
      preserveAspectRatio="xMidYMid slice"
      fill="none"
    >
      <defs>
        <linearGradient id="company-claim-steel-stroke" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#62927b" stopOpacity=".07" />
          <stop offset=".48" stopColor="#c3e3d3" stopOpacity=".48" />
          <stop offset="1" stopColor="#8dc0ac" stopOpacity=".08" />
        </linearGradient>
        <linearGradient id="company-claim-steel-fill" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#4a8f74" stopOpacity=".16" />
          <stop offset="1" stopColor="#0d3128" stopOpacity="0" />
        </linearGradient>
        <pattern id="company-claim-grid" width="48" height="48" patternUnits="userSpaceOnUse">
          <path d="M48 0H0V48" stroke="#90bca8" strokeOpacity=".12" strokeWidth=".8" />
        </pattern>
      </defs>
      <rect x="0" y="0" width="1100" height="820" fill="url(#company-claim-grid)" />
      <g transform="translate(665 364) rotate(-17)">
        <circle r="270" stroke="url(#company-claim-steel-stroke)" strokeWidth="2" />
        <circle r="212" stroke="url(#company-claim-steel-stroke)" strokeWidth="26" />
        <circle r="170" stroke="#c2e8d6" strokeOpacity=".19" strokeWidth="2" />
        <circle r="125" stroke="#bce4d0" strokeOpacity=".08" strokeWidth="1" strokeDasharray="5 13" />
        <path d="M-330 0H330M0-330V330" stroke="#9bd1b8" strokeOpacity=".16" strokeWidth="1" strokeDasharray="8 12" />
        <path d="M-265-130L-330-170M225 122L315 170" stroke="#b4dfca" strokeOpacity=".27" strokeWidth="1.5" />
      </g>
      <g transform="translate(930 660) rotate(-17)">
        <rect x="-220" y="-148" width="440" height="296" rx="38" stroke="url(#company-claim-steel-stroke)" strokeWidth="2" />
        <rect x="-166" y="-94" width="332" height="188" rx="17" stroke="url(#company-claim-steel-stroke)" strokeWidth="18" />
      </g>
      <path d="M138 705 960 420M275 745l600-208" stroke="#c2e8d6" strokeOpacity=".07" />
      <circle cx="370" cy="155" r="7" fill="#bce4d0" fillOpacity=".42" />
      <circle cx="370" cy="155" r="23" stroke="#bce4d0" strokeOpacity=".2" />
    </svg>
  );
}

const steps = [
  {
    number: "01",
    eyebrow: "IDENTIFICA",
    title: "Trova la tua azienda",
    description:
      "Cerca per ragione sociale o Partita IVA e seleziona il profilo corretto. Se non lo trovi, puoi richiederne uno nuovo.",
  },
  {
    number: "02",
    eyebrow: "RICHIEDI",
    title: "Dimostra di rappresentarla",
    description:
      "Crea un account, conferma l’email e richiedi la gestione. Verifichiamo il diritto di rappresentare l’azienda prima di abilitare le modifiche.",
  },
  {
    number: "03",
    eyebrow: "VALORIZZA",
    title: "Aggiorna il tuo profilo",
    description:
      "Dopo l’approvazione, gestisci descrizione, prodotti, lavorazioni e contatti dalla tua area aziendale.",
  },
] as const;

export default function PublicCompanyAcquisitionPage() {
  const pilotGate = registrationPilotGateActive();
  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: "Smart Steel Sales",
        item: absoluteUrl("/"),
      },
      {
        "@type": "ListItem",
        position: 2,
        name: "Trova la tua azienda",
        item: absoluteUrl("/azienda"),
      },
    ],
  };

  return (
    <main className="min-h-screen bg-[#f7f9f6] text-[#1d2824]">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />

      <header className="relative z-20 border-b border-[#e1e9e3] bg-[#fbfdfb]">
        <div className="mx-auto flex min-h-[76px] max-w-7xl items-center justify-between gap-4 px-4 sm:px-7 lg:px-10">
          <ProductBrand href="/" showDescriptor={false} />
          <nav className="flex items-center gap-2 sm:gap-4" aria-label="Navigazione pubblica">
            <a href="#come-funziona" className="hidden text-sm font-semibold text-[#40594e] hover:text-[#123e32] lg:inline-flex">
              Come funziona
            </a>
            <a href="#profile-piani" className="hidden text-sm font-semibold text-[#40594e] hover:text-[#123e32] lg:inline-flex">
              Piani Profile+
            </a>
            <a href="#profilo-azienda" className="hidden text-sm font-semibold text-[#40594e] hover:text-[#123e32] lg:inline-flex">
              Il profilo aziendale
            </a>
            <Link href="/knowledge" className="hidden text-sm font-semibold text-[#40594e] hover:text-[#123e32] sm:inline-flex">
              Scuola
            </Link>
            <Link
              href="/login"
              className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[#cadad0] bg-white px-4 text-sm font-bold text-[#174536] shadow-sm transition-colors hover:border-[#93b9a2] hover:bg-[#f1f7f3] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#21634e]"
            >
              Accedi
              <ArrowIcon className="h-4 w-4" />
            </Link>
          </nav>
        </div>
      </header>

      <section aria-labelledby="company-claim-title" className="relative isolate overflow-hidden bg-[#092a23]">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          <IndustrialLinework />
          <div className="absolute -left-36 -top-56 h-[530px] w-[530px] rounded-full bg-[#2e6850]/35 blur-[125px]" />
          <div className="absolute -bottom-72 right-20 h-[560px] w-[560px] rounded-full bg-[#1a6650]/35 blur-[135px]" />
          <div className="absolute inset-0 bg-gradient-to-r from-[#092a23] via-[#092a23]/90 to-[#092a23]/20" />
        </div>

        <div className="relative mx-auto grid max-w-7xl gap-10 px-4 pb-14 pt-7 sm:px-7 sm:pb-20 sm:pt-10 lg:grid-cols-[minmax(0,1.04fr)_minmax(0,0.96fr)] lg:items-center lg:gap-16 lg:px-10 lg:pb-24 lg:pt-10">
          <div className="max-w-[650px]">
            <nav aria-label="Breadcrumb" className="text-xs font-medium text-[#c5ded1]">
              <Link href="/" className="hover:text-white">Smart Steel Sales</Link>
              <span className="mx-2 opacity-60">/</span>
              <span className="text-white">Aziende</span>
            </nav>

            <div className="mt-12 inline-flex items-center gap-2 rounded-full border border-[#699982]/45 bg-[#214c3e]/70 px-4 py-2 text-[10px] font-bold uppercase tracking-[0.18em] text-[#e2f5e8] sm:mt-16">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#b9f1c8]" />
              Smart Steel Sales · Company Network
            </div>

            <h1 id="company-claim-title" className="mt-7 max-w-[690px] text-[clamp(2.6rem,6.6vw,5.25rem)] font-semibold leading-[1.05] tracking-[-0.055em] text-white">
              La tua azienda.
              <span className="mt-1 block text-[#c3e7d0]">La tua voce</span>
              <span className="block text-white">nell&apos;acciaio.</span>
            </h1>

            <p className="mt-7 max-w-[530px] text-base leading-7 text-[#d8e8de] sm:text-lg sm:leading-8">
              Rivendica il profilo della tua azienda e racconta ciò che sai fare.
              Prodotti, lavorazioni e competenze: una presenza industriale che puoi
              aggiornare tu, senza creare profili duplicati.
            </p>

            <div className="mt-8 flex flex-wrap gap-x-6 gap-y-3 text-sm font-medium text-[#e9f4ec]">
              <span className="inline-flex items-center gap-2">
                <CheckIcon /> Gestione del profilo gratuita
              </span>
              <span className="inline-flex items-center gap-2">
                <CheckIcon /> Identità verificata prima dell&apos;accesso
              </span>
            </div>

            <a
              href="#ricerca-azienda"
              className="mt-10 inline-flex min-h-12 items-center gap-3 rounded-full border border-[#b8dfc7] bg-[#d6f1dc] px-6 py-3 text-sm font-bold text-[#123b2e] shadow-[0_12px_30px_rgba(0,0,0,0.16)] motion-safe:transition-transform motion-safe:hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white lg:hidden"
            >
              Cerca la tua azienda
              <ArrowIcon className="h-[18px] w-[18px]" />
            </a>

            <div className="mt-12 hidden max-w-md items-center gap-4 border-t border-[#638e79]/45 pt-5 lg:flex">
              <div aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-[#7ea892]/55">
                <svg viewBox="0 0 24 24" fill="none" className="h-6 w-6 text-[#c9e6d5]">
                  <rect x="4" y="7" width="16" height="13" rx="2" stroke="currentColor" strokeWidth="1.4" />
                  <path d="M8 7V4h8v3M4 13h16M9 10h6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                </svg>
              </div>
              <p className="text-sm leading-6 text-[#d8e8de]">
                <span className="block font-semibold text-white">Un solo profilo. La tua identità industriale.</span>
                La ricerca utilizza soltanto dati essenziali di identificazione.
              </p>
            </div>
          </div>

          <div id="ricerca-azienda" className="relative min-w-0 scroll-mt-8 lg:pt-16">
            <div aria-hidden="true" className="absolute -inset-2 rounded-[34px] border border-white/15 lg:-inset-3" />
            <div className="relative rounded-[26px] border border-[#e1eae3] bg-white p-3 shadow-[0_28px_90px_rgba(0,16,10,0.30)] sm:p-4">
              <div className="flex items-center justify-between gap-3 border-b border-[#e4ece6] px-3 pb-3 pt-2 sm:px-4 sm:pb-4">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#e6f3eb] text-[#1c6147]">
                    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-5 w-5">
                      <circle cx="10.5" cy="10.5" r="6.25" stroke="currentColor" strokeWidth="1.7" />
                      <path d="m15.4 15.4 4.1 4.1" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                    </svg>
                  </span>
                  <span className="text-xs font-bold uppercase tracking-[0.14em] text-[#205641]">Il primo passo è qui</span>
                </div>
                <span className="rounded-full bg-[#e9f3ed] px-3 py-1 text-[10px] font-bold text-[#205641]">
                  01 / 03
                </span>
              </div>

              <PublicCompanyLookup />

              <div className="flex items-start gap-3 rounded-2xl bg-[#eef4ef] px-4 py-4 sm:mx-2 sm:mb-1">
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="mt-0.5 h-[18px] w-[18px] shrink-0 text-[#255a45]">
                  <path d="M12 3 4.5 6v5.5c0 4.4 2.8 7.7 7.5 9.5 4.7-1.8 7.5-5.1 7.5-9.5V6L12 3Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
                  <path d="m9 12 2 2 4-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <p className="text-xs leading-5 text-[#3e584b]">
                  Ricerca pubblica con dati di identificazione limitati. I dettagli
                  industriali restano nell&apos;area Network riservata.
                </p>
              </div>
            </div>

            {pilotGate ? (
              <div className="relative mt-4 flex flex-col gap-4 rounded-[22px] border border-[#a5d4b8]/40 bg-[#17483a] px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#c7e9d4]">
                    Accesso pilota su invito
                  </p>
                  <p className="mt-1 max-w-xs text-xs leading-5 text-[#e0eee4]">
                    Puoi cercare la tua azienda adesso. Per registrarti durante il pilota serve un invito.
                  </p>
                </div>
                <PilotInviteLink
                  locale="it"
                  placement="company_landing"
                  className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-full bg-white px-5 py-2 text-xs font-bold text-[#164b37] shadow-sm transition-colors hover:bg-[#e8f4ec] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                />
              </div>
            ) : null}
          </div>
        </div>

        <div className="relative border-t border-[#84a995]/20">
          <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-5 text-xs font-medium text-[#cbded2] sm:flex-row sm:items-center sm:justify-between sm:px-7 lg:px-10">
            <span>UN NETWORK INDUSTRIALE · UN PROFILO ALLA VOLTA</span>
            <span>Ricerca gratuita <span className="mx-2 opacity-60">·</span> Gestione verificata <span className="mx-2 opacity-60">·</span> Servizi PRO separati</span>
          </div>
        </div>
      </section>

      <section id="come-funziona" aria-labelledby="company-claim-steps" className="mx-auto max-w-7xl scroll-mt-10 px-4 pb-20 pt-20 sm:px-7 sm:pt-24 lg:px-10 lg:pb-28">
        <div className="grid gap-6 lg:grid-cols-[1fr_0.7fr] lg:items-end lg:gap-20">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#21624a]">Semplice, ma con le giuste verifiche</p>
            <h2 id="company-claim-steps" className="mt-4 max-w-[660px] text-3xl font-semibold leading-[1.13] tracking-[-0.04em] text-[#173629] sm:text-[2.8rem]">
              Dal nome della tua azienda, a un profilo che ti rappresenta.
            </h2>
          </div>
          <p className="max-w-lg text-sm leading-7 text-[#52645a] sm:text-base">
            Non serve ricominciare da zero. Cerca la tua azienda, verifica il diritto di gestirla
            e mantieni aggiornate le informazioni che raccontano il tuo lavoro.
          </p>
        </div>

        <ol className="mt-12 grid gap-4 md:grid-cols-3">
          {steps.map((step) => (
            <li
              key={step.number}
              className="group relative flex flex-col overflow-hidden rounded-[26px] border border-[#dce7de] bg-white px-6 pb-7 pt-7 shadow-[0_15px_45px_rgba(14,55,34,0.035)] sm:px-7 sm:pb-9 sm:pt-8"
            >
              <div aria-hidden="true" className="absolute right-0 top-0 h-28 w-28 rounded-bl-[90px] bg-[#f0f5f0]" />
              <div className="relative flex items-center justify-between">
                <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#163d30] text-xl font-bold tracking-[-0.05em] text-white">
                  {step.number}
                </span>
                <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#2c7053]">
                  {step.eyebrow}
                </span>
              </div>
              <h3 className="relative mt-8 text-xl font-semibold tracking-[-0.025em] text-[#173629]">
                {step.title}
              </h3>
              <p className="relative mt-3 text-sm leading-7 text-[#55675d]">{step.description}</p>
              <div aria-hidden="true" className="relative mt-auto pt-7 text-[#398365]">
                <ArrowIcon className="h-5 w-5" />
              </div>
            </li>
          ))}
        </ol>
      </section>

      <SmartSteelProfilePlans pilotGate={pilotGate} />

      <section id="profilo-azienda" aria-labelledby="company-profile-visibility" className="scroll-mt-8 bg-[#eaf0eb] py-20 sm:py-24">
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 sm:px-7 lg:grid-cols-[0.93fr_1.07fr] lg:gap-16 lg:px-10">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#226047]">
              Il valore di una presenza curata
            </p>
            <h2 id="company-profile-visibility" className="mt-4 max-w-lg text-3xl font-semibold leading-[1.13] tracking-[-0.045em] text-[#173629] sm:text-[2.9rem]">
              Il tuo lavoro merita una scheda all&apos;altezza.
            </h2>
            <p className="mt-6 max-w-lg text-base leading-8 text-[#4a6054]">
              Il profilo pubblicato è visibile alle aziende registrate con accesso al Network.
              Puoi presentare attività, prodotti, lavorazioni e contatti in modo più completo,
              mantenendo separate le bozze dalle informazioni pubblicate.
            </p>
            <div className="mt-8 space-y-4">
              <div className="flex items-start gap-3">
                <span className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#cfe6d6] text-[#175b3e]"><CheckIcon /></span>
                <p className="text-sm leading-7 text-[#435a4e]">
                  <strong className="font-semibold text-[#163e2f]">Gestione gratuita:</strong> aggiorna il profilo dopo l&apos;approvazione del claim.
                </p>
              </div>
              <div className="flex items-start gap-3">
                <span className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#cfe6d6] text-[#175b3e]"><CheckIcon /></span>
                <p className="text-sm leading-7 text-[#435a4e]">
                  <strong className="font-semibold text-[#163e2f]">Fiducia verificabile:</strong> la spunta di azienda verificata richiede un controllo separato.
                </p>
              </div>
              <div className="flex items-start gap-3">
                <span className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#cfe6d6] text-[#175b3e]"><CheckIcon /></span>
                <p className="text-sm leading-7 text-[#435a4e]">
                  <strong className="font-semibold text-[#163e2f]">Network PRO opzionale:</strong> i servizi premium non sono inclusi nella rivendicazione.
                </p>
              </div>
            </div>
          </div>

          <div className="relative">
            <div aria-hidden="true" className="absolute -inset-4 rounded-[40px] border border-[#cbdcd0] sm:-inset-6" />
            <div className="relative overflow-hidden rounded-[28px] border border-[#d3e2d6] bg-white shadow-[0_28px_70px_rgba(20,60,37,0.11)]">
              <div className="bg-[#143a2f] px-6 py-6 sm:px-8 sm:py-7">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#d1e6d8]">
                    Smart Steel Sales / Profilo aziendale
                  </span>
                  <span aria-hidden="true" className="flex gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#85bd9a]" />
                    <span className="h-1.5 w-1.5 rounded-full bg-[#85bd9a]/50" />
                    <span className="h-1.5 w-1.5 rounded-full bg-[#85bd9a]/30" />
                  </span>
                </div>
                <div className="mt-8 flex items-center gap-4">
                  <div aria-hidden="true" className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-[#91b6a0]/35 bg-[#285747]">
                    <svg viewBox="0 0 48 48" fill="none" className="h-8 w-8 text-[#d7eadd]">
                      <path d="M9 37V15l15-7 15 7v22H9Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
                      <path d="M18 37V25h12v12M16 19h2M23 19h2M30 19h2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                    </svg>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-[#bddacb]">La tua impresa</p>
                    <p className="mt-1 text-lg font-semibold text-white">Profilo aziendale</p>
                  </div>
                </div>
              </div>
              <div className="space-y-5 px-6 py-7 sm:px-8 sm:py-9">
                {[
                  ["01", "Attività e prodotti", "Racconta cosa realizzi e cosa distribuisci."],
                  ["02", "Lavorazioni e capacità", "Metti in evidenza ciò che distingue il tuo lavoro."],
                  ["03", "Sedi e contatti", "Rendi più chiari i riferimenti della tua azienda."],
                ].map(([index, title, caption]) => (
                  <div key={index} className="flex items-start gap-4 border-b border-[#e5ece6] pb-5 last:border-0 last:pb-0">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#edf5ef] text-xs font-bold text-[#1c6346]">{index}</span>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#193e2f]">{title}</p>
                      <p className="mt-1 text-xs leading-6 text-[#5a6e61]">{caption}</p>
                    </div>
                  </div>
                ))}
              </div>
              <div className="border-t border-[#e6ede7] bg-[#f7faf7] px-6 py-4 text-[11px] font-medium text-[#5b6d60] sm:px-8">
                Anteprima illustrativa · Non rappresenta un profilo aziendale reale
              </div>
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="company-claim-cta" className="mx-auto max-w-7xl px-4 py-14 sm:px-7 sm:py-20 lg:px-10">
        <div className="flex flex-col gap-6 rounded-[28px] bg-[#143e31] px-7 py-9 sm:px-10 sm:py-12 lg:flex-row lg:items-center lg:justify-between lg:gap-12">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#c1e2ce]">Pronto a iniziare?</p>
            <h2 id="company-claim-cta" className="mt-3 max-w-2xl text-2xl font-semibold tracking-[-0.035em] text-white sm:text-3xl">
              La tua azienda ha una storia industriale. Falla raccontare da te.
            </h2>
          </div>
          <a
            href="#ricerca-azienda"
            className="inline-flex min-h-12 shrink-0 items-center justify-center gap-3 rounded-full bg-[#d8f0db] px-6 py-3 text-sm font-bold text-[#163e2f] transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
          >
            Cerca il tuo profilo
            <ArrowIcon className="h-5 w-5" />
          </a>
        </div>
      </section>

      <footer className="border-t border-[#dce6de] bg-[#fbfdfb]">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-7 text-xs leading-6 text-[#52645a] sm:flex-row sm:items-center sm:justify-between sm:px-7 lg:px-10">
          <p>Smart Steel Sales · Il tuo profilo aziendale nel Network dell&apos;acciaio.</p>
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            <Link href="/company-data" className="font-semibold text-[#1a5340] underline decoration-[#adcab9] underline-offset-4">Fonti e correzioni</Link>
            <Link href="/knowledge" className="font-semibold text-[#1a5340] underline decoration-[#adcab9] underline-offset-4">Esplora la Scuola</Link>
          </div>
        </div>
      </footer>
    </main>
  );
}
