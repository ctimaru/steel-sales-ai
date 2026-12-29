"use client";

import { useEffect, useState } from "react";

export function Expert1WorkspaceCta({
  locale = "it",
  source = "direct",
  extraQuery = "",
}: {
  locale?: "it" | "en";
  source?: string;
  extraQuery?: string;
}) {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    fetch("/api/expert1/module-status", { cache: "no-store" })
      .then((response) => response.json())
      .then((data: { enabled?: boolean }) => setEnabled(data.enabled === true))
      .catch(() => setEnabled(false));
  }, []);
  if (!enabled) return null;
  const href = `/rfq-hub/price-requests/new?source=${encodeURIComponent(source)}${extraQuery}`;
  return (
    <p className="pt-2">
      <a href={href} className="text-sm font-semibold text-[#175640] underline">
        {locale === "it" ? "Chiedi il prezzo a un esperto" : "Ask an expert for a price indication"}
      </a>
    </p>
  );
}
