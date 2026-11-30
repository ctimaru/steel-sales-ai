"use client";

import { companyAcquisitionChannel } from "@/lib/company-acquisition-channel";
import { trackProductEvent } from "@/lib/product-analytics-events.client";

type Placement = "company_landing" | "registration_notice" | "registration_blocked";

export function PilotInviteLink({
  locale = "it",
  placement,
  label,
  className,
}: {
  locale?: "it" | "en";
  placement: Placement;
  label?: string;
  className?: string;
}) {
  const subject = locale === "en"
    ? "Smart Steel Sales - Pilot company profile access"
    : "Smart Steel Sales - Invito pilota profilo aziendale";
  const href = "mailto:hello@smartsteelsales.com?subject=" + encodeURIComponent(subject);

  return (
    <a
      href={href}
      className={className}
      onClick={() => trackProductEvent("company_pilot_invite_click", {
        locale,
        placement,
        channel: companyAcquisitionChannel(window.location.search),
      })}
    >
      {label ?? (locale === "en" ? "Request pilot access" : "Richiedi un invito al pilota")}
    </a>
  );
}
