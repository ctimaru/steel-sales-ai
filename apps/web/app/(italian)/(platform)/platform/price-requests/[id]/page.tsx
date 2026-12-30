import { notFound } from "next/navigation";

import { Expert1StaffConsole } from "@/components/expert1-staff-console";
import { requirePlatformConsoleContext } from "@/lib/platform-admin";
import { expert1ModuleEnabled, expert1Rpc } from "@/lib/expert1-server";
import { privateNoIndexRobots } from "@/lib/seo";

export const dynamic = "force-dynamic";
export const metadata = { title: "Valutazione Distinta", robots: privateNoIndexRobots };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function Expert1PlatformCasePage({ params }: { params: Promise<{ id: string }> }) {
  const context = await requirePlatformConsoleContext();
  if (!(await expert1ModuleEnabled())) notFound();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  try {
    const detail = await expert1Rpc<Parameters<typeof Expert1StaffConsole>[0]["detail"]>("expert1_staff_get", { p_id: id });
    const experts = context.is_platform_owner
      ? await expert1Rpc<Array<{ user_id: string; email?: string }>>("expert1_list_experts")
      : [];
    return <Expert1StaffConsole detail={detail} isOwner={context.is_platform_owner} experts={experts} />;
  } catch {
    notFound();
  }
}
