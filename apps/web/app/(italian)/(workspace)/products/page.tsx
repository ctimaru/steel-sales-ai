import Link from "next/link";

import { FirstUseEmptyState } from "@/components/first-use-empty-state";
import { canWriteWorkspace } from "@/lib/access-policy";
import { appRoutes } from "@/lib/routes";
import { commercialSearchHref } from "@/lib/commercial-search-context";
import { getWorkspaceContext } from "@/lib/workspace-context";

import { loadProductCatalog, type ProductCatalogItem } from "./actions";

export const dynamic = "force-dynamic";

function numberLabel(value: number | null | undefined) {
  if (value === null || value === undefined) return null;
  return new Intl.NumberFormat("it-IT", { maximumFractionDigits: 3 }).format(Number(value));
}

function productLabel(item: ProductCatalogItem) {
  if (item.product_type === "round_tube") {
    return `Tubo tondo Ø ${numberLabel(item.outer_diameter_mm) ?? "—"} × ${numberLabel(item.thickness_mm) ?? "—"} mm`;
  }
  if (item.product_type === "square_tube") {
    return `Tubo quadro ${numberLabel(item.width_mm) ?? "—"} × ${numberLabel(item.height_mm) ?? "—"} × ${numberLabel(item.thickness_mm) ?? "—"} mm`;
  }
  if (item.product_type === "rectangular_tube") {
    return `Tubo rettangolare ${numberLabel(item.width_mm) ?? "—"} × ${numberLabel(item.height_mm) ?? "—"} × ${numberLabel(item.thickness_mm) ?? "—"} mm`;
  }
  return item.product_type ?? "Prodotto steel";
}

function priceLabel(item: ProductCatalogItem) {
  const price = item.latest_price;
  if (!price || price.value === null) return "Nessun prezzo offerto";
  const amount = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 2 }).format(Number(price.value));
  return `${price.currency === "EUR" ? "€" : price.currency ?? ""} ${amount}${price.unit ? `/${price.unit.toLowerCase()}` : ""}`.trim();
}

