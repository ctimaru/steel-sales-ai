# COMPANY-CLAIM1.B — Acquisition & activation (pilot tranche)

## Objective
Convert the public company identity lookup into a measurable path to the
owner-managed profile, without offering unapproved accounts or exposing Network
directory, buyer data, claim identifiers or private commercial information.

## Baseline
- COMPANY-CLAIM1.A merged as #1631 on 27 Nov 2026.
- Company identity search and claim start are already tracked as events.
- Account creation and registration submission already emit server events.
- Real claim requests and approvals exist in the governed Platform claim queue.
- Production registration is **invitation only** while the legal-controller identity
  is not configured. Do not remove, reframe or bypass the gate.

## Delivered by B.1
- Public /azienda page presents a dedicated pilot invite request next to the claim promise
  **only when the existing registration gate is active**. The company lookup continues
  to work without sign-in.
- /register and /en/register existing notices keep their email contact, with
  analytics on voluntary mailto clicks. No new lead database, signup or unsolicited
  contact is created.
- All telemetry dimensions are fixed enums: locale, placement and a strictly
  allowlisted UTM source channel. Names, VAT, claim_ref, email and search strings
  never enter the event payload.
- Platform /product-analytics distinguishes period-specific *invite-email link
  clicks* from the **actual current** requested/in-review/approved claim counts,
  read from existing, Platform-authorized Supabase RPCs. A click is not an email
  received, and the counts do not represent cohort conversion.
- No Supabase migration, new privilege, commercial entitlement, email broadcast
  or production deploy is included in this branch.

## Targeted acceptance
1. Existing closed registration remains closed in production without controller data.
2. Public company search and the claim handoff stay as in #1631.
3. Invite CTA is visible only in pilot mode; mailto and analytics are wired.
4. Unknown UTM values map to `other`; no arbitrary PII in analytics props.
5. Platform counters are privileged, read-only and fail as unavailable rather
   than inventing zero when a backend is unavailable.
6. Run targeted CLAIM1.B tests, TypeScript and build when a runnable checkout is
   available. Do not repeat unrelated shared browser suites just for this change.

## Not delivered / next gates
- **B.2:** establish an operational invitation and claim review SLA; legal/privacy
  controller and email readiness must be explicitly confirmed before public signup.
- **B.3:** first invited company cohort; monitor actual requests, approvals,
  successful visible edits and repeat visits, not just clicks.
- A public paid campaign, unrestricted registration and automated claim approval
  are explicitly **out of scope** of this tranche.
