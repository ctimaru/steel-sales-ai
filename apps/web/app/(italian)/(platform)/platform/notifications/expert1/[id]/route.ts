import { redirect } from "next/navigation";

import { requirePlatformConsoleContext } from "@/lib/platform-admin";
import { expert1ModuleEnabled, expert1Rpc } from "@/lib/expert1-server";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  await requirePlatformConsoleContext();
  if (!(await expert1ModuleEnabled())) redirect("/platform/notifications?unavailable=1");
  const { id } = await params;
  if (!UUID.test(id)) redirect("/platform/notifications?unavailable=1");
  try {
    const result = await expert1Rpc<{ href: string }>("expert1_open_notification", { p_id: id });
    redirect(result.href);
  } catch {
    redirect("/platform/notifications?unavailable=1");
  }
}