export async function ProductsCatalogBody({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const params = await searchParams;
  const query = typeof params.q === "string" ? params.q.trim() : "";
  const [catalog, context] = await Promise.all([
    loadProductCatalog(query || undefined),
    getWorkspaceContext(),
  ]);
  const canWrite = canWriteWorkspace(context.role);

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <Link href={commercialSearchHref(query, "products")}
          className="inline-flex min-h-10 items-center rounded-lg border border-[#d7dfdb] bg-white px-3 font-semibold text-[#173f35] hover:bg-[#edf5f2]">
          Cerca anche nelle evidenze prodotto →
        </Link>
        <span className="text-[#66736e]">Solo memoria privata, non catalogo pubblico.</span>
      </div>

      <section className="rounded-3xl border border-[#dce2df] bg-white p-5 shadow-sm sm:p-6">
        <form method="get" className="flex flex-col gap-3 sm:flex-row">
          <input
            name="q"
            defaultValue={query}
            placeholder="Cerca qualità, norma o dimensione — es. P265GH 406,4"
            className="h-12 flex-1 rounded-xl border border-[#d7dfdb] px-4 text-sm text-[#1d2824] outline-none focus:border-[#7aa7f6] focus:ring-4 focus:ring-[#e1ece8]"
          />
          <button className="h-12 rounded-xl bg-[#1a5144] px-5 text-sm font-semibold text-white hover:bg-[#226657]">
            Cerca prodotti
          </button>
        </form>
        <div className="mt-4 flex items-center justify-between gap-3 border-t border-slate-100 pt-4 text-xs text-[#66736e]">
          <span>{catalog.total} prodotti{query ? ` per “${query}”` : ""}</span>
          {query ? <Link href={appRoutes.commercial.products} className="font-semibold text-[#1a5144]">Azzera ricerca</Link> : null}
        </div>
      </section>

      {catalog.error ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{catalog.error}</div>
      ) : catalog.results.length === 0 ? (
        query ? (
          <FirstUseEmptyState
            eyebrow="Ricerca senza risultati"
            title="Nessun prodotto corrisponde a questa ricerca"
            description="La Product 360 contiene solo prodotti emersi dalla Commercial Memory del workspace. Azzera la ricerca oppure prova con qualità, norma o dimensioni meno specifiche."
            primaryAction={{
              href: appRoutes.commercial.products,
              label: "Azzera ricerca",
            }}
            secondaryAction={{
              href: appRoutes.commercial.explorer,
              label: "Apri Commercial Explorer",
            }}
            note="Un risultato assente non crea automaticamente un nuovo prodotto."
          />
        ) : (
          <FirstUseEmptyState
            title="La Product 360 si costruisce dai tuoi documenti"
            description="Non ci sono ancora prodotti normalizzati nel workspace. Il primo import di email, PDF o Excel alimenta RFQ, offerte, ordini e storico prodotto senza dover creare manualmente un catalogo parallelo."
            primaryAction={{
              href: canWrite
                ? appRoutes.operations.uploads
                : appRoutes.commercial.explorer,
              label: canWrite
                ? "Importa i primi documenti"
                : "Apri Commercial Explorer",
            }}
            secondaryAction={{
              href: appRoutes.commercial.search,
              label: "Cerca nello storico",
            }}
            note={canWrite ? "Dopo l’import, eventuali casi incerti compariranno in Correzioni." : "Il tuo ruolo è in sola lettura: i dati appariranno quando un collega abilitato importerà lo storico."}
          />
        )
      ) : (
        <section className="grid gap-4 xl:grid-cols-2">
          {catalog.results.map((item) => (
            <Link
              key={item.canonical_product_id}
              href={appRoutes.commercial.product(item.canonical_product_id)}
              className="rounded-3xl border border-[#dce2df] bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-[#b8d2c8] hover:shadow-md"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap gap-2 text-xs font-semibold">
                    {item.grade ? <span className="rounded-full bg-[#e1ece8] px-2.5 py-1 text-[#226657]">{item.grade}</span> : null}
                    {item.standard ? <span className="rounded-full bg-[#eef3fa] px-2.5 py-1 text-slate-600">{item.standard}</span> : null}
                  </div>
                  <h2 className="mt-3 text-lg font-semibold text-[#1d2824]">{productLabel(item)}</h2>
                  <p className="mt-1 text-xs text-[#87938e]">{item.event_count} attività · {item.thread_count} conversazioni</p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-semibold text-[#1d2824]">{priceLabel(item)}</p>
                  <p className="mt-1 text-[11px] text-[#87938e]">ultimo prezzo offerto</p>
                </div>
              </div>
              <div className="mt-5 grid grid-cols-4 gap-2 border-t border-slate-100 pt-4 text-center">
                {[
                  ["RFQ", item.requested_count],
                  ["Offerte", item.offered_count],
                  ["Ordini", item.ordered_count],
                  ["Consegne", item.delivered_count],
                ].map(([label, value]) => (
                  <div key={String(label)} className="rounded-xl bg-[#f8fafd] px-2 py-2">
                    <p className="text-base font-semibold text-[#34445c]">{String(value)}</p>
                    <p className="text-[10px] uppercase tracking-wide text-[#87938e]">{label}</p>
                  </div>
                ))}
              </div>
            </Link>
          ))}
        </section>
      )}
    </>
  );
}

export default async function ProductsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  return (
    <div className="mx-auto max-w-7xl space-y-7">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#1a5144]">Commercial Memory</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#1d2824]">Product 360</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-[#66736e]">
          Un prodotto, tutta la sua storia: richieste, offerte, ordini, consegne, prezzi, quantità,
          conversazioni e documenti originali.
        </p>
      </div>

      <ProductsCatalogBody searchParams={searchParams} />
    </div>
  );
}
