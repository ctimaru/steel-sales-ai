import Link from "next/link";

import { expert1ModuleEnabled, expert1Rpc } from "@/lib/expert1-server";

export async function Expert1NotificationPanel() {
  if (!(await expert1ModuleEnabled())) return null;
  let items: Array<{ id: string; title: string; body: string; href: string; created_at: string }> = [];
  try {
    items = await expert1Rpc("expert1_my_notifications");
  } catch {
    return null;
  }
  if (!items.length) return null;
  return (
    <section className="rounded-xl border border-[var(--border)] bg-white p-4" aria-label="Notifiche richieste di prezzo">
      <h2 className="text-sm font-bold text-[var(--brand-deep)]">Richieste di prezzo</h2>
      <ul className="mt-2 space-y-2">
        {items.map((item) => (
          <li key={item.id} className="text-sm">
            <Link href={item.href.startsWith("/platform") ? `/platform/notifications/expert1/${item.id}` : `/notifications/expert1/${item.id}`} className="font-semibold underline">
              {item.title}
            </Link>
            <p className="text-xs text-[var(--text-secondary)]">{item.body}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
