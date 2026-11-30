# COMPANY-CLAIM1.B.2 — Invitation operations & governed claim review

## Purpose
Operationalize the invitation-only company acquisition loop without a second
lead database or a second claims engine. The existing registration and claim
governance remain the only authorities.

## Current production constraints
- Registration pilot gate is active while the legal controller is unconfigured.
  The server-side exact-email `REGISTRATION_PILOT_ALLOWLIST` must be managed
  through the authorized environment process. This UI cannot add to it.
- `organization_invitations` are invitations to join an **existing organization**;
  they cannot be reused as public prospective-company registration invitations.
- `hp6_registration_operations_queue` is the canonical registration reader.
  `p3_6_admin_claim_queue` is the canonical claims reader.
- P3.6 ownership proof, claim, company verification and PA1.3 Network PRO
  entitlement remain independent decisions.
- Public lookup still exposes minimal company identity only; no public
  industrial directory and no company data copied into analytics.

## B.2 delivery
- Server-rendered, Platform Owner-only operations desk:
  `/platform/company-acquisition`.
- One priority view over real pending registrations and open claim requests,
  showing possible/existing Network matching separately from identity proof.
- Links into existing authorized decision forms for registration and claims.
- Pilot invitation composer that validates email locally, copies one exact-email
  allowlist entry and opens a **mail draft** only after the owner has confirmed
  actual server allowlist activation and contact authorization.
- No automatic invitation, production allowlist mutation, Supabase migration,
  claim approval, company verification, account creation or entitlement.
- Read-only lane gracefully represents failed queue fetches as unavailable,
  never as fabricated zero.
- UI entry points from registrations, claims and product analytics.

## Operational playbook
1. Search the real Network company in Platform discovery. Prefer published,
   unclaimed industrial profiles: manufacturers, distributors, metal fabricators.
   Confirm legal entity, unique domain where possible, and legitimate contact.
   Do not assume a domain uniquely identifies a legal entity.
2. Obtain a suitable lawful contact basis and send only targeted, authorized
   invitations; no automatic bulk outreach from the crawler.
3. Insert the exact recipient email into the existing server-side pilot
   allowlist through the authorized Vercel configuration process, preserving
   prior entries. Confirm the runtime actually recognizes that email before
   checking the confirmation box in the composer.
4. Open the generated email draft and send it manually. The draft by itself
   does not send an email; there is no invitation ledger in B.2.
5. The recipient visits /azienda (with utm_source=email), searches the company,
   follows the existing claim_ref handoff and verifies the email. A missing
   company follows the existing registration path instead.
6. In /platform/registrations, resolve candidate identities before activation;
   in /platform/company-claims, verify ownership proof and then make a separate
   approve/reject decision. No automatic verification or paid Network access.
7. For an approved managed profile, follow up on the first *published* update
   and repeat visits, not just registration or invite clicks.

## Working rhythm
- Suggested internal target: first triage within 24 hours, not a public SLA.
- Check oldest pending and ownership proof failures daily.
- Measure separately: invite CTA click (not a received mail), approved invitations
  outside the app (not tracked by this branch), account creation, registration
  submission, verified ownership, approved claim and published edit.
- Do not claim a conversion-rate denominator or cohort attribution from distinct
  Vercel event totals and current Supabase queue counts.

## Acceptance / release
- Run the focused B.2 triage and invitation tests and P0 Required Gate on this
  dependent branch; no unrelated manual Chrome reruns.
- The branch is stacked on CLAIM1.B.1 PR #1636. Merge B.1 first, then rebase
  the B.2 PR onto main and apply the protected checks.
- No production deploy or migration is required by B.2 alone; coordinate a
  single daily Vercel release only after acceptance.
- A true in-app invitation registry or automatic outreach is future scope and
  requires its own access, privacy and operational design.
