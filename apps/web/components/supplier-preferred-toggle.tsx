"use client";

import actionStyles from "@/components/commercial-action.module.css";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

import { updateSupplierProfile } from "@/app/(workspace)/marketplace/suppliers/actions";

/** RFQHUB1D: mark a supplier as preferred straight from the row. */
export function SupplierPreferredToggle({
  profileId,
  supplierName,
  preferred,
  tags,
  notes,
}: {
  profileId: string;
  supplierName: string;
  preferred: boolean;
  tags: string[];
  notes: string | null;
}) {
  const router = useRouter();
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => { setHydrated(true); }, []);
  const [value, setValue] = useState(preferred);
  useEffect(() => { setValue(preferred); }, [preferred, profileId]);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  return (
    <span className="inline-flex items-center">
      <button type="button" data-testid="supplier-preferred-toggle" aria-pressed={value} disabled={!hydrated || pending} aria-busy={pending}
        aria-label={(value ? "Togli dai preferiti " : "Segna come preferito ") + supplierName}
        title={value ? "Preferito" : "Segna come preferito"}
        onClick={() => {
          const next = !value;
          setValue(next);
          setError("");
          startTransition(async () => {
            try {
              const result = await updateSupplierProfile({ profileId, preferred: next, tags, notes });
              if (!result.ok) { setValue(!next); setError(result.error ?? "Non salvato."); return; }
              router.refresh();
            } catch {
              setValue(!next);
              setError("Non salvato. Riprova.");
            }
          });
        }}
        data-commercial-action="favorite" className={actionStyles.action}>
        <span aria-hidden="true">{value ? "★" : "☆"}</span>
      </button>
      {error ? <span role="alert" className="ml-1 text-[10px] font-semibold text-[#8c431e]">{error}</span> : null}
    </span>
  );
}
