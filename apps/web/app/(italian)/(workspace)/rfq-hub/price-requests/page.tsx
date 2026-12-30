import Link from "next/link";
import { notFound } from "next/navigation";

import { Expert1EntryLink } from "@/components/expert1-entry-link";
import { expert1ModuleEnabled, expert1Rpc } from "@/lib/expert1-server";
import { statusLabel } from "@/lib/expert1-price-request";
import { appRoutes } from "@/lib/routes";
import { privateNoIndexRobots } from "@/lib/seo";
import { getWorkspaceContext } from "@/lib/workspace-context";

export const dynamic = "force-dynamic";
export const metadata = { title: "Storico valutazioni", robots: privateNoIndexRobots };

export default async function Expert1MyRequestsPage({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string }>;
}) {
  await getWorkspaceContext();
  if (!(await expert1ModuleEnabled())) notFound();
  const locale = (await searchParams).lang === "en" ? "en" : "it";
  let items: Array<Record<string, unknown>> = [];
  let error = "";
  try {
    items = await expert1Rpc("expert1_list_my_requests");
  } catch {
    error = locale === "it" ? "Impossibile leggere le richieste. Riprova." : "Unable to load requests. Try again.";
  }

  return (
    <div className="space-y-4 pb-10">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-[var(--brand-deep)]">{locale === "it" ? "Storico valutazioni" : "Valuation history"}</h1>
          <p className="text-sm text-[var(--text-secondary)]">{locale === "it" ? "Valutazioni private sulla Distinta. Nessuna RFQ automatica." : "Private valuations on the bill. No automatic RFQ."}</p>
        </div>
        <Expert1EntryLink />
      </header>
      {error ? <p role="alert">{error}</p> : null}
      {!error && items.length === 0 ? (
        <p className="rounded-xl border bg-white p-4 text-sm">{locale === "it" ? "Nessuna valutazione. Apri una Distinta e chiedi un’indicazione all’esperto." : "No valuations yet. Open a bill and ask the expert for an indication."}</p>
      ) : null}
      <ul className="space-y-2">
        {items.map((item) => (
          <li key={String(item.id)} className="rounded-xl border bg-white p-4">
            <Link href={appRoutes.rfqHub.priceRequest(String(item.id))} className="font-bold text-[var(--brand-deep)]">
              {String(item.public_code)}
            </Link>
            <p className="text-sm">{statusLabel(String(item.status), locale)} · {String(item.destination_place)}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
