"use client";

import { useEffect, useState } from "react";

export function Expert1PublicCta({ locale = "it" }: { locale?: "it" | "en" }) {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    fetch("/api/expert1/module-status", { cache: "no-store" })
      .then((response) => response.json())
      .then((data: { enabled?: boolean }) => setEnabled(data.enabled === true))
      .catch(() => setEnabled(false));
  }, []);
  if (!enabled) return null;
  const next = encodeURIComponent("/rfq-hub/price-requests/new");
  return (
    <p className="mx-auto mt-4 max-w-[920px] px-4 text-sm sm:px-6">
      <a className="font-semibold text-[#175640] underline" href={`/login?next=${next}`}>
        {locale === "it" ? "Chiedi il prezzo a un esperto" : "Ask an expert for a price indication"}
      </a>
    </p>
  );
}
