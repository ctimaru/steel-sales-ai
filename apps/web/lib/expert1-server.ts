import { createClient } from "@/lib/supabase/server";

export async function expert1ModuleEnabled(): Promise<boolean> {
  if (process.env.EXPERT1_PRICE_REQUESTS_ENABLED === "0") return false;
  if (process.env.EXPERT1_PRICE_REQUESTS_ENABLED === "1" && process.env.VERCEL_ENV !== "production") {
    return true;
  }
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
    return false;
  }
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("expert1_module_status");
    if (error || !data || typeof data !== "object") return false;
    return (data as { enabled?: boolean }).enabled === true;
  } catch {
    return false;
  }
}

export async function expert1Rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc(fn, args ?? {});
  if (error) throw new Error(error.message);
  return data as T;
}
