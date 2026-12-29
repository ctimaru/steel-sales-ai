import { NextResponse } from "next/server";
import { expert1ModuleEnabled } from "@/lib/expert1-server";

export const dynamic = "force-dynamic";

export async function GET() {
  const enabled = await expert1ModuleEnabled();
  return NextResponse.json({ enabled }, { headers: { "Cache-Control": "no-store" } });
}
