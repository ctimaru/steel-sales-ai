import { randomUUID } from "node:crypto";
import Link from "next/link";
import { FocusPage } from "@/components/focus-ui";
import { SalesRdoForm } from "@/components/sales-rdo-form";
import { canAdministerCompany } from "@/lib/access-policy";
import { appRoutes } from "@/lib/routes";
import { SALES_RDO_NEW, salesRdoUuid } from "@/lib/sales-rdo-intake";
import { canManageSalesRdo, salesRdoPeople } from "@/lib/sales-rdo-team";
import { createClient } from "@/lib/supabase/server";
import { getWorkspaceContext } from "@/lib/workspace-context";

export const dynamic = "force-dynamic";

export default async function SalesRdoNewPage({ searchParams }: {
  searchParams: Promise<{ q?: string; cliente?: string }>;
}) {
  const ctx = await getWorkspaceContext();
  const params = await searchParams;
  const canWrite = canManageSalesRdo(ctx);
  const query = typeof params.q === "string" ? params.q.trim().slice(0, 80).replace(/[\\%_]/g, " ").trim() : "";
  const customerId = salesRdoUuid(params.cliente) ? params.cliente : null;
  const db = canWrite ? await createClient() : null;
  const selected = db && customerId ? await db.from("companies").select("id,name")
    .eq("organization_id", ctx.organizationId).eq("id", customerId).maybeSingle() : null;
  const customer = selected?.error ? null : selected?.data;
  const results = db && query.length >= 2 && !customer ? await db.from("companies").select("id,name")
    .eq("organization_id", ctx.organizationId).ilike("name", "%" + query + "%").order("name").limit(30) : null;
  const people = db && customer ? await salesRdoPeople(db, ctx) : [];

  return <FocusPage compact className="max-w-3xl">
    <Link href={appRoutes.commercial.home} className="inline-flex min-h-11 items-center text-sm font-semibold !text-[#175640] underline">← Vendite</Link>
    <section className="space-y-4 rounded-2xl border border-[#cfe3d7] bg-white p-4 sm:p-6">
      <h1 className="text-xl font-bold text-[#173f35]">Registra una RdO ricevuta</h1>
      {!canWrite ? <p className="text-sm text-[#3f564a]">Il tuo profilo può consultare Vendite ma non registrare richieste.</p> :
        customer ? <>
          <p className="text-sm text-[#173f35]">Cliente: <strong>{customer.name}</strong> · <Link href={SALES_RDO_NEW + "?q=" + encodeURIComponent(query)} className="!text-[#175640] underline">Cambia</Link></p>
          {!canAdministerCompany(ctx.role) && <p className="text-sm text-[#3f564a]">Puoi prenderla in carico oppure lasciarla da assegnare alla Direzione.</p>}
          <SalesRdoForm companyId={customer.id} requestId={randomUUID()} people={people} />
        </> : <>
          {customerId && <p role="status" className="text-sm text-[#8b3d32]">Cliente non disponibile. Seleziona un cliente del tuo workspace.</p>}
          <form action={SALES_RDO_NEW} method="get" role="search" className="flex flex-wrap items-end gap-2">
            <label className="min-w-0 flex-1 text-sm font-semibold text-[#173f35]">Cerca il cliente
              <input name="q" type="search" minLength={2} maxLength={80} required defaultValue={query}
                className="mt-1 min-h-11 w-full rounded-lg border border-[#9db3a6] px-3 text-sm text-[#173f35]" />
            </label>
            <button type="submit" className="min-h-11 rounded-lg bg-[#175640] px-4 text-sm font-semibold text-white">Cerca</button>
          </form>
          {results?.error ? <p role="status" className="text-sm text-[#8b3d32]">Ricerca clienti non disponibile.</p> : results && !results.data?.length ?
            <p className="text-sm text-[#3f564a]">Nessun cliente trovato. Usa un altro nome o verifica l’anagrafica.</p> : null}
          {results?.data?.length ? <ul className="divide-y divide-[#cfe3d7]">
            {results.data.map(row => <li key={row.id}><Link className="inline-flex min-h-11 items-center text-sm font-semibold !text-[#175640] underline"
              href={SALES_RDO_NEW + "?" + new URLSearchParams({ q: query, cliente: row.id })}>{row.name}</Link></li>)}
          </ul> : null}
          <Link className="inline-flex min-h-11 items-center text-sm font-semibold !text-[#175640] underline" href={appRoutes.commercial.companies}>Apri Clienti</Link>
        </>}
    </section>
  </FocusPage>;
}
