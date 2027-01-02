import Link from "next/link";
import { PersonalProjectWorkspace } from "@/components/b2c1-personal-project-workspace";
import { ProductBrand } from "@/components/product-brand";
import { Input } from "@/components/ui/input";
import { PendingSubmitButton } from "@/components/pending-submit-button";
import { consumerPath, type ConsumerLocale } from "@/lib/b2c1-consumer-policy";
import { consumerContext } from "@/lib/b2c1-consumer-server";
import { loginConsumer, signupConsumer, resendConsumerVerification, createPersonalProject, logoutConsumer } from "@/app/(italian)/progetti/actions";

export type ConsumerSearch = { error?: string; verify?: string; saved?: string; project?: string; materialSaved?: string };
const copy = {
  it: {
    preview: "Anteprima riservata · solo test", title: "Dall’idea all’acciaio.", lead: "Il tuo spazio personale per progettare con l’acciaio. Nessuna azienda necessaria.",
    pro: "Area professionale", lang: "English", email: "Email", password: "Password", signin: "Accedi come privato", signup: "Crea account personale",
    verify: "Verifica la tua email", verifyBody: "Se l’indirizzo è in attesa di verifica, apri il link ricevuto e torna a questa area personale.", resend: "Reinvia verifica",
    legal: "Completa le accettazioni dell’account", legalBody: "Per accedere all’anteprima devi aver preso visione dell’informativa e accettato i Termini d’uso.", legalAction: "Privacy e Termini",
    denied: "Accesso non disponibile per questo account.", admission: "Account verificato. L’accesso alla prova deve ancora essere abilitato.",
    unavailable: "Non è possibile verificare l’accesso. Riprova.", storage: "L’archivio personale non è ancora disponibile. Nessun progetto è stato salvato.",
    projects: "I miei progetti", projectsBody: "I tuoi progetti sono personali e separati dall’area aziendale.", newProject: "Nuovo progetto in acciaio", placeholder: "Es. Fioriera in acciaio", create: "Crea progetto",
    empty: "Non hai ancora progetti. Inizia da un’idea.", saved: "Progetto creato.", error: "Non è stato possibile completare l’operazione. Verifica i dati e riprova.",
    tools: "Strumenti tecnici", toolsBody: "Apri un progetto per usare la calcolatrice integrata e salvare la sua distinta personale. Gli strumenti pubblici restano separati.",
    calc: "Calcolatrice", bill: "Distinta tecnica", noTrade: "Solo acciaio. Acquisti, offerte e consegne non sono attivi in questa anteprima.", pending: "Operazione in corso…",
  },
  en: {
    preview: "Restricted preview · test only", title: "From idea to steel.", lead: "Your personal workspace for steel projects. No company required.",
    pro: "Professional workspace", lang: "Italiano", email: "Email", password: "Password", signin: "Sign in as an individual", signup: "Create personal account",
    verify: "Verify your email", verifyBody: "If this address is awaiting verification, open the email link and return to this personal workspace.", resend: "Resend verification",
    legal: "Complete account acknowledgements", legalBody: "You must read the privacy notice and accept the Terms of Use to access this preview.", legalAction: "Privacy and terms",
    denied: "Access is not available for this account.", admission: "Account verified. Test access still needs to be enabled.",
    unavailable: "Access could not be verified. Please try again.", storage: "Personal storage is not available yet. No project has been saved.",
    projects: "My projects", projectsBody: "Your projects are personal and separate from your company workspace.", newProject: "New steel project", placeholder: "e.g. Steel planter", create: "Create project",
    empty: "No projects yet. Start with an idea.", saved: "Project created.", error: "The operation could not be completed. Check your details and try again.",
    tools: "Technical tools", toolsBody: "Open a project to use the integrated calculator and save its personal bill of materials. Public tools stay separate.",
    calc: "Calculator", bill: "Technical bill of materials", noTrade: "Steel only. Purchases, offers and deliveries are not active in this preview.", pending: "Working…",
  },
};
const panel = "rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-base)] p-4 sm:p-6";
const button = "app-primary inline-flex min-h-11 items-center justify-center rounded-xl px-4 py-2.5 text-sm font-semibold";
const secondary = "app-secondary inline-flex min-h-11 items-center justify-center rounded-xl px-4 py-2.5 text-sm font-semibold";
export async function ConsumerEntry({ locale, search }: { locale: ConsumerLocale; search: ConsumerSearch }) {
  const c = copy[locale];
  const path = consumerPath(locale);
  const context = await consumerContext();
  const projects = context.state === "ready" && "userId" in context
    ? await context.supabase.from("b2c1_personal_projects").select("id,title,created_at")
      .eq("owner_user_id", context.userId).order("created_at", { ascending: false }).limit(100)
    : null;
  const rows = projects?.data ?? [];
  const blocked = context.state === "denied" ? c.denied : context.state === "unavailable" ? c.unavailable
    : context.state === "admission" ? c.admission : context.state === "storage_unavailable" ? c.storage : null;
  return (
    <main className="min-h-screen bg-[var(--surface-subtle)] px-4 py-5 sm:px-6 sm:py-8">
      <div className="mx-auto max-w-[1080px]">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <ProductBrand href={path} showDescriptor={false}/>
          <nav className="flex flex-wrap items-center gap-3 text-sm font-semibold text-[var(--brand-deep)]">
            <Link href={consumerPath(locale === "it" ? "en" : "it")} hrefLang={locale === "it" ? "en" : "it"} className="underline underline-offset-4">{c.lang}</Link>
            <Link href="/dashboard" className="underline underline-offset-4">{c.pro}</Link>
            {context.state!=="anonymous"?<form action={logoutConsumer}><input type="hidden" name="locale" value={locale}/><button type="submit" className="min-h-11 px-2 underline underline-offset-4">{locale==="it"?"Esci":"Sign out"}</button></form>:null}
          </nav>
        </header>
        <section className="mt-8 max-w-3xl sm:mt-12">
          <p className="app-kicker">{c.preview}</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[var(--brand-deep)] sm:text-5xl">{c.title}</h1>
          <p className="mt-3 max-w-xl text-sm leading-6 text-[var(--text-secondary)] sm:text-base">{c.lead}</p>
        </section>
        {search.error ? <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900">{c.error}</p> : null}
        {context.state === "anonymous" ? (
          <section className={panel + " mt-6 max-w-lg"}>
            {search.verify === "1" ? (
              <>
                <h2 className="text-xl font-semibold text-[var(--brand-deep)]">{c.verify}</h2>
                <p className="mt-2 text-sm leading-6 text-[var(--text-secondary)]">{c.verifyBody}</p>
                <form action={resendConsumerVerification} className="mt-4">
                  <input type="hidden" name="locale" value={locale}/>
                  <PendingSubmitButton pendingLabel={c.pending} className={secondary}>{c.resend}</PendingSubmitButton>
                </form>
                <Link href={path} className="mt-4 inline-block text-sm font-semibold underline underline-offset-4">{c.signin}</Link>
              </>
            ) : (
              <form action={loginConsumer} className="space-y-4">
                <input type="hidden" name="locale" value={locale}/>
                <label className="block text-sm font-medium">{c.email}<Input className="mt-2 h-11" type="email" name="email" required maxLength={254} autoComplete="email"/></label>
                <label className="block text-sm font-medium">{c.password}<Input className="mt-2 h-11" type="password" name="password" required minLength={8} maxLength={256} autoComplete="current-password"/></label>
                <div className="grid gap-3">
                  <PendingSubmitButton pendingLabel={c.pending} className={button}>{c.signin}</PendingSubmitButton>
                  <button type="submit" formAction={signupConsumer} className={secondary}>{c.signup}</button>
                </div>
              </form>
            )}
          </section>
        ) : null}
        {context.state === "legal" ? (
          <section className={panel + " mt-6 max-w-lg"}>
            <h2 className="text-xl font-semibold">{c.legal}</h2>
            <p className="mt-2 text-sm leading-6 text-[var(--text-secondary)]">{c.legalBody}</p>
            <Link href={"/legal/accept?next=" + encodeURIComponent(path)} className={button + " mt-4"}>{c.legalAction}</Link>
          </section>
        ) : null}
        {blocked ? <p role="status" className={panel + " mt-6 text-sm"}>{blocked}</p> : null}
        {context.state === "ready" ? (
          <section className={panel + " mt-6"}>
            <h2 className="text-2xl font-semibold text-[var(--brand-deep)]">{c.projects}</h2>
            <p className="mt-2 text-sm text-[var(--text-secondary)]">{c.projectsBody}</p>
            {projects?.error ? <p role="alert" className="mt-4 text-sm">{c.storage}</p> : (
              <>
                {search.saved === "1" ? <p role="status" className="mt-3 text-sm text-[var(--brand-deep)]">{c.saved}</p> : null}
                <form action={createPersonalProject} className="mt-5 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
                  <input type="hidden" name="locale" value={locale}/>
                  <label className="block min-w-0 text-sm font-medium">{c.newProject}<Input className="mt-2 h-11" name="title" placeholder={c.placeholder} required maxLength={120}/></label>
                  <PendingSubmitButton pendingLabel={c.pending} className={button}>{c.create}</PendingSubmitButton>
                </form>
                {rows.length ? <ul className="mt-5 divide-y divide-[var(--border-strong)]">{rows.map(row => (
                  <li key={row.id}><Link href={path+"?project="+row.id} aria-current={search.project===row.id?"page":undefined} className="block min-h-11 break-words py-3 font-medium text-[var(--brand-deep)] underline underline-offset-4">{row.title} →</Link></li>
                ))}</ul> : <p className="mt-5 text-sm text-[var(--text-secondary)]">{c.empty}</p>}
              </>
            )}
          </section>
        ) : null}
        {search.project && context.state==="ready"?<PersonalProjectWorkspace locale={locale} project={search.project} materialSaved={search.materialSaved}/>:null}
        <section className={panel + " mt-4"}>
          <h2 className="text-lg font-semibold text-[var(--brand-deep)]">{c.tools}</h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--text-secondary)]">{c.toolsBody}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href={locale === "en" ? "/en/calculator-embed" : "/calculator-embed"} target="_blank" rel="noopener noreferrer" className={secondary}>{c.calc} ↗</Link>
            <Link href={locale === "en" ? "/en/distinta" : "/distinta"} target="_blank" rel="noopener noreferrer" className={secondary}>{c.bill} ↗</Link>
          </div>
        </section>
        <p className="mt-4 text-xs leading-5 text-[var(--text-secondary)]">{c.noTrade}</p>
      </div>
    </main>
  );
}
