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
  const distintaMatch = /(?:^|&)distintaId=([^&]+)/.exec(extraQuery);
  const href = distintaMatch
    ? `/rfq-hub/distinte/${encodeURIComponent(distintaMatch[1])}#valutazione`
    : `/rfq-hub/distinta?source=${encodeURIComponent(source)}${extraQuery}#valutazione`;
  return (
    <p className="pt-2">
      <a href={href} className="text-sm font-semibold text-[#175640] underline">
        {locale === "it" ? "Chiedi una valutazione nella Distinta" : "Ask for a valuation in the bill"}
      </a>
    </p>
  );
}
