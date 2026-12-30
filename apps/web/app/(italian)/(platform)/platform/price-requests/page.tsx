import Link from "next/link";
import { notFound } from "next/navigation";

import { setExpert1ModuleEnabled } from "@/app/(platform)/platform/price-requests/actions";
import { requirePlatformConsoleContext } from "@/lib/platform-admin";
import { expert1ModuleEnabled, expert1Rpc } from "@/lib/expert1-server";
import { statusLabel } from "@/lib/expert1-price-request";
import { appRoutes } from "@/lib/routes";
import { privateNoIndexRobots } from "@/lib/seo";

export const dynamic = "force-dynamic";
export const metadata = { title: "Coda valutazioni", robots: privateNoIndexRobots };

export default async function Expert1PlatformQueuePage({
  searchParams,
}: {
  searchParams: Promise<{ stato?: string; q?: string; lang?: string; assegnatario?: string; luogo?: string; da?: string; a?: string }>;
}) {
  const context = await requirePlatformConsoleContext();
  const enabled = await expert1ModuleEnabled();
  const params = await searchParams;
  const locale = params.lang === "en" ? "en" : "it";
  const canQueue = context.is_platform_owner || context.permissions.includes("price_requests.queue");
  if (!canQueue) notFound();
  const experts = context.is_platform_owner
    ? await expert1Rpc<Array<{ user_id: string; email?: string }>>("expert1_list_experts").catch(() => [])
    : [];

  if (!enabled) {
    return (
      <div className="space-y-3">
        <h1 className="text-xl font-extrabold">Coda valutazioni</h1>
        <p>Modulo disattivato. I dati restano conservati.</p>
        {context.is_platform_owner ? (
          <form action={async () => { "use server"; await setExpert1ModuleEnabled(true, "Attivazione locale EXPERT1"); }}>
            <button className="app-primary min-h-11 rounded-lg px-4 text-sm font-semibold">Attiva in locale</button>
          </form>
        ) : null}
      </div>
    );
  }

  const queue = await expert1Rpc<{ counts: Record<string, number>; items: Array<Record<string, unknown>> }>(
    "expert1_staff_queue",
    {
      p_status: params.stato || null,
      p_assignee: params.assegnatario || null,
      p_query: params.q || null,
      p_destination: params.luogo || null,
      p_from: params.da || null,
      p_to: params.a || null,
    },
  );

  return (
    <div className="space-y-4 pb-10">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-[var(--brand-deep)]">Coda valutazioni</h1>
          <p className="text-sm">Postazione privata: Distinta ricevuta, priorità per stato e assegnazione.</p>
        </div>
        {context.is_platform_owner ? (
          <form action={async () => { "use server"; await setExpert1ModuleEnabled(false, "Disattivazione locale EXPERT1"); }}>
            <button className="app-secondary min-h-11 rounded-lg px-3 text-sm font-semibold">Disattiva modulo</button>
          </form>
        ) : null}
      </header>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {(["new", "in_progress", "waiting_info", "answered", "closed"] as const).map((status) => (
          <div key={status} className="rounded-lg border bg-white p-3">
            <dt className="text-xs">{statusLabel(status, locale)}</dt>
            <dd className="text-lg font-bold">{queue.counts?.[status] ?? "—"}</dd>
          </div>
        ))}
      </dl>
      <form className="flex flex-wrap gap-2">
        <input name="q" defaultValue={params.q} placeholder="Cerca prodotto, luogo, codice" className="min-h-11 rounded-lg border px-3" />
        <select name="stato" defaultValue={params.stato ?? ""} className="min-h-11 rounded-lg border px-3">
          <option value="">Tutti gli stati</option>
          <option value="new">Nuova</option>
          <option value="in_progress">In lavorazione</option>
          <option value="waiting_info">In attesa di informazioni</option>
          <option value="answered">Risposta inviata</option>
          <option value="closed">Chiusa</option>
        </select>
        {context.is_platform_owner ? (
          <select name="assegnatario" defaultValue={params.assegnatario ?? ""} className="min-h-11 rounded-lg border px-3">
            <option value="">Tutti gli assegnatari</option>
            {experts.map((expert) => (
              <option key={expert.user_id} value={expert.user_id}>{expert.email || expert.user_id}</option>
            ))}
          </select>
        ) : null}
        <input name="luogo" defaultValue={params.luogo} placeholder="Destinazione" className="min-h-11 rounded-lg border px-3" />
        <input type="date" name="da" defaultValue={params.da} className="min-h-11 rounded-lg border px-3" aria-label="Dal" />
        <input type="date" name="a" defaultValue={params.a} className="min-h-11 rounded-lg border px-3" aria-label="Al" />
        <button className="app-secondary min-h-11 rounded-lg px-3 text-sm font-semibold">Filtra</button>
      </form>
      {queue.items.length === 0 ? <p className="rounded-xl border bg-white p-4 text-sm">Nessuna pratica in questa vista.</p> : null}
      <ul className="space-y-2">
        {queue.items.map((item) => (
          <li key={String(item.id)} className="rounded-xl border bg-white p-4">
            <Link href={appRoutes.platform.priceRequest(String(item.id))} className="font-bold">{String(item.public_code)}</Link>
            <p className="text-sm">{String(item.product ?? "")} · {String(item.quantity ?? "")} {String(item.quantity_unit ?? "")}</p>
            <p className="text-xs">{String(item.destination_place)} · {statusLabel(String(item.status), locale)} · {new Date(String(item.created_at)).toLocaleString("it-IT")}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
