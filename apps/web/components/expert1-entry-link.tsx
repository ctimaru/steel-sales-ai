import Link from "next/link";

import { expert1ModuleEnabled } from "@/lib/expert1-server";
import { appRoutes } from "@/lib/routes";

export async function Expert1EntryLink({
  href,
  label = "Chiedi il prezzo a un esperto",
}: {
  href?: string;
  label?: string;
}) {
  if (!(await expert1ModuleEnabled())) return null;
  return (
    <Link
      href={href ?? appRoutes.rfqHub.priceRequestNew}
      className="inline-flex min-h-11 items-center rounded-lg border border-[#1f6b5a] bg-white px-3 text-sm font-semibold text-[#123b34]"
    >
      {label}
    </Link>
  );
}

export async function Expert1MyRequestsLink() {
  if (!(await expert1ModuleEnabled())) return null;
  return (
    <Link href={appRoutes.rfqHub.priceRequests} className="inline-flex min-h-11 items-center text-sm font-semibold text-[#175640] underline">
      Le mie richieste
    </Link>
  );
}
