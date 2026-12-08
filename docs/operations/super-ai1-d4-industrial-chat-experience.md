# SUPER-AI1.D.4.A — Single industrial workspace, restricted pilot

## Product direction
Continue the founder's DISTINTA-ONE1 / DISTINTA-SMART1 decision, not a second
chat, RFQ editor or product route. The existing Commerciale entry still
hands off to /rfq-hub/distinta, with the canonical smart input, human review
and editable DistintaSheet. On the allowlisted pilot, desktop displays
the same composer + new evidence panel on the left and existing live bill
on the right; smaller viewports stack. Existing canonical "choose suppliers"
and RFQ preview/send confirmation remain separate. The coverage panel
cannot select RFQ recipients, send, save, order or train. No changes to
the Commerciale shell, document intake, calculators, stock or Niki.
D.4.A is an explicit analysis of already reviewed local bill rows, not
an autonomous or generative chat, not a new text interpreter. Existing
Italian text intake stays unchanged; evidence panel supports IT/EN,
other locales retain existing UI. No automatic alternative proposal
or RFQ handoff of candidate IDs. Later D.4.B can integrate more natural
conversation, actual permissioned supplier selection and hosted acceptance.

## Authorization and data minimization
Separate server flag SUPER_AI1_INDUSTRIAL_CHAT_ENABLED=1 and exact
SUPER_AI1_INDUSTRIAL_CHAT_ACTORS pairs (max 10) required; default off,
only existing exact local/staging Supabase targets, never production.
No flags configured in hosting. Independent of disabled private PDF pilot.
Canonical B.2 fresh Auth, lifecycle, legal, membership, organization and
Network module/territory checks. Strict explicit admin/member role on
each read; unknown and viewer fail closed. Action validates deployment
and allowlist before DB; derives current scope, bounded 30-second
one-shot mandate and five-step capacity server-side. No browser authority,
role, tenant or tool list. Requested country limits mandate, never grants
PRO. D.3 final revalidation and sticky denial/uncertainty. Per-instance
max two concurrent analyses, 10s start cooldown per actor; not a durable
or global rate limiter. No provider, external HTTP, service role or writer.

Only ID, canonical section description, standard, grade, quantity unit,
quantity and explicit bar length pass from local draft. No notes, target,
weight, finish, attachments or customer details. Strict 1–12 original
rows, no silent exclusions, supported country/shape, full grade, unambiguous
decimal and exact single-section description. Two dimensions need diameter
or round shape. Reject prose, multi-size or ambiguous rows; report row
indices for correction. Reuse D.1/B.1 validators and D.2/D.3, no default
length/grade/quantity, no recomputation persisted into the existing bill.
The analysis does not verify commercial length, finish, certificate,
stock or price. First page per distinct tuple within four-search mission.
Separate exact/range/atomic candidate/conflict/undocumented/not observed/
unavailable/unsearched states. B.2 has no governed joint evidence reader
yet, so official catalog links and atomic observations remain indicative.
Show source/date/locator and official link-only catalog labels. Clear
analysis on row/country/locale changes or explicit clear; no cache/storage,
hide stale responses and expire result after two minutes. No automatic calls.

## Acceptance
Dedicated tests exercise the actual B.2/D.3 server composition with
mocked canonical Auth and RPC readers, direct disabled action, role/PRO/
tenant/revocation, strict payload and coexisting canonical composer/sheet.
D.1–D.3 and Commerciale regression and strict TypeScript. Browser fixture
bundles actual panel and actual DistintaSheet with real CSS and synthetic
D.3 data; only fixture's Next Link is replaced by anchor. Test 1440/768/
390/320 px, no horizontal overflow, responsive columns, source links,
editing and stale in-flight response, locked state, IT/EN and no writes.
Screenshots synthetic component rehearsal, not actual hosted workspace
or customer data. Full integrated P0, before/after real workspace visual
acceptance, multi-account real Auth/RLS and B.2 staging recovery remain
required. C.3.3 governed joint/catalog evidence remains separate.
No merge/deploy, schema/ACL/flags or spend changes.
