import { notFound } from "next/navigation";

import { Expert1CustomerDetail } from "@/components/expert1-customer-detail";
import { expert1ModuleEnabled, expert1Rpc } from "@/lib/expert1-server";
import { privateNoIndexRobots } from "@/lib/seo";
import { getWorkspaceContext } from "@/lib/workspace-context";

export const dynamic = "force-dynamic";
export const metadata = { title: "Valutazione Distinta", robots: privateNoIndexRobots };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function Expert1CustomerRequestPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ lang?: string }>;
}) {
  await getWorkspaceContext();
  if (!(await expert1ModuleEnabled())) notFound();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const locale = (await searchParams).lang === "en" ? "en" : "it";
  try {
    const detail = await expert1Rpc<Parameters<typeof Expert1CustomerDetail>[0]["detail"]>("expert1_get_my_request", { p_id: id });
    return <Expert1CustomerDetail detail={detail} locale={locale} />;
  } catch {
    notFound();
  }
}
